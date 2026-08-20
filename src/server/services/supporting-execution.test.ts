import { describe, expect, it } from 'vitest';

import {
  completedManualIdempotencyKeys,
  deduplicateConnectorFeedback,
} from '@/server/services/supporting-execution';

describe('supporting workflow execution helpers', () => {
  it('deduplicates connector feedback by provider source and external ID', () => {
    const item = {
      organizationId: 'organization-a',
      source: 'GOOGLE' as const,
      externalId: 'review-1',
      type: 'REVIEW' as const,
      authorName: 'Taylor',
      body: 'Helpful service.',
      rating: 5,
      permalink: 'https://demo.example.test/review-1',
      parentExternalId: null,
      publishedAt: new Date('2026-08-20T00:00:00.000Z'),
      locationExternalId: null,
    };

    expect(
      deduplicateConnectorFeedback([
        item,
        { ...item, body: 'The newest provider payload wins.' },
        { ...item, source: 'FACEBOOK', externalId: 'review-1' },
      ]),
    ).toEqual([
      { ...item, body: 'The newest provider payload wins.' },
      { ...item, source: 'FACEBOOK', externalId: 'review-1' },
    ]);
  });

  it('keeps failed manual runs eligible for retry', () => {
    expect([
      ...completedManualIdempotencyKeys('rule-1', [
        { feedbackItemId: 'failed-feedback', status: 'FAILED' },
        { feedbackItemId: 'completed-feedback', status: 'SUCCEEDED' },
      ]),
    ]).toHaveLength(1);
  });
});
