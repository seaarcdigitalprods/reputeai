type FeedbackSource = 'GOOGLE' | 'FACEBOOK' | 'YELP' | 'INSTAGRAM' | 'TRUSTPILOT';
type FeedbackType = 'REVIEW' | 'SOCIAL_COMMENT';
type SentimentLevel =
  'VERY_NEGATIVE' | 'NEGATIVE' | 'NEUTRAL' | 'POSITIVE' | 'VERY_POSITIVE';
type ReviewStatus =
  | 'NEW'
  | 'ASSIGNED'
  | 'DRAFTING'
  | 'AWAITING_APPROVAL'
  | 'RESPONDED'
  | 'ESCALATED'
  | 'RESOLVED';
type Urgency = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
import { withTenantRepository } from '@/server/db';
import { evaluateDefaultAlerts, mergeAlertCandidates } from '@/server/domain/alerts';
import { evaluateAutomations } from '@/server/domain/automations';
import { ReputationAI } from '@/server/domain/reputation-ai';
import { ReputationScoreService } from '@/server/domain/reputation-score';

type TenantAuth = Readonly<{ userId: string; organizationId: string }>;
type DashboardOptions = Readonly<{
  locationId?: string;
  rangeDays?: 7 | 30 | 90;
  now?: Date;
}>;
type InboxFilters = Readonly<{
  page?: number;
  pageSize?: number;
  locationId?: string;
  status?: ReviewStatus | readonly ReviewStatus[];
  source?: FeedbackSource | readonly FeedbackSource[];
  urgency?: Urgency | readonly Urgency[];
  type?: FeedbackType | readonly FeedbackType[];
  rating?: number | readonly number[];
  sentiment?: SentimentLevel | readonly SentimentLevel[];
  responded?: boolean;
  publishedAfter?: Date;
  publishedBefore?: Date;
  assigneeMembershipId?: string | null;
  search?: string;
}>;

const DAY_MS = 86_400_000;
const asArray = <Value>(
  value: Value | readonly Value[] | undefined,
): Value[] | undefined => {
  if (value === undefined) return undefined;
  return Array.isArray(value) ? [...value] : [value as Value];
};
function zonedDayKey(value: Date, timeZone: string): string {
  const fields = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const field = (type: Intl.DateTimeFormatPartTypes) =>
    fields.find((part) => part.type === type)!.value;
  return `${field('year')}-${field('month')}-${field('day')}`;
}

function shiftDayKey(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

function zonedDayStart(day: string, timeZone: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  const utcMidnight = new Date(Date.UTC(year, month - 1, date));
  const fields = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(utcMidnight);
  const field = (type: Intl.DateTimeFormatPartTypes) =>
    Number(fields.find((part) => part.type === type)!.value);
  const localAsUtc = Date.UTC(
    field('year'),
    field('month') - 1,
    field('day'),
    field('hour'),
    field('minute'),
    field('second'),
  );
  return new Date(utcMidnight.getTime() - (localAsUtc - utcMidnight.getTime()));
}
const average = (values: number[]) =>
  values.length
    ? Math.round(
        (values.reduce((total, value) => total + value, 0) / values.length) * 100,
      ) / 100
    : null;
const difference = (current: number | null, previous: number | null) =>
  current === null || previous === null
    ? null
    : Math.round((current - previous) * 100) / 100;

function feedbackWhere(organizationId: string, options: DashboardOptions = {}) {
  return {
    organizationId,
    ...(options.locationId ? { locationId: options.locationId } : {}),
  };
}

/** Returns all dashboard data from one RLS-scoped repository transaction. */
export async function getDashboardData(auth: TenantAuth, options: DashboardOptions = {}) {
  const now = options.now ?? new Date();
  const rangeDays = options.rangeDays ?? 30;
  // A comparison between two 90-day rolling scores needs the 90-day baseline
  // preceding the earlier score, so retain a full 270 days of reviews.
  const historyStart = new Date(now.getTime() - 270 * DAY_MS);
  return withTenantRepository(auth, 'workspace:read', async ({ db, organizationId }) => {
    const where = feedbackWhere(organizationId, options);
    const scoreWhere = {
      organizationId,
      ...(options.locationId ? { locationId: options.locationId } : {}),
    };
    const [
      organization,
      locations,
      feedback,
      analyses,
      responses,
      alerts,
      scoreSnapshots,
      insights,
      totalReviewCount,
    ] = await Promise.all([
      db.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { name: true, slug: true, timezone: true },
      }),
      db.location.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: 'asc' },
      }),
      db.feedbackItem.findMany({
        where: { ...where, publishedAt: { gte: historyStart, lt: now } },
        select: {
          id: true,
          locationId: true,
          type: true,
          source: true,
          rating: true,
          status: true,
          urgency: true,
          publishedAt: true,
          authorName: true,
          body: true,
        },
        orderBy: { publishedAt: 'desc' },
      }),
      db.feedbackAnalysis.findMany({
        where: { organizationId, createdAt: { gte: historyStart, lt: now } },
        select: {
          feedbackItemId: true,
          sentimentScore: true,
          sentimentLevel: true,
          topics: true,
        },
      }),
      db.publishedResponse.findMany({
        where: { organizationId, status: 'PUBLISHED', publishedAt: { not: null } },
        select: { feedbackItemId: true, publishedAt: true },
      }),
      db.alert.findMany({
        where: { organizationId, status: 'OPEN' },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      db.reputationScoreSnapshot.findMany({
        where: scoreWhere,
        orderBy: { calculatedAt: 'asc' },
        take: 100,
      }),
      db.insightCard.findMany({
        where: {
          organizationId,
          isActive: true,
          ...(options.locationId ? { locationId: options.locationId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      db.feedbackItem.count({
        where: { ...where, type: 'REVIEW', rating: { not: null } },
      }),
    ]);
    const feedbackIds = new Set(feedback.map((item) => item.id));
    const scopedAnalyses = analyses.filter((analysis) =>
      feedbackIds.has(analysis.feedbackItemId),
    );
    const responseByFeedback = new Map(
      responses.map((response) => [response.feedbackItemId, response.publishedAt]),
    );
    const analysisByFeedback = new Map(
      scopedAnalyses.map((analysis) => [analysis.feedbackItemId, analysis]),
    );
    const reviews = feedback.filter(
      (item) => item.type === 'REVIEW' && item.rating !== null,
    );
    const today = zonedDayKey(now, organization.timezone);
    const currentStartDay = shiftDayKey(today, -(rangeDays - 1));
    const previousStartDay = shiftDayKey(currentStartDay, -rangeDays);
    const currentStart = zonedDayStart(currentStartDay, organization.timezone);
    const previousStart = zonedDayStart(previousStartDay, organization.timezone);
    const monthStartDay = `${today.slice(0, 7)}-01`;
    const monthStart = zonedDayStart(monthStartDay, organization.timezone);
    const previousMonthStart = zonedDayStart(
      `${shiftDayKey(monthStartDay, -1).slice(0, 7)}-01`,
      organization.timezone,
    );
    const currentReviews = reviews.filter(
      (item) => item.publishedAt >= currentStart && item.publishedAt <= now,
    );
    const currentReviewIds = new Set(currentReviews.map((review) => review.id));
    const previousReviews = reviews.filter(
      (item) => item.publishedAt >= previousStart && item.publishedAt < currentStart,
    );
    const reviewsThisMonth = reviews.filter(
      (item) => item.publishedAt >= monthStart && item.publishedAt <= now,
    );
    const previousMonthReviews = reviews.filter(
      (item) => item.publishedAt >= previousMonthStart && item.publishedAt < monthStart,
    );
    const responseMetrics = (items: typeof reviews) => {
      const responseHours = items
        .map((item) => {
          const publishedAt = responseByFeedback.get(item.id);
          return publishedAt
            ? (publishedAt.getTime() - item.publishedAt.getTime()) / 3_600_000
            : null;
        })
        .filter((hours): hours is number => hours !== null && hours >= 0);
      return {
        responseRate: items.length
          ? Math.round(
              (items.filter((item) => responseByFeedback.has(item.id)).length /
                items.length) *
                100,
            )
          : 0,
        averageResponseHours: average(responseHours),
      };
    };
    const currentResponseMetrics = responseMetrics(currentReviews);
    const previousResponseMetrics = responseMetrics(previousReviews);
    const ratingDistribution = [1, 2, 3, 4, 5].map((rating) => ({
      rating,
      count: currentReviews.filter((item) => item.rating === rating).length,
    }));
    const sourceDistribution = [...new Set(currentReviews.map((item) => item.source))]
      .sort()
      .map((source) => ({
        source,
        count: currentReviews.filter((item) => item.source === source).length,
      }));
    const trend = Array.from({ length: rangeDays }, (_, index) => {
      const key = shiftDayKey(currentStartDay, index);
      const dayReviews = currentReviews.filter(
        (item) => zonedDayKey(item.publishedAt, organization.timezone) === key,
      );
      const reviewIds = new Set(dayReviews.map((item) => item.id));
      const dayAnalyses = scopedAnalyses.filter((analysis) =>
        reviewIds.has(analysis.feedbackItemId),
      );
      return {
        date: key,
        reviewCount: dayReviews.length,
        averageRating: average(dayReviews.map((item) => item.rating!)),
        averageSentiment: average(dayAnalyses.map((analysis) => analysis.sentimentScore)),
      };
    });
    const locationComparison = locations.map((location) => {
      const locationReviews = currentReviews.filter(
        (item) => item.locationId === location.id,
      );
      const responded = locationReviews.filter((item) => responseByFeedback.has(item.id));
      const latestScore = scoreSnapshots
        .filter((snapshot) => snapshot.locationId === location.id)
        .at(-1);
      return {
        locationId: location.id,
        name: location.name,
        reviewCount: locationReviews.length,
        averageRating: average(locationReviews.map((item) => item.rating!)),
        responseRate: locationReviews.length
          ? Math.round((responded.length / locationReviews.length) * 100)
          : 0,
        score: latestScore?.total ?? null,
      };
    });
    const scoreReviews = reviews.map((item) => ({
      id: item.id,
      locationId: item.locationId ?? 'unassigned',
      publishedAt: item.publishedAt,
      rating: item.rating!,
      sentimentScore: analysisByFeedback.get(item.id)?.sentimentScore ?? 0,
      publishedResponseAt: responseByFeedback.get(item.id) ?? null,
    }));
    const rollingScore = ReputationScoreService.calculate({
      scope: options.locationId ? 'LOCATION' : 'ORGANIZATION',
      scopeId: options.locationId ?? organizationId,
      locationId: options.locationId,
      activeLocationCount: locations.length || 1,
      asOf: now,
      reviews: scoreReviews,
    });
    const previousRollingScore = ReputationScoreService.calculate({
      scope: options.locationId ? 'LOCATION' : 'ORGANIZATION',
      scopeId: options.locationId ?? organizationId,
      locationId: options.locationId,
      activeLocationCount: locations.length || 1,
      asOf: new Date(now.getTime() - 90 * DAY_MS),
      reviews: scoreReviews,
    });
    return {
      organization,
      kpis: {
        reviewCount: currentReviews.length,
        averageRating: average(currentReviews.map((item) => item.rating!)),
        totalReviews: totalReviewCount,
        reviewsThisMonth: reviewsThisMonth.length,
        reviewsThisMonthDelta: reviewsThisMonth.length - previousMonthReviews.length,
        responseRate: currentResponseMetrics.responseRate,
        averageResponseHours: currentResponseMetrics.averageResponseHours,
        negativeReviews: currentReviews.filter((item) => item.rating! <= 2).length,
        unansweredReviews: currentReviews.filter(
          (item) => !responseByFeedback.has(item.id),
        ).length,
        deltas: {
          averageRating: difference(
            average(currentReviews.map((item) => item.rating!)),
            average(previousReviews.map((item) => item.rating!)),
          ),
          reviewCount: currentReviews.length - previousReviews.length,
          responseRate:
            currentResponseMetrics.responseRate - previousResponseMetrics.responseRate,
          averageResponseHours: difference(
            currentResponseMetrics.averageResponseHours,
            previousResponseMetrics.averageResponseHours,
          ),
          negativeReviews:
            currentReviews.filter((item) => item.rating! <= 2).length -
            previousReviews.filter((item) => item.rating! <= 2).length,
          unansweredReviews:
            currentReviews.filter((item) => !responseByFeedback.has(item.id)).length -
            previousReviews.filter((item) => !responseByFeedback.has(item.id)).length,
        },
        openAlertCount: alerts.length,
      },
      rollingScore,
      rollingScoreComparison: {
        current: rollingScore.score,
        previous: previousRollingScore.score,
        delta: difference(rollingScore.score, previousRollingScore.score),
      },
      scoreHistory: scoreSnapshots
        .filter((snapshot) => snapshot.locationId === (options.locationId ?? null))
        .map((snapshot) => ({
          calculatedAt: snapshot.calculatedAt,
          total: snapshot.total,
          previousTotal: snapshot.previousTotal,
          provisional: snapshot.provisional,
        })),
      trend,
      ratingDistribution,
      sourceDistribution,
      sentimentDistribution: [
        'VERY_NEGATIVE',
        'NEGATIVE',
        'NEUTRAL',
        'POSITIVE',
        'VERY_POSITIVE',
      ].map((level) => ({
        level,
        count: scopedAnalyses.filter(
          (analysis) =>
            analysis.sentimentLevel === level &&
            currentReviewIds.has(analysis.feedbackItemId),
        ).length,
      })),
      locationComparison,
      alerts,
      insights,
      range: {
        days: rangeDays,
        timeZone: organization.timezone,
        start: currentStart,
        end: now,
      },
      recentFeedback: feedback
        .filter((item) => item.publishedAt >= currentStart)
        .slice(0, 6)
        .map((item) => ({
          ...item,
          sentiment: analysisByFeedback.get(item.id)?.sentimentLevel ?? null,
          responded: responseByFeedback.has(item.id),
        })),
    };
  });
}

export type DashboardData = Awaited<ReturnType<typeof getDashboardData>>;

/** Provides filterable, paginated inbox rows without leaking relations from another tenant. */
export async function getInboxPage(auth: TenantAuth, filters: InboxFilters = {}) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25));
  return withTenantRepository(auth, 'feedback:read', async ({ db, organizationId }) => {
    const statuses = asArray<ReviewStatus>(filters.status);
    const sources = asArray<FeedbackSource>(filters.source);
    const urgencies = asArray<Urgency>(filters.urgency);
    const types = asArray<FeedbackType>(filters.type);
    const ratings = asArray<number>(filters.rating);
    const sentiments = asArray<SentimentLevel>(filters.sentiment);
    const matchingAnalysisIds = sentiments
      ? await db.feedbackAnalysis
          .findMany({
            where: { organizationId, sentimentLevel: { in: sentiments } },
            select: { feedbackItemId: true },
          })
          .then((items) => [...new Set(items.map((item) => item.feedbackItemId))])
      : undefined;
    const respondedIds =
      filters.responded === undefined
        ? undefined
        : await db.publishedResponse
            .findMany({
              where: { organizationId, status: 'PUBLISHED' },
              select: { feedbackItemId: true },
            })
            .then((items) => [...new Set(items.map((item) => item.feedbackItemId))]);
    const where = {
      organizationId,
      ...(filters.locationId ? { locationId: filters.locationId } : {}),
      ...(statuses ? { status: { in: statuses } } : {}),
      ...(sources ? { source: { in: sources } } : {}),
      ...(urgencies ? { urgency: { in: urgencies } } : {}),
      ...(types ? { type: { in: types } } : {}),
      ...(ratings ? { rating: { in: ratings } } : {}),
      ...(matchingAnalysisIds ? { id: { in: matchingAnalysisIds } } : {}),
      ...(respondedIds
        ? { id: filters.responded ? { in: respondedIds } : { notIn: respondedIds } }
        : {}),
      ...(filters.publishedAfter || filters.publishedBefore
        ? {
            publishedAt: {
              ...(filters.publishedAfter ? { gte: filters.publishedAfter } : {}),
              ...(filters.publishedBefore ? { lte: filters.publishedBefore } : {}),
            },
          }
        : {}),
      ...(filters.assigneeMembershipId !== undefined
        ? { assigneeMembershipId: filters.assigneeMembershipId }
        : {}),
      ...(filters.search?.trim()
        ? {
            OR: [
              {
                authorName: {
                  contains: filters.search.trim(),
                  mode: 'insensitive' as const,
                },
              },
              { body: { contains: filters.search.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [total, items, locations, memberships] = await Promise.all([
      db.feedbackItem.count({ where }),
      db.feedbackItem.findMany({
        where,
        orderBy: [{ urgency: 'desc' }, { publishedAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.location.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: 'asc' },
      }),
      db.membership.findMany({
        where: { organizationId, status: 'ACTIVE' },
        select: { id: true, role: true },
      }),
    ]);
    const ids = items.map((item) => item.id);
    const [analyses, drafts, publishedResponses] = await Promise.all([
      db.feedbackAnalysis.findMany({
        where: { organizationId, feedbackItemId: { in: ids } },
        orderBy: { version: 'desc' },
      }),
      db.responseDraft.findMany({
        where: { organizationId, feedbackItemId: { in: ids } },
        orderBy: { revision: 'desc' },
      }),
      db.publishedResponse.findMany({
        where: { organizationId, feedbackItemId: { in: ids } },
      }),
    ]);
    const analysisByFeedback = new Map(
      analyses.map((analysis) => [analysis.feedbackItemId, analysis]),
    );
    const latestDraftByFeedback = new Map(
      drafts.map((draft) => [draft.feedbackItemId, draft]),
    );
    const publishedResponseByFeedback = new Map(
      publishedResponses.map((response) => [response.feedbackItemId, response]),
    );
    return {
      page,
      pageSize,
      total,
      pageCount: Math.ceil(total / pageSize),
      filters: { locations, memberships },
      items: items.map((item) => ({
        ...item,
        analysis: analysisByFeedback.get(item.id) ?? null,
        latestDraft: latestDraftByFeedback.get(item.id) ?? null,
        publishedResponse: publishedResponseByFeedback.get(item.id) ?? null,
      })),
    };
  });
}

/** Loads a feedback detail view and all tenant-owned supporting relations in one transaction. */
export async function getFeedbackDetail(auth: TenantAuth, feedbackItemId: string) {
  return withTenantRepository(auth, 'feedback:read', async ({ db, organizationId }) => {
    const feedback = await db.feedbackItem.findFirst({
      where: { id: feedbackItemId, organizationId },
    });
    if (!feedback) return null;
    const [
      location,
      analysis,
      assignments,
      notes,
      drafts,
      responses,
      alerts,
      automationRuns,
      auditEvents,
      memberships,
      settings,
    ] = await Promise.all([
      feedback.locationId
        ? db.location.findFirst({ where: { id: feedback.locationId, organizationId } })
        : null,
      db.feedbackAnalysis.findMany({
        where: { organizationId, feedbackItemId },
        orderBy: { version: 'desc' },
      }),
      db.feedbackAssignmentEvent.findMany({
        where: { organizationId, feedbackItemId },
        orderBy: { createdAt: 'asc' },
      }),
      db.internalNote.findMany({
        where: { organizationId, feedbackItemId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      db.responseDraft.findMany({
        where: { organizationId, feedbackItemId },
        orderBy: { revision: 'desc' },
      }),
      db.publishedResponse.findMany({
        where: { organizationId, feedbackItemId },
        orderBy: { createdAt: 'desc' },
      }),
      db.alert.findMany({
        where: { organizationId, feedbackItemId },
        orderBy: { createdAt: 'desc' },
      }),
      db.automationRun.findMany({
        where: { organizationId, feedbackItemId },
        orderBy: { createdAt: 'desc' },
      }),
      db.auditEvent.findMany({
        where: { organizationId, targetType: 'feedback_item', targetId: feedbackItemId },
        orderBy: { createdAt: 'desc' },
      }),
      db.membership.findMany({
        where: { organizationId, status: 'ACTIVE' },
        select: { id: true, role: true },
      }),
      db.organizationSettings.findFirst({
        where: { organizationId },
        select: { requireResponseApproval: true },
      }),
    ]);
    return {
      feedback,
      location,
      analysis,
      assignments,
      notes,
      drafts,
      responses,
      alerts,
      automationRuns,
      auditEvents,
      memberships,
      requireResponseApproval: settings?.requireResponseApproval ?? true,
    };
  });
}

/** Shared summaries for connectors, automations, requests, and alert supporting pages. */
export async function getSupportingPageSummaries(auth: TenantAuth) {
  return withTenantRepository(auth, 'workspace:read', async ({ db, organizationId }) => {
    const [
      connectors,
      connectorRuns,
      automationRules,
      automationRuns,
      reviewRequests,
      alerts,
      locations,
    ] = await Promise.all([
      db.connectorConnection.findMany({
        where: { organizationId },
        orderBy: [{ state: 'asc' }, { label: 'asc' }],
      }),
      db.connectorSyncRun.findMany({
        where: { organizationId },
        orderBy: { startedAt: 'desc' },
        take: 20,
      }),
      db.automationRule.findMany({
        where: { organizationId },
        orderBy: { position: 'asc' },
      }),
      db.automationRun.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      db.reviewRequest.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      db.alert.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      db.location.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      connectors: {
        items: connectors,
        latestRuns: connectorRuns,
        connectedCount: connectors.filter((item) => item.state === 'CONNECTED').length,
      },
      automations: {
        rules: automationRules,
        recentRuns: automationRuns,
        enabledCount: automationRules.filter((item) => item.enabled).length,
      },
      requests: {
        items: reviewRequests,
        byStatus: ['SENT', 'DELIVERED', 'CLICKED', 'REVIEW_RECEIVED'].map((status) => ({
          status,
          count: reviewRequests.filter((item) => item.status === status).length,
        })),
      },
      alerts: {
        items: alerts,
        openCount: alerts.filter((item) => item.status === 'OPEN').length,
      },
      locations,
    };
  });
}

/** Persists deterministic analysis, alerts, a response draft, and automation decisions atomically. */
export async function evaluateAndPersistFeedback(
  auth: TenantAuth,
  feedbackItemId: string,
) {
  return withTenantRepository(
    auth,
    'feedback:triage',
    async ({ db, organizationId, membershipId }) => {
      const feedback = await db.feedbackItem.findFirst({
        where: { id: feedbackItemId, organizationId },
      });
      if (!feedback || !feedback.body)
        throw new Error('Feedback item is unavailable for evaluation.');
      const settings = await db.organizationSettings.findFirst({
        where: { organizationId },
      });
      const analysis = ReputationAI.analyzeFeedback({
        id: feedback.id,
        body: feedback.body,
        rating: feedback.rating,
        employeeNames: settings?.employeeNames ?? [],
      });
      const nextVersion =
        (await db.feedbackAnalysis.count({ where: { organizationId, feedbackItemId } })) +
        1;
      const storedAnalysis = await db.feedbackAnalysis.create({
        data: {
          organizationId,
          feedbackItemId,
          version: nextVersion,
          provider: 'reputeai-rules',
          modelVersion: analysis.version,
          sentimentScore: analysis.sentimentScore,
          sentimentLevel: analysis.sentimentLevel,
          topics: analysis.topics,
          employeeMentions: analysis.employeePraise.map((item) => item.employeeName),
          urgency: analysis.safetyFlags.length ? 'HIGH' : 'NONE',
          safetyFlags: analysis.safetyFlags,
          matchedRuleIds: analysis.evidence.map((item) => item.ruleId),
          metadata: {
            stableHash: analysis.stableHash,
            evidence: analysis.evidence,
            employeePraise: analysis.employeePraise,
          },
        },
      });
      const drafts = ReputationAI.generateResponseVariants({
        reviewerName: feedback.authorName ?? undefined,
        reviewBody: feedback.body,
        rating: feedback.rating,
        brandName: 'Your team',
        signOff: settings?.defaultSignOff ?? undefined,
        safetyFlags: analysis.safetyFlags,
      });
      const revision =
        (await db.responseDraft.count({ where: { organizationId, feedbackItemId } })) + 1;
      const draft = await db.responseDraft.create({
        data: {
          organizationId,
          feedbackItemId,
          variant: drafts.variants[0].variant,
          text: drafts.variants[0].text,
          revision,
          safetyFlags: analysis.safetyFlags,
          authorMembershipId: membershipId,
          provider: 'reputeai-rules',
        },
      });
      const candidates = evaluateDefaultAlerts({
        feedbackId: feedback.id,
        type: feedback.type,
        rating: feedback.rating,
        sentimentLevel: analysis.sentimentLevel,
        body: feedback.body,
        publishedAt: feedback.publishedAt,
        publishedResponseAt: null,
        now: new Date(),
      });
      const existing = await db.alert.findMany({
        where: {
          organizationId,
          dedupeKey: { in: candidates.map((item) => item.dedupeKey) },
        },
      });
      const merged = mergeAlertCandidates(
        existing.map((item) => ({
          id: item.id,
          feedbackId: item.feedbackItemId ?? feedback.id,
          ruleId: item.alertRuleId ?? 'default',
          ruleVersion: 'default-v1' as const,
          dedupeKey: item.dedupeKey,
          severity: item.severity,
          evidence: item.title,
          history: [],
        })),
        candidates,
        new Date(),
      );
      if (merged.created.length)
        await db.alert.createMany({
          data: merged.created.map((item) => ({
            organizationId,
            feedbackItemId,
            severity: item.severity,
            status: 'OPEN',
            dedupeKey: item.dedupeKey,
            title: item.ruleId,
            evidence: { message: item.evidence, ruleVersion: item.ruleVersion },
          })),
        });
      for (const item of merged.escalated)
        await db.alert.update({
          where: { id: item.id },
          data: { severity: item.severity },
        });
      const rules = await db.automationRule.findMany({
        where: { organizationId, enabled: true },
        orderBy: { position: 'asc' },
      });
      const automation = evaluateAutomations({
        rules: rules.map((rule) => ({
          id: rule.id,
          enabled: rule.enabled,
          order: rule.position,
          trigger: rule.trigger,
          triggerVersion: 'v1',
          keyword:
            typeof rule.conditions === 'object' &&
            rule.conditions &&
            'keyword' in rule.conditions
              ? String(rule.conditions.keyword)
              : undefined,
          unansweredAgeHours:
            typeof rule.conditions === 'object' &&
            rule.conditions &&
            'unansweredAgeHours' in rule.conditions
              ? Number(rule.conditions.unansweredAgeHours)
              : undefined,
          actions: rule.actions.map((type) => ({
            type,
            ...(type === 'ASSIGN_MEMBER'
              ? { value: membershipId }
              : type === 'SET_STATUS'
                ? { value: 'ESCALATED' }
                : {}),
          })),
        })),
        feedback: {
          id: feedback.id,
          status: feedback.status,
          rating: feedback.rating,
          body: feedback.body,
          publishedAt: feedback.publishedAt,
          publishedResponseAt: null,
          now: new Date(),
        },
      });
      if (automation.runs.filter((run) => run.status === 'READY').length)
        await db.automationRun.createMany({
          data: automation.runs
            .filter((run) => run.status === 'READY')
            .map((run) => ({
              organizationId,
              automationRuleId: run.ruleId,
              feedbackItemId,
              triggerVersion: 'v1',
              status: 'SUCCEEDED',
              result: { idempotencyKey: run.idempotencyKey, actions: run.actions },
            })),
        });
      return {
        analysis: storedAnalysis,
        draft,
        alertCount: merged.created.length,
        automation,
      };
    },
  );
}
