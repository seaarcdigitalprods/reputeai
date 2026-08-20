import { describe, expect, it } from 'vitest';

import { connectorRegistry, facebookDemoConnector, googleDemoConnector } from './demo';

const connection = {
  id: 'connection-1',
  organizationId: 'organization-1',
  source: 'GOOGLE' as const,
  state: 'DISCONNECTED' as const,
  accessTokenReference: null,
  expiresAt: null,
};

describe('deterministic demo connectors', () => {
  it('authenticates, syncs normalized unique review fixtures, and publishes idempotently', async () => {
    const authenticated = await googleDemoConnector.authenticate({
      organizationId: 'organization-1',
      connectionId: 'connection-1',
    });
    expect(authenticated.stateHistory).toEqual([
      'DISCONNECTED',
      'AUTHENTICATING',
      'CONNECTED',
    ]);
    const synced = await googleDemoConnector.sync(authenticated.connection);
    expect(synced).toMatchObject({
      fetchedReviews: 1,
      fetchedComments: 0,
      stateHistory: ['CONNECTED', 'SYNCING', 'CONNECTED'],
    });
    expect(synced.uniqueItems[0]).toMatchObject({
      type: 'REVIEW',
      rating: 5,
      source: 'GOOGLE',
    });
    const first = await googleDemoConnector.publishResponse(
      authenticated.connection,
      synced.uniqueItems[0],
      'Thank you.',
      'idempotency-key',
    );
    const second = await googleDemoConnector.publishResponse(
      authenticated.connection,
      synced.uniqueItems[0],
      'Thank you.',
      'idempotency-key',
    );
    expect(first).toEqual(second);
  });

  it('returns a typed unsupported result and preserves social comment metadata', async () => {
    const unsupported = await googleDemoConnector.fetchComments(connection);
    expect(unsupported).toMatchObject({
      kind: 'UNSUPPORTED',
      capability: 'FETCH_COMMENTS',
    });
    const facebook = await facebookDemoConnector.authenticate({
      organizationId: 'organization-1',
      connectionId: 'facebook-1',
    });
    const comments = await facebookDemoConnector.fetchComments(facebook.connection);
    expect(comments).toMatchObject({
      kind: 'PAGE',
      items: [
        expect.objectContaining({
          type: 'SOCIAL_COMMENT',
          rating: null,
          parentExternalId: 'facebook-post-001',
        }),
      ],
    });
  });

  it('lists Instagram and Trustpilot as non-authenticable coming soon sources', () => {
    expect(connectorRegistry.filter((entry) => !entry.available)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'INSTAGRAM', state: 'COMING_SOON' }),
        expect.objectContaining({ source: 'TRUSTPILOT', state: 'COMING_SOON' }),
      ]),
    );
  });
});
