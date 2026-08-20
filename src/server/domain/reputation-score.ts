import { z } from 'zod';

const DAY_MS = 24 * 60 * 60 * 1000;

export const scoreComponentNames = [
  'averageRating',
  'ratingTrend',
  'negativePercentage',
  'responseRate',
  'responseTime',
  'volume',
  'sentimentTrend',
  'unansweredNegatives',
] as const;
export const ScoreComponentNameSchema = z.enum(scoreComponentNames);
export type ScoreComponentName = z.infer<typeof ScoreComponentNameSchema>;

export const ScoreReviewSchema = z.object({
  id: z.string().min(1),
  locationId: z.string().min(1),
  publishedAt: z.coerce.date(),
  rating: z.number().int().min(1).max(5),
  sentimentScore: z.number().int().min(-100).max(100),
  publishedResponseAt: z.coerce.date().nullable().optional(),
});
export const ReputationScoreInputSchema = z
  .object({
    scope: z.enum(['ORGANIZATION', 'LOCATION']),
    scopeId: z.string().min(1),
    locationId: z.string().min(1).optional(),
    activeLocationCount: z.number().int().positive(),
    asOf: z.coerce.date(),
    reviews: z.array(ScoreReviewSchema),
  })
  .superRefine((input, context) => {
    if (input.scope === 'LOCATION' && !input.locationId)
      context.addIssue({
        code: 'custom',
        message: 'locationId is required for location scope',
        path: ['locationId'],
      });
  });
export const ReputationScoreResultSchema = z.object({
  formulaVersion: z.literal('v1'),
  label: z.literal('Reputation Score · Rolling 90 days'),
  scope: z.enum(['ORGANIZATION', 'LOCATION']),
  scopeId: z.string(),
  window: z.object({ start: z.coerce.date(), end: z.coerce.date() }),
  score: z.number().int().min(0).max(100).nullable(),
  previousScore: z.number().int().min(0).max(100).nullable(),
  scoreDelta: z.number().int().min(-100).max(100).nullable(),
  provisional: z.boolean(),
  rawInputs: z.object({
    reviewCount: z.number().int().nonnegative(),
    averageRating: z.number().nullable(),
    oneOrTwoStarCount: z.number().int().nonnegative(),
    publishedResponseCount: z.number().int().nonnegative(),
    medianResponseHours: z.number().nullable(),
    meanSentiment: z.number().nullable(),
    unansweredOneOrTwoStarCount: z.number().int().nonnegative(),
  }),
  components: z.array(
    z.object({
      name: ScoreComponentNameSchema,
      weight: z.number(),
      normalized: z.number().min(0).max(100),
      weightedPoints: z.number(),
    }),
  ),
  attribution: z.array(z.object({ name: ScoreComponentNameSchema, delta: z.number() })),
  topAttribution: z
    .array(z.object({ name: ScoreComponentNameSchema, delta: z.number() }))
    .max(3),
});
export type ReputationScoreInput = z.input<typeof ReputationScoreInputSchema>;
export type ReputationScoreResult = z.output<typeof ReputationScoreResultSchema>;

type Review = z.output<typeof ScoreReviewSchema>;
type Metrics = ReturnType<typeof metrics>;
type Component = ReputationScoreResult['components'][number];
const weights: Record<ScoreComponentName, number> = {
  averageRating: 25,
  ratingTrend: 10,
  negativePercentage: 15,
  responseRate: 15,
  responseTime: 10,
  volume: 10,
  sentimentTrend: 10,
  unansweredNegatives: 5,
};
const clamp = (value: number) => Math.min(100, Math.max(0, value));
const roundToSix = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const reviewsInWindow = (reviews: Review[], start: Date, end: Date) =>
  reviews.filter((review) => review.publishedAt >= start && review.publishedAt < end);

function metrics(reviews: Review[]) {
  const responseHours = reviews
    .filter((review) => review.publishedResponseAt)
    .map(
      (review) =>
        (review.publishedResponseAt!.getTime() - review.publishedAt.getTime()) /
        3_600_000,
    )
    .filter((hours) => hours >= 0);
  const oneOrTwoStarCount = reviews.filter((review) => review.rating <= 2).length;
  return {
    reviewCount: reviews.length,
    averageRating: reviews.length
      ? average(reviews.map((review) => review.rating))
      : null,
    oneOrTwoStarCount,
    publishedResponseCount: responseHours.length,
    medianResponseHours: responseHours.length ? median(responseHours) : null,
    meanSentiment: reviews.length
      ? average(reviews.map((review) => review.sentimentScore))
      : null,
    unansweredOneOrTwoStarCount: reviews.filter(
      (review) => review.rating <= 2 && !review.publishedResponseAt,
    ).length,
  };
}

function buildComponents(
  current: Metrics,
  prior: Metrics,
  activeLocationCount: number,
): Component[] {
  const normalized: Record<ScoreComponentName, number> = {
    averageRating: clamp(((current.averageRating! - 1) / 4) * 100),
    ratingTrend:
      prior.averageRating === null
        ? 50
        : clamp(50 + (current.averageRating! - prior.averageRating) * 50),
    negativePercentage: 100 - (current.oneOrTwoStarCount / current.reviewCount) * 100,
    responseRate: (current.publishedResponseCount / current.reviewCount) * 100,
    responseTime:
      current.medianResponseHours === null
        ? 0
        : clamp(100 - (current.medianResponseHours / 48) * 100),
    volume: clamp((current.reviewCount / (20 * activeLocationCount)) * 100),
    sentimentTrend:
      prior.meanSentiment === null
        ? 50
        : clamp(50 + (current.meanSentiment! - prior.meanSentiment) / 2),
    unansweredNegatives:
      current.oneOrTwoStarCount === 0
        ? 100
        : 100 *
          (1 -
            current.unansweredOneOrTwoStarCount / Math.max(current.oneOrTwoStarCount, 1)),
  };
  return scoreComponentNames.map((name) => ({
    name,
    weight: weights[name],
    normalized: roundToSix(normalized[name]),
    weightedPoints: roundToSix((normalized[name] * weights[name]) / 100),
  }));
}

function calculateWindow(
  reviews: Review[],
  start: Date,
  end: Date,
  activeLocationCount: number,
) {
  const current = metrics(reviewsInWindow(reviews, start, end));
  if (!current.reviewCount) return null;
  const prior = metrics(
    reviewsInWindow(reviews, new Date(start.getTime() - 90 * DAY_MS), start),
  );
  const components = buildComponents(current, prior, activeLocationCount);
  return {
    rawInputs: current,
    components,
    score: Math.round(
      components.reduce((sum, component) => sum + component.weightedPoints, 0),
    ),
  };
}

/** A pure, reproducible implementation of Reputation Score formula version v1. */
export class ReputationScoreService {
  static calculate(rawInput: ReputationScoreInput): ReputationScoreResult {
    const input = ReputationScoreInputSchema.parse(rawInput);
    const scoped = input.reviews.filter(
      (review) =>
        input.scope === 'ORGANIZATION' || review.locationId === input.locationId,
    );
    const end = new Date(input.asOf.getTime());
    const start = new Date(end.getTime() - 90 * DAY_MS);
    const activeLocations = input.scope === 'LOCATION' ? 1 : input.activeLocationCount;
    const current = calculateWindow(scoped, start, end, activeLocations);
    if (!current)
      return ReputationScoreResultSchema.parse({
        formulaVersion: 'v1',
        label: 'Reputation Score · Rolling 90 days',
        scope: input.scope,
        scopeId: input.scopeId,
        window: { start, end },
        score: null,
        previousScore: null,
        scoreDelta: null,
        provisional: false,
        rawInputs: {
          reviewCount: 0,
          averageRating: null,
          oneOrTwoStarCount: 0,
          publishedResponseCount: 0,
          medianResponseHours: null,
          meanSentiment: null,
          unansweredOneOrTwoStarCount: 0,
        },
        components: [],
        attribution: [],
        topAttribution: [],
      });
    const previous = calculateWindow(
      scoped,
      new Date(start.getTime() - 90 * DAY_MS),
      start,
      activeLocations,
    );
    const scoreDelta = previous ? current.score - previous.score : null;
    const attribution =
      previous && scoreDelta !== null
        ? this.attribution(current.components, previous.components, scoreDelta)
        : [];
    return ReputationScoreResultSchema.parse({
      formulaVersion: 'v1',
      label: 'Reputation Score · Rolling 90 days',
      scope: input.scope,
      scopeId: input.scopeId,
      window: { start, end },
      score: current.score,
      previousScore: previous?.score ?? null,
      scoreDelta,
      provisional: current.rawInputs.reviewCount < 5,
      rawInputs: current.rawInputs,
      components: current.components,
      attribution,
      topAttribution: [...attribution]
        .sort(
          (left, right) =>
            Math.abs(right.delta) - Math.abs(left.delta) ||
            left.name.localeCompare(right.name),
        )
        .slice(0, 3),
    });
  }

  private static attribution(
    current: Component[],
    previous: Component[],
    scoreDelta: number,
  ) {
    const deltas = current.map((component, index) => ({
      name: component.name,
      delta: roundToSix(component.weightedPoints - previous[index].weightedPoints),
    }));
    const largest = deltas.reduce(
      (best, candidate) =>
        Math.abs(candidate.delta) > Math.abs(best.delta) ? candidate : best,
      deltas[0],
    );
    largest.delta = roundToSix(
      largest.delta + scoreDelta - deltas.reduce((sum, item) => sum + item.delta, 0),
    );
    return deltas;
  }
}
