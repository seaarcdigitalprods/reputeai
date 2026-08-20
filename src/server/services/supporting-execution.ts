import { z } from 'zod';

import { ReputationAI } from '@/server/domain/reputation-ai';
import {
  automationIdempotencyKey,
  evaluateAutomations,
} from '@/server/domain/automations';
import {
  facebookDemoConnector,
  googleDemoConnector,
  yelpDemoConnector,
} from '@/server/providers/connectors/demo';
import type { FeedbackItem } from '@/server/providers/connectors/types';
import { withTenantRepository } from '@/server/db';
import {
  assignFeedbackInTenantTransaction,
  setFeedbackStatusInTenantTransaction,
  transitionFeedbackToDraftingForAutomation,
} from '@/server/services/feedback-workflow';

type TenantAuth = Readonly<{ userId: string; organizationId: string }>;
type ConnectorSource = 'GOOGLE' | 'FACEBOOK' | 'YELP';

const connectorIdSchema = z.string().uuid();
const automationIdSchema = z.string().uuid();
const MANUAL_TRIGGER_VERSION = 'manual-v1';

const adapters = {
  GOOGLE: googleDemoConnector,
  FACEBOOK: facebookDemoConnector,
  YELP: yelpDemoConnector,
} as const;

const safeError = (error: unknown) =>
  error instanceof Error && error.message
    ? error.message.slice(0, 300)
    : 'The demo connector failed.';

/** Removes duplicate provider items before comparing them with the tenant-owned inbox. */
export function deduplicateConnectorFeedback(
  items: readonly FeedbackItem[],
): FeedbackItem[] {
  return [
    ...new Map(
      items.map((item) => [`${item.source}\0${item.externalId}`, item]),
    ).values(),
  ];
}

/** Failed manual runs remain eligible for a retry; only completed runs are idempotent. */
export function completedManualIdempotencyKeys(
  ruleId: string,
  runs: readonly { feedbackItemId: string; status: string }[],
): Set<string> {
  return new Set(
    runs
      .filter((item) => item.status === 'SUCCEEDED')
      .map((item) =>
        automationIdempotencyKey(ruleId, item.feedbackItemId, MANUAL_TRIGGER_VERSION),
      ),
  );
}

export async function syncDemoConnector(rawAuth: TenantAuth, rawConnectorId: string) {
  const connectorId = connectorIdSchema.parse(rawConnectorId);
  const staged = await withTenantRepository(
    rawAuth,
    'connectors:write',
    async ({ db, organizationId }) => {
      const connector = await db.connectorConnection.findFirst({
        where: {
          id: connectorId,
          organizationId,
          source: { in: ['GOOGLE', 'FACEBOOK', 'YELP'] },
        },
      });
      if (!connector || connector.state !== 'CONNECTED')
        throw new Error('Connect this demo integration before syncing.');
      const run = await db.connectorSyncRun.create({
        data: { organizationId, connectorConnectionId: connector.id, status: 'STARTED' },
      });
      await db.connectorConnection.update({
        where: { id: connector.id },
        data: { state: 'SYNCING' },
      });
      return { connector, runId: run.id };
    },
  );

  const adapter = adapters[staged.connector.source as ConnectorSource];
  try {
    const authenticated = await adapter.authenticate({
      organizationId: rawAuth.organizationId,
      connectionId: staged.connector.id,
    });
    // `sync` refreshes the demo connection and calls both fetchReviews and fetchComments.
    const synced = await adapter.sync({
      ...authenticated.connection,
      state: 'CONNECTED',
    });
    const providerItems = deduplicateConnectorFeedback(synced.uniqueItems);

    return await withTenantRepository(
      rawAuth,
      'connectors:write',
      async ({ db, organizationId, userId }) => {
        const connector = await db.connectorConnection.findFirst({
          where: { id: connectorId, organizationId },
        });
        if (!connector) throw new Error('Connector is unavailable.');
        const existing = providerItems.length
          ? await db.feedbackItem.findMany({
              where: {
                organizationId,
                source: staged.connector.source,
                externalId: { in: providerItems.map((item) => item.externalId) },
              },
              select: { externalId: true },
            })
          : [];
        const knownExternalIds = new Set(existing.map((item) => item.externalId));
        const newItems = providerItems.filter(
          (item) => !knownExternalIds.has(item.externalId),
        );
        if (newItems.length) {
          await db.feedbackItem.createMany({
            data: newItems.map((item) => ({
              organizationId,
              locationId: connector.locationId,
              type: item.type,
              source: item.source,
              externalId: item.externalId,
              authorName: item.authorName,
              body: item.body,
              rating: item.rating,
              permalink: item.permalink,
              parentExternalId: item.parentExternalId,
              threadExternalId: item.parentExternalId,
              publishedAt: item.publishedAt,
              status: 'NEW',
              urgency: 'NONE',
            })),
          });
        }
        const importedCount = newItems.length;
        const skippedCount = providerItems.length - importedCount;
        await db.connectorSyncRun.update({
          where: { id: staged.runId },
          data: {
            status: 'SUCCEEDED',
            cursor: synced.cursor,
            importedCount,
            skippedCount,
            completedAt: new Date(),
          },
        });
        await db.connectorConnection.update({
          where: { id: connector.id },
          data: { state: 'CONNECTED', lastSyncedAt: new Date() },
        });
        await db.auditEvent.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'connector.demo_synced',
            targetType: 'connector_connection',
            targetId: connector.id,
            metadata: {
              fetchedReviews: synced.fetchedReviews,
              fetchedComments: synced.fetchedComments,
              uniqueItems: providerItems.length,
              importedCount,
              skippedCount,
            },
          },
        });
        return {
          ok: true,
          importedCount,
          skippedCount,
          fetchedReviews: synced.fetchedReviews,
          fetchedComments: synced.fetchedComments,
        };
      },
    );
  } catch (error) {
    const message = safeError(error);
    await withTenantRepository(
      rawAuth,
      'connectors:write',
      async ({ db, organizationId }) => {
        await db.connectorSyncRun.updateMany({
          where: { id: staged.runId, organizationId },
          data: { status: 'FAILED', error: message, completedAt: new Date() },
        });
        await db.connectorConnection.updateMany({
          where: { id: connectorId, organizationId },
          data: { state: 'ERROR' },
        });
      },
    );
    throw new Error(`Demo sync failed: ${message}`);
  }
}

export async function runManualAutomation(rawAuth: TenantAuth, rawRuleId: string) {
  const ruleId = automationIdSchema.parse(rawRuleId);
  try {
    return await withTenantRepository(
      rawAuth,
      'automations:write',
      async ({ db, organizationId, membershipId, userId }) => {
        const [rule, feedback] = await Promise.all([
          db.automationRule.findFirst({ where: { id: ruleId, organizationId } }),
          db.feedbackItem.findMany({
            where: { organizationId, body: { not: null }, status: { not: 'RESOLVED' } },
            orderBy: { publishedAt: 'desc' },
            take: 100,
            select: {
              id: true,
              rating: true,
              body: true,
              publishedAt: true,
              status: true,
              version: true,
              assigneeMembershipId: true,
            },
          }),
        ]);
        if (!rule) throw new Error('Automation is unavailable.');
        const publishedResponses = feedback.length
          ? await db.publishedResponse.findMany({
              where: {
                organizationId,
                feedbackItemId: { in: feedback.map((item) => item.id) },
                status: 'PUBLISHED',
              },
              select: { feedbackItemId: true, publishedAt: true },
            })
          : [];
        const publishedResponseAt = new Map<string, Date>();
        for (const response of publishedResponses) {
          if (response.publishedAt)
            publishedResponseAt.set(response.feedbackItemId, response.publishedAt);
        }
        const now = new Date();
        const candidates = feedback.map((item) => ({
          ...item,
          body: item.body ?? '',
          publishedResponseAt: publishedResponseAt.get(item.id) ?? null,
          now,
        }));
        const existingRuns = candidates.length
          ? await db.automationRun.findMany({
              where: {
                organizationId,
                automationRuleId: rule.id,
                feedbackItemId: { in: candidates.map((item) => item.id) },
                triggerVersion: MANUAL_TRIGGER_VERSION,
              },
              select: { feedbackItemId: true, status: true },
            })
          : [];
        const completed = completedManualIdempotencyKeys(rule.id, existingRuns);
        const normalizedRule = {
          id: rule.id,
          enabled: rule.enabled,
          order: rule.position,
          trigger: rule.trigger,
          triggerVersion: MANUAL_TRIGGER_VERSION,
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
            ...(type === 'ASSIGN_MEMBER' ? { value: membershipId } : {}),
            ...(type === 'SET_STATUS' ? { value: 'ESCALATED' } : {}),
          })),
        };
        const evaluated = candidates.flatMap(
          (candidate) =>
            evaluateAutomations({
              rules: [normalizedRule],
              feedback: candidate,
              completedIdempotencyKeys: [...completed],
            }).runs,
        );
        const ready = evaluated.find((run) => run.status === 'READY');
        const prior = evaluated.find((run) => run.status === 'SKIPPED_IDEMPOTENT');
        if (!ready) {
          return {
            ok: true,
            status: prior ? 'SKIPPED_IDEMPOTENT' : 'NO_MATCH',
            message: prior
              ? 'This rule already ran for its matching demo feedback.'
              : 'No recent feedback matches this rule.',
            published: false,
            actionResults: [] as string[],
          };
        }
        const selected = candidates.find((item) => item.id === ready.feedbackId)!;
        const previousRun = existingRuns.find(
          (item) => item.feedbackItemId === selected.id,
        );
        let run;
        if (previousRun?.status === 'FAILED') {
          run = await db.automationRun.update({
            where: {
              organizationId_automationRuleId_feedbackItemId_triggerVersion: {
                organizationId,
                automationRuleId: rule.id,
                feedbackItemId: selected.id,
                triggerVersion: MANUAL_TRIGGER_VERSION,
              },
            },
            data: {
              status: 'FAILED',
              error: null,
              result: {
                state: 'retrying',
                idempotencyKey: ready.idempotencyKey,
                published: false,
              },
            },
          });
        } else {
          try {
            run = await db.automationRun.create({
              data: {
                organizationId,
                automationRuleId: rule.id,
                feedbackItemId: selected.id,
                triggerVersion: MANUAL_TRIGGER_VERSION,
                status: 'FAILED',
                result: {
                  state: 'running',
                  idempotencyKey: ready.idempotencyKey,
                  published: false,
                },
              },
            });
          } catch {
            return {
              ok: true,
              status: 'SKIPPED_IDEMPOTENT',
              message: 'This rule already ran for its matching demo feedback.',
              published: false,
              actionResults: [] as string[],
            };
          }
        }
        const actionResults: string[] = [];
        await db.$executeRawUnsafe('SAVEPOINT manual_automation_actions');
        try {
          for (const action of ready.actions) {
            if (action.type === 'CREATE_ALERT') {
              await db.alert.create({
                data: {
                  organizationId,
                  feedbackItemId: selected.id,
                  severity: 'REVIEW_NEEDED',
                  status: 'OPEN',
                  dedupeKey: `automation:${ready.idempotencyKey}`,
                  title: `Automation: ${rule.name}`,
                  evidence: { automationRuleId: rule.id, manual: true },
                },
              });
              actionResults.push('Created an alert');
            }
            if (action.type === 'ASSIGN_MEMBER') {
              const assigned = await assignFeedbackInTenantTransaction(
                db,
                { organizationId, membershipId, userId },
                {
                  feedbackId: selected.id,
                  expectedVersion: selected.version,
                  assigneeMembershipId: membershipId,
                },
              );
              selected.version = assigned.version;
              selected.status = assigned.status;
              actionResults.push('Assigned feedback to the runner');
            }
            if (action.type === 'SET_STATUS') {
              if (['RESPONDED', 'ESCALATED'].includes(selected.status)) {
                actionResults.push('Preserved the existing feedback status');
                continue;
              }
              const updated = await setFeedbackStatusInTenantTransaction(
                db,
                { organizationId, membershipId, userId },
                {
                  feedbackId: selected.id,
                  expectedVersion: selected.version,
                  status: 'ESCALATED',
                },
              );
              selected.version = updated.version;
              selected.status = 'ESCALATED';
              actionResults.push('Set feedback status to escalated');
            }
            if (action.type === 'CREATE_DRAFT') {
              const drafting = await transitionFeedbackToDraftingForAutomation(
                db,
                { organizationId, membershipId, userId },
                { feedbackId: selected.id, expectedVersion: selected.version },
              );
              selected.version = drafting.version;
              selected.status = drafting.status;
              const [settings, organization, latest] = await Promise.all([
                db.organizationSettings.findUnique({ where: { organizationId } }),
                db.organization.findFirst({ where: { id: organizationId } }),
                db.responseDraft.findFirst({
                  where: { organizationId, feedbackItemId: selected.id },
                  orderBy: { revision: 'desc' },
                  select: { revision: true },
                }),
              ]);
              const draft = ReputationAI.generateResponseVariants({
                reviewerName: undefined,
                reviewBody: selected.body,
                rating: selected.rating,
                brandName: organization?.name ?? 'Your team',
                signOff: settings?.defaultSignOff ?? undefined,
                safetyFlags: [],
              }).variants[0];
              await db.responseDraft.create({
                data: {
                  organizationId,
                  feedbackItemId: selected.id,
                  variant: draft.variant,
                  text: draft.text,
                  revision: (latest?.revision ?? 0) + 1,
                  safetyFlags: draft.safetyFlags,
                  authorMembershipId: membershipId,
                  provider: 'reputeai-rules',
                },
              });
              actionResults.push('Created a response draft');
            }
          }
          await db.automationRun.update({
            where: { id: run.id },
            data: {
              status: 'SUCCEEDED',
              result: {
                idempotencyKey: ready.idempotencyKey,
                mode: 'manual',
                published: false,
                actionResults,
              },
            },
          });
          await db.auditEvent.create({
            data: {
              organizationId,
              actorUserId: userId,
              action: 'automation.manual_run',
              targetType: 'automation_rule',
              targetId: rule.id,
              metadata: {
                feedbackItemId: selected.id,
                idempotencyKey: ready.idempotencyKey,
                actionResults,
                published: false,
              },
            },
          });
          await db.$executeRawUnsafe('RELEASE SAVEPOINT manual_automation_actions');
          return {
            ok: true,
            status: 'SUCCEEDED',
            message: actionResults.join('. '),
            published: false,
            actionResults,
          };
        } catch (error) {
          const message = safeError(error);
          await db.$executeRawUnsafe('ROLLBACK TO SAVEPOINT manual_automation_actions');
          await db.automationRun.update({
            where: { id: run.id },
            data: {
              status: 'FAILED',
              error: message,
              result: { mode: 'manual', published: false, actionResults },
            },
          });
          return {
            ok: false,
            status: 'FAILED',
            message,
            published: false,
            actionResults,
          };
        }
      },
    );
  } catch (error) {
    throw new Error(safeError(error));
  }
}
