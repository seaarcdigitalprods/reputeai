import { ReputationAI } from '@/server/domain/reputation-ai';
import {
  facebookDemoConnector,
  googleDemoConnector,
  yelpDemoConnector,
} from '@/server/providers/connectors/demo';
import type { ConnectorAdapter } from '@/server/providers/connectors/types';
import { withTenantRepository } from '@/server/db';

export type DemoSource = 'GOOGLE' | 'FACEBOOK' | 'YELP';
type TenantAuth = Readonly<{ userId: string; organizationId: string }>;

const adapters: Record<DemoSource, ConnectorAdapter> = {
  GOOGLE: googleDemoConnector,
  FACEBOOK: facebookDemoConnector,
  YELP: yelpDemoConnector,
};

const labels: Record<DemoSource, string> = {
  GOOGLE: 'Demo Google Business Profile',
  FACEBOOK: 'Demo Facebook',
  YELP: 'Demo Yelp',
};

/**
 * Authenticates a selected demo source without fetching feedback. Step three
 * persists only this mapping; provider synchronization happens at launch.
 */
export async function configureOnboardingDemoSource(
  auth: TenantAuth,
  source: DemoSource,
) {
  const connection = await withTenantRepository(
    auth,
    'connectors:write',
    async ({ db, organizationId }) =>
      db.connectorConnection.upsert({
        where: {
          organizationId_source_label: { organizationId, source, label: labels[source] },
        },
        create: {
          organizationId,
          source,
          label: labels[source],
          state: 'AUTHENTICATING',
          capabilities: { demo: true, mapping: 'feedback inbox' },
        },
        update: {
          state: 'AUTHENTICATING',
          capabilities: { demo: true, mapping: 'feedback inbox' },
        },
      }),
  );

  try {
    await adapters[source].authenticate({
      organizationId: auth.organizationId,
      connectionId: connection.id,
    });
    await withTenantRepository(auth, 'connectors:write', async ({ db }) => {
      await db.connectorConnection.update({
        where: { id: connection.id },
        data: { state: 'CONNECTED' },
      });
    });
  } catch (error) {
    await withTenantRepository(auth, 'connectors:write', async ({ db }) => {
      await db.connectorConnection.update({
        where: { id: connection.id },
        data: { state: 'ERROR' },
      });
    });
    throw error;
  }
}

/**
 * Calls provider code before reopening the RLS transaction for persistence. The
 * resulting counts describe only rows inserted/skipped in this synchronization.
 */
export async function syncOnboardingDemoSource(auth: TenantAuth, source: DemoSource) {
  const setup = await withTenantRepository(
    auth,
    'connectors:write',
    async ({ db, organizationId }) => {
      const connection = await db.connectorConnection.upsert({
        where: {
          organizationId_source_label: { organizationId, source, label: labels[source] },
        },
        create: {
          organizationId,
          source,
          label: labels[source],
          state: 'SYNCING',
          capabilities: { demo: true, mapping: 'feedback inbox' },
        },
        update: {
          state: 'SYNCING',
          capabilities: { demo: true, mapping: 'feedback inbox' },
        },
      });
      const syncRun = await db.connectorSyncRun.create({
        data: { organizationId, connectorConnectionId: connection.id, status: 'STARTED' },
      });
      return { connectionId: connection.id, syncRunId: syncRun.id };
    },
  );

  try {
    const authenticated = await adapters[source].authenticate({
      organizationId: auth.organizationId,
      connectionId: setup.connectionId,
    });
    const synced = await adapters[source].sync(authenticated.connection);

    return await withTenantRepository(
      auth,
      'connectors:write',
      async ({ db, organizationId }) => {
        const location = await db.location.findFirst({
          where: { organizationId, isActive: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        });
        if (!location)
          throw new Error('An active location is required before importing feedback.');
        const settings = await db.organizationSettings.findUnique({
          where: { organizationId },
        });
        let importedCount = 0;
        let skippedCount = 0;
        for (const item of synced.uniqueItems) {
          const existing = await db.feedbackItem.findFirst({
            where: { organizationId, source: item.source, externalId: item.externalId },
            select: { id: true },
          });
          if (existing) {
            skippedCount += 1;
            continue;
          }
          const feedback = await db.feedbackItem.create({
            data: {
              organizationId,
              locationId: location.id,
              type: item.type,
              source: item.source,
              externalId: item.externalId,
              authorName: item.authorName,
              body: item.body,
              rating: item.rating,
              permalink: item.permalink,
              parentExternalId: item.parentExternalId,
              publishedAt: item.publishedAt,
            },
          });
          const analysis = ReputationAI.analyzeFeedback({
            id: feedback.id,
            body: feedback.body ?? '',
            rating: feedback.rating,
            employeeNames: settings?.employeeNames ?? [],
          });
          await db.feedbackAnalysis.create({
            data: {
              organizationId,
              feedbackItemId: feedback.id,
              version: 1,
              provider: 'reputeai-rules',
              modelVersion: analysis.version,
              sentimentScore: analysis.sentimentScore,
              sentimentLevel: analysis.sentimentLevel,
              topics: analysis.topics,
              employeeMentions: analysis.employeePraise.map(
                (entry) => entry.employeeName,
              ),
              urgency: analysis.safetyFlags.length ? 'HIGH' : 'NONE',
              safetyFlags: analysis.safetyFlags,
              matchedRuleIds: analysis.evidence.map((entry) => entry.ruleId),
              metadata: { stableHash: analysis.stableHash, evidence: analysis.evidence },
            },
          });
          importedCount += 1;
        }
        await db.connectorConnection.update({
          where: { id: setup.connectionId },
          data: { state: 'CONNECTED', lastSyncedAt: new Date() },
        });
        await db.connectorSyncRun.update({
          where: { id: setup.syncRunId },
          data: {
            status: 'SUCCEEDED',
            cursor: synced.cursor,
            importedCount,
            skippedCount,
            completedAt: new Date(),
          },
        });
        return {
          importedCount,
          skippedCount,
          fetchedReviews: synced.fetchedReviews,
          fetchedComments: synced.fetchedComments,
        };
      },
    );
  } catch (error) {
    await withTenantRepository(auth, 'connectors:write', async ({ db }) => {
      await db.connectorConnection.update({
        where: { id: setup.connectionId },
        data: { state: 'ERROR' },
      });
      await db.connectorSyncRun.update({
        where: { id: setup.syncRunId },
        data: {
          status: 'FAILED',
          error: 'Demo synchronization failed.',
          completedAt: new Date(),
        },
      });
    });
    throw error;
  }
}
