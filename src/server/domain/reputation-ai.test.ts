import { describe, expect, it } from 'vitest';

import { ReputationAI, sentimentLevelFor } from './reputation-ai';

describe('ReputationAI', () => {
  it.each([
    [-100, 'VERY_NEGATIVE'],
    [-60, 'VERY_NEGATIVE'],
    [-59, 'NEGATIVE'],
    [-20, 'NEGATIVE'],
    [-19, 'NEUTRAL'],
    [19, 'NEUTRAL'],
    [20, 'POSITIVE'],
    [59, 'POSITIVE'],
    [60, 'VERY_POSITIVE'],
    [100, 'VERY_POSITIVE'],
  ] as const)('uses approved sentiment boundary %s', (score, level) =>
    expect(sentimentLevelFor(score)).toBe(level),
  );

  it('extracts deterministic topics and employee praise only on exact positive matches', () => {
    const positive = ReputationAI.analyzeFeedback({
      id: 'one',
      rating: 5,
      employeeNames: ['José', 'Ann'],
      body: 'José was an excellent technician during our heating repair.',
    });
    const collision = ReputationAI.analyzeFeedback({
      id: 'two',
      rating: 5,
      employeeNames: ['Ann'],
      body: 'Annette provided great service.',
    });
    expect(positive.topics).toEqual(
      expect.arrayContaining(['Heating repair', 'Service quality']),
    );
    expect(positive.employeePraise.map((item) => item.employeeName)).toEqual(['José']);
    expect(collision.employeePraise).toEqual([]);
  });

  it('returns all variants, transforms without mutation semantics, and gates flagged publication', () => {
    const variants = ReputationAI.generateResponseVariants({
      reviewerName: 'Sam',
      reviewBody: 'Bad experience',
      rating: 1,
      brandName: 'Evergreen',
      safetyFlags: ['LOW_RATING'],
    });
    expect(variants.variants.map((item) => item.variant)).toEqual([
      'PROFESSIONAL',
      'FRIENDLY',
      'SHORT',
    ]);
    for (const transform of [
      'SHORTEN',
      'FRIENDLIER',
      'PROFESSIONAL',
      'ADD_EMPATHY',
    ] as const) {
      expect(
        ReputationAI.transformResponse({ text: variants.variants[0].text, transform }),
      ).toMatchObject({ createsNewRevision: true, transform });
    }
    expect(
      ReputationAI.canPublish({
        safetyFlags: ['LOW_RATING'],
        acknowledged: false,
        explicitHumanAction: true,
      }),
    ).toEqual({ allowed: false, requiresAcknowledgement: true });
    expect(
      ReputationAI.canPublish({
        safetyFlags: ['LOW_RATING'],
        acknowledged: true,
        explicitHumanAction: true,
      }),
    ).toEqual({ allowed: true, requiresAcknowledgement: false });
  });

  it('flags safe evidence without preserving unescaped HTML', () => {
    const analysis = ReputationAI.analyzeFeedback({
      id: 'three',
      rating: 1,
      employeeNames: [],
      body: 'There is a gas leak <script> and I want a refund.',
    });
    expect(analysis.safetyFlags).toEqual(
      expect.arrayContaining(['LOW_RATING', 'SAFETY_EMERGENCY', 'COMPENSATION_REFUND']),
    );
    expect(analysis.evidence.map((item) => item.evidence).join(' ')).not.toContain(
      '<script>',
    );
  });
});
