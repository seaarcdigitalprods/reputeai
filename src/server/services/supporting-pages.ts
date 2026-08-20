import { withTenantRepository } from '@/server/db';

type TenantAuth = Readonly<{ userId: string; organizationId: string }>;

const DAY_MS = 86_400_000;
const average = (values: number[]) =>
  values.length
    ? Math.round(
        (values.reduce((total, value) => total + value, 0) / values.length) * 100,
      ) / 100
    : null;

export async function getInsightsPage(auth: TenantAuth) {
  return withTenantRepository(auth, 'insights:read', async ({ db, organizationId }) => {
    const [cards, analyses, urgentReviews] = await Promise.all([
      db.insightCard.findMany({
        where: { organizationId, isActive: true },
        orderBy: { createdAt: 'desc' },
      }),
      db.feedbackAnalysis.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 800,
      }),
      db.feedbackItem.count({
        where: {
          organizationId,
          publishedAt: { gte: new Date(Date.now() - 14 * DAY_MS) },
          rating: { lte: 2 },
          status: { notIn: ['RESPONDED', 'RESOLVED'] },
        },
      }),
    ]);
    const topicCounts = new Map<string, number>();
    const praiseCounts = new Map<string, number>();
    for (const analysis of analyses) {
      for (const topic of analysis.topics)
        topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + 1);
      for (const employee of analysis.employeeMentions)
        praiseCounts.set(employee, (praiseCounts.get(employee) ?? 0) + 1);
    }
    const emergingIssues = [...topicCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([topic, count]) => ({ topic, count }));
    const employeePraise = [...praiseCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));
    return { cards, emergingIssues, employeePraise, urgentReviews };
  });
}

export async function getAlertsPage(auth: TenantAuth) {
  return withTenantRepository(auth, 'alerts:read', async ({ db, organizationId }) => {
    const [items, rules] = await Promise.all([
      db.alert.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      db.alertRule.findMany({
        where: { organizationId },
        orderBy: [{ severity: 'asc' }, { name: 'asc' }],
      }),
    ]);
    const feedbackIds = items.flatMap((item) =>
      item.feedbackItemId ? [item.feedbackItemId] : [],
    );
    const feedback = feedbackIds.length
      ? await db.feedbackItem.findMany({
          where: { organizationId, id: { in: feedbackIds } },
          select: { id: true, body: true, rating: true },
        })
      : [];
    const feedbackById = new Map(feedback.map((item) => [item.id, item]));
    return {
      items: items.map((item) => ({
        ...item,
        feedback: item.feedbackItemId
          ? (feedbackById.get(item.feedbackItemId) ?? null)
          : null,
      })),
      rules,
    };
  });
}

export async function getLocationsPage(auth: TenantAuth) {
  return withTenantRepository(auth, 'locations:read', async ({ db, organizationId }) => {
    const [locations, reviews, snapshots] = await Promise.all([
      db.location.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: 'asc' },
      }),
      db.feedbackItem.findMany({
        where: { organizationId, type: 'REVIEW' },
        select: { locationId: true, rating: true, status: true },
      }),
      db.reputationScoreSnapshot.findMany({
        where: { organizationId, locationId: { not: null } },
        select: { locationId: true, total: true, calculatedAt: true },
        orderBy: { calculatedAt: 'desc' },
      }),
    ]);
    return {
      locations,
      comparison: locations.map((location) => {
        const scoped = reviews.filter((item) => item.locationId === location.id);
        const ratings = scoped.flatMap((item) =>
          item.rating === null ? [] : [item.rating],
        );
        return {
          locationId: location.id,
          name: location.name,
          reviewCount: scoped.length,
          averageRating: average(ratings),
          responseRate: scoped.length
            ? Math.round(
                (scoped.filter((item) => ['RESPONDED', 'RESOLVED'].includes(item.status))
                  .length /
                  scoped.length) *
                  100,
              )
            : 0,
          score:
            snapshots.find((snapshot) => snapshot.locationId === location.id)?.total ??
            null,
        };
      }),
    };
  });
}

export async function getLocationPage(auth: TenantAuth, locationId: string) {
  return withTenantRepository(auth, 'locations:read', async ({ db, organizationId }) => {
    const location = await db.location.findFirst({
      where: { id: locationId, organizationId },
    });
    if (!location) return null;
    const [reviews, requests] = await Promise.all([
      db.feedbackItem.findMany({
        where: { organizationId, locationId, type: 'REVIEW' },
        orderBy: { publishedAt: 'desc' },
        take: 12,
      }),
      db.reviewRequest.count({ where: { organizationId, locationId } }),
    ]);
    const ids = new Set(reviews.map((item) => item.id));
    const analyses = ids.size
      ? await db.feedbackAnalysis.findMany({
          where: { organizationId, feedbackItemId: { in: [...ids] } },
          orderBy: { createdAt: 'desc' },
        })
      : [];
    const topics = new Map<string, number>();
    for (const analysis of analyses.filter((item) => ids.has(item.feedbackItemId)))
      for (const topic of analysis.topics)
        topics.set(topic, (topics.get(topic) ?? 0) + 1);
    return {
      location,
      reviews,
      requestCount: requests,
      averageRating: average(
        reviews.flatMap((review) => (review.rating === null ? [] : [review.rating])),
      ),
      themes: [...topics.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => ({ name, count })),
    };
  });
}

export async function getReportsPage(
  auth: TenantAuth,
  options: { locationId?: string; days?: number } = {},
) {
  const days = Math.min(365, Math.max(7, options.days ?? 30));
  const start = new Date(Date.now() - days * DAY_MS);
  return withTenantRepository(auth, 'reports:read', async ({ db, organizationId }) => {
    const [locations, reviews] = await Promise.all([
      db.location.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: 'asc' },
      }),
      db.feedbackItem.findMany({
        where: {
          organizationId,
          type: 'REVIEW',
          publishedAt: { gte: start },
          ...(options.locationId ? { locationId: options.locationId } : {}),
        },
        select: { locationId: true, rating: true, status: true, publishedAt: true },
      }),
    ]);
    const comparison = locations.map((location) => {
      const scoped = reviews.filter((item) => item.locationId === location.id);
      const rated = scoped.flatMap((item) => (item.rating === null ? [] : [item.rating]));
      return {
        locationId: location.id,
        name: location.name,
        reviews: scoped.length,
        averageRating: average(rated),
        answered: scoped.filter((item) => ['RESPONDED', 'RESOLVED'].includes(item.status))
          .length,
      };
    });
    return {
      days,
      start,
      locations,
      comparison,
      totalReviews: reviews.length,
      averageRating: average(
        reviews.flatMap((item) => (item.rating === null ? [] : [item.rating])),
      ),
    };
  });
}

export async function getTeamPage(auth: TenantAuth) {
  return withTenantRepository(
    auth,
    'team:read',
    async ({ db, organizationId, teamDirectory }) => {
      const [members, invitations, locations] = await Promise.all([
        teamDirectory.list().then((directory) =>
          directory.map((member) => ({
            id: member.membershipId,
            organizationId: member.organizationId,
            userId: member.userId,
            role: member.role,
            status: member.status,
            createdAt: member.createdAt,
            user: { name: member.name, email: member.email },
          })),
        ),
        db.invitation.findMany({
          where: { organizationId, status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
        }),
        db.location.findMany({
          where: { organizationId, isActive: true },
          orderBy: { name: 'asc' },
        }),
      ]);
      return {
        members,
        invitations,
        locations,
        ownerCount: members.filter(
          (member) => member.role === 'OWNER' && member.status === 'ACTIVE',
        ).length,
      };
    },
  );
}

export async function getSettingsPage(auth: TenantAuth) {
  return withTenantRepository(auth, 'settings:read', async ({ db, organizationId }) => {
    const [organization, settings, connectors, members, audits] = await Promise.all([
      db.organization.findFirstOrThrow({ where: { id: organizationId } }),
      db.organizationSettings.findUnique({ where: { organizationId } }),
      db.connectorConnection.findMany({
        where: { organizationId },
        orderBy: { label: 'asc' },
      }),
      db.membership.count({ where: { organizationId, status: 'ACTIVE' } }),
      db.auditEvent.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 12,
      }),
    ]);
    return { organization, settings, connectors, memberCount: members, audits };
  });
}

export async function getAutomationsPage(auth: TenantAuth) {
  return withTenantRepository(
    auth,
    'automations:read',
    async ({ db, organizationId }) => {
      const [rules, recentRuns] = await Promise.all([
        db.automationRule.findMany({
          where: { organizationId },
          orderBy: { position: 'asc' },
        }),
        db.automationRun.findMany({
          where: { organizationId },
          orderBy: { createdAt: 'desc' },
          take: 12,
        }),
      ]);
      return {
        rules,
        recentRuns,
        enabledCount: rules.filter((rule) => rule.enabled).length,
      };
    },
  );
}

export async function getRequestsPage(auth: TenantAuth) {
  return withTenantRepository(auth, 'requests:read', async ({ db, organizationId }) => {
    const [items, locations] = await Promise.all([
      db.reviewRequest.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      db.location.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return { items, locations };
  });
}

export async function getIntegrationsPage(auth: TenantAuth) {
  return withTenantRepository(auth, 'connectors:read', async ({ db, organizationId }) => {
    const items = await db.connectorConnection.findMany({
      where: { organizationId },
      orderBy: { label: 'asc' },
    });
    const latestRuns = items.length
      ? await db.connectorSyncRun.findMany({
          where: {
            organizationId,
            connectorConnectionId: { in: items.map((item) => item.id) },
          },
          orderBy: { startedAt: 'desc' },
          take: 20,
        })
      : [];
    return {
      items,
      latestRuns,
      connectedCount: items.filter((item) => item.state === 'CONNECTED').length,
    };
  });
}
