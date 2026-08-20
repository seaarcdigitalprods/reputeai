import { describe, expect, it } from 'vitest';

import { ReputationScoreService } from './reputation-score';

const asOf = new Date('2026-08-19T00:00:00.000Z');
const daysBefore = (days: number) => new Date(asOf.getTime() - days * 86_400_000);
const review = (
  id: string,
  days: number,
  rating = 5,
  sentimentScore = 80,
  responseHours: number | null = 2,
  locationId = 'seattle',
) => ({
  id,
  locationId,
  publishedAt: daysBefore(days),
  rating,
  sentimentScore,
  publishedResponseAt:
    responseHours === null
      ? null
      : new Date(daysBefore(days).getTime() + responseHours * 3_600_000),
});

describe('ReputationScoreService', () => {
  it('uses the fixed rolling 90-day window and exact formula weights', () => {
    const result = ReputationScoreService.calculate({
      scope: 'ORGANIZATION',
      scopeId: 'org',
      activeLocationCount: 1,
      asOf,
      reviews: [review('current', 1)],
    });
    expect(result.score).toBe(80);
    expect(result.provisional).toBe(true);
    expect(result.components).toMatchObject([
      { name: 'averageRating', weight: 25, normalized: 100, weightedPoints: 25 },
      { name: 'ratingTrend', weight: 10, normalized: 50, weightedPoints: 5 },
      { name: 'negativePercentage', weight: 15, normalized: 100, weightedPoints: 15 },
      { name: 'responseRate', weight: 15, normalized: 100, weightedPoints: 15 },
      {
        name: 'responseTime',
        weight: 10,
        normalized: 95.833333,
        weightedPoints: 9.583333,
      },
      { name: 'volume', weight: 10, normalized: 5, weightedPoints: 0.5 },
      { name: 'sentimentTrend', weight: 10, normalized: 50, weightedPoints: 5 },
      { name: 'unansweredNegatives', weight: 5, normalized: 100, weightedPoints: 5 },
    ]);
    expect(result.window.start).toEqual(daysBefore(90));
  });

  it('returns no score with no current reviews and excludes boundary/other-location reviews', () => {
    const noScore = ReputationScoreService.calculate({
      scope: 'LOCATION',
      scopeId: 'seattle',
      locationId: 'seattle',
      activeLocationCount: 99,
      asOf,
      reviews: [review('prior', 91), review('other', 1, 5, 80, 2, 'bellevue')],
    });
    expect(noScore.score).toBeNull();
    expect(noScore.components).toEqual([]);
  });

  it('sets response-time to zero with zero published responses', () => {
    const result = ReputationScoreService.calculate({
      scope: 'ORGANIZATION',
      scopeId: 'org',
      activeLocationCount: 1,
      asOf,
      reviews: [review('one', 1, 3, 0, null)],
    });
    expect(
      result.components.find((component) => component.name === 'responseTime'),
    ).toMatchObject({ normalized: 0, weightedPoints: 0 });
  });

  it('calculates previous score and attribution that sums to the exact displayed delta', () => {
    const result = ReputationScoreService.calculate({
      scope: 'ORGANIZATION',
      scopeId: 'org',
      activeLocationCount: 1,
      asOf,
      reviews: [
        review('current-1', 1, 5, 80),
        review('current-2', 2, 5, 80),
        review('prior-1', 91, 1, -80, null),
        review('prior-2', 92, 1, -80, null),
      ],
    });
    expect(result.previousScore).not.toBeNull();
    expect(result.scoreDelta).toBe(result.score! - result.previousScore!);
    expect(result.attribution.reduce((sum, item) => sum + item.delta, 0)).toBe(
      result.scoreDelta,
    );
    expect(result.topAttribution).toHaveLength(3);
  });
});
