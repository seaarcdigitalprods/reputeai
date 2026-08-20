import { createHash } from 'node:crypto';

import {
  AuthenticateResultSchema,
  ConnectionInputSchema,
  ConnectionSchema,
  ConnectorRegistryEntrySchema,
  FetchPageSchema,
  FeedbackItemSchema,
  PublishResultSchema,
  RefreshResultSchema,
  SyncResultSchema,
  UnsupportedCapabilitySchema,
  type Connection,
  type ConnectorAdapter,
  type FeedbackItem,
} from './types';

const demoDate = new Date('2026-08-19T12:00:00.000Z');
const id = (value: string) =>
  createHash('sha256').update(value).digest('hex').slice(0, 20);

class DeterministicDemoConnector implements ConnectorAdapter {
  constructor(
    readonly source: 'GOOGLE' | 'FACEBOOK' | 'YELP',
    private readonly supportsComments: boolean,
  ) {}

  async authenticate(rawInput: unknown) {
    const input = ConnectionInputSchema.parse(rawInput);
    return AuthenticateResultSchema.parse({
      connection: {
        id: input.connectionId,
        organizationId: input.organizationId,
        source: this.source,
        state: 'CONNECTED',
        accessTokenReference: `demo:${this.source}:${input.connectionId}`,
        expiresAt: new Date(demoDate.getTime() + 86_400_000),
      },
      stateHistory: ['DISCONNECTED', 'AUTHENTICATING', 'CONNECTED'],
    });
  }

  async fetchReviews(connection: Connection, cursor?: string | null) {
    ConnectionSchema.parse(connection);
    if (cursor === 'done')
      return FetchPageSchema.parse({ kind: 'PAGE', items: [], nextCursor: null });
    return FetchPageSchema.parse({
      kind: 'PAGE',
      nextCursor: 'done',
      items: [
        FeedbackItemSchema.parse({
          organizationId: connection.organizationId,
          source: this.source,
          externalId: `${this.source.toLowerCase()}-review-001`,
          type: 'REVIEW',
          authorName: this.source === 'YELP' ? 'Jordan Lee' : 'Taylor Morgan',
          body:
            this.source === 'GOOGLE'
              ? 'The technician was professional and helpful.'
              : 'Scheduling was easy and the service was great.',
          rating: this.source === 'YELP' ? 4 : 5,
          permalink: `https://demo.reputeai.test/${this.source.toLowerCase()}/reviews/001`,
          parentExternalId: null,
          publishedAt: demoDate,
          locationExternalId: 'demo-location-001',
        }),
      ],
    });
  }

  async fetchComments(connection: Connection, cursor?: string | null) {
    ConnectionSchema.parse(connection);
    if (!this.supportsComments)
      return UnsupportedCapabilitySchema.parse({
        kind: 'UNSUPPORTED',
        capability: 'FETCH_COMMENTS',
        reason: `${this.source} does not expose comments in this demo adapter`,
      });
    if (cursor === 'done')
      return FetchPageSchema.parse({ kind: 'PAGE', items: [], nextCursor: null });
    return FetchPageSchema.parse({
      kind: 'PAGE',
      nextCursor: 'done',
      items: [
        FeedbackItemSchema.parse({
          organizationId: connection.organizationId,
          source: this.source,
          externalId: 'facebook-comment-001',
          type: 'SOCIAL_COMMENT',
          authorName: 'Casey Nguyen',
          body: 'Can someone share appointment availability?',
          rating: null,
          permalink: 'https://demo.reputeai.test/facebook/posts/001#comment-001',
          parentExternalId: 'facebook-post-001',
          publishedAt: demoDate,
          locationExternalId: 'demo-location-001',
        }),
      ],
    });
  }

  async publishResponse(
    connection: Connection,
    feedback: FeedbackItem,
    response: string,
    idempotencyKey: string,
  ) {
    ConnectionSchema.parse(connection);
    FeedbackItemSchema.parse(feedback);
    if (!response.trim()) throw new Error('response must not be empty');
    return PublishResultSchema.parse({
      kind: 'PUBLISHED',
      externalResponseId: `demo-response-${id(`${connection.id}:${feedback.externalId}:${idempotencyKey}`)}`,
      idempotencyKey,
      publishedAt: demoDate,
    });
  }

  async refreshToken(connection: Connection) {
    return RefreshResultSchema.parse({
      connection: {
        ...ConnectionSchema.parse(connection),
        state: 'CONNECTED',
        expiresAt: new Date(demoDate.getTime() + 86_400_000),
      },
      refreshed: true,
    });
  }

  async sync(connection: Connection, cursor?: string | null) {
    const refreshed = await this.refreshToken(connection);
    const reviews = await this.fetchReviews(refreshed.connection, cursor);
    const comments = await this.fetchComments(refreshed.connection, cursor);
    const reviewItems = reviews.kind === 'PAGE' ? reviews.items : [];
    const commentItems = comments.kind === 'PAGE' ? comments.items : [];
    const uniqueItems = [
      ...new Map(
        [...reviewItems, ...commentItems].map((item) => [
          `${item.organizationId}:${item.source}:${item.externalId}`,
          item,
        ]),
      ).values(),
    ];
    return SyncResultSchema.parse({
      connection: refreshed.connection,
      cursor: reviews.kind === 'PAGE' ? reviews.nextCursor : null,
      fetchedReviews: reviewItems.length,
      fetchedComments: commentItems.length,
      uniqueItems,
      stateHistory: ['CONNECTED', 'SYNCING', 'CONNECTED'],
    });
  }
}

export const googleDemoConnector = new DeterministicDemoConnector('GOOGLE', false);
export const facebookDemoConnector = new DeterministicDemoConnector('FACEBOOK', true);
export const yelpDemoConnector = new DeterministicDemoConnector('YELP', false);
export const connectorRegistry = [
  ConnectorRegistryEntrySchema.parse({
    source: 'GOOGLE',
    state: 'DISCONNECTED',
    available: true,
    adapter: 'googleDemoConnector',
  }),
  ConnectorRegistryEntrySchema.parse({
    source: 'FACEBOOK',
    state: 'DISCONNECTED',
    available: true,
    adapter: 'facebookDemoConnector',
  }),
  ConnectorRegistryEntrySchema.parse({
    source: 'YELP',
    state: 'DISCONNECTED',
    available: true,
    adapter: 'yelpDemoConnector',
  }),
  ConnectorRegistryEntrySchema.parse({
    source: 'INSTAGRAM',
    state: 'COMING_SOON',
    available: false,
    adapter: 'none',
  }),
  ConnectorRegistryEntrySchema.parse({
    source: 'TRUSTPILOT',
    state: 'COMING_SOON',
    available: false,
    adapter: 'none',
  }),
];
