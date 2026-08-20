# Reputation Score v1

`ReputationScoreService` calculates **Reputation Score · Rolling 90 days** from reviews published in `[asOf - 90 days, asOf)`. It compares that fixed window with the preceding 90-day window, independently from dashboard date filters. Social comments are intentionally excluded.

The normalized components and weights are average rating 25%, rating trend 10%, negative percentage 15%, response rate 15%, response time 10%, volume 10%, sentiment trend 10%, and unanswered negatives 5%. `clamp(x)` means `min(100, max(0, x))`.

| Component            | Formula                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| Average rating       | `clamp((averageRating - 1) / 4 * 100)`                                                          |
| Rating trend         | `clamp(50 + (currentAverage - priorAverage) * 50)`                                              |
| Negative percentage  | `100 - oneOrTwoStarCount / reviewCount * 100`                                                   |
| Response rate        | `publishedResponseCount / reviewCount * 100`                                                    |
| Response time        | `0` with no published responses; otherwise `clamp(100 - medianResponseHours / 48 * 100)`        |
| Volume               | `clamp(reviewCount / (20 * activeLocationCount) * 100)`; location scope uses one                |
| Sentiment trend      | `clamp(50 + (currentMeanSentiment - priorMeanSentiment) / 2)`                                   |
| Unanswered negatives | `100 * (1 - unansweredOneOrTwoStarCount / max(oneOrTwoStarCount, 1))`, or 100 with no negatives |

The final score is the rounded weighted-point sum. No current reviews produces no score; one to four reviews is `provisional`; missing prior data makes both trend components neutral (50). The previous score is calculated over the previous 90-day window against its own predecessor. Component attribution is current weighted points minus previous weighted points. Any rounding residual is assigned to the largest absolute contributor so the attribution sum exactly equals the displayed integer score delta.

## Example

```ts
const score = ReputationScoreService.calculate({
  scope: 'ORGANIZATION',
  scopeId: 'organization-id',
  activeLocationCount: 3,
  asOf: new Date('2026-08-19T00:00:00Z'),
  reviews,
});

// score.label is "Reputation Score · Rolling 90 days"
// score.components contains reproducible normalized values and weighted points.
// score.attribution sums exactly to score.scoreDelta when a prior score exists.
```
