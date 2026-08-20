import { z } from 'zod';

import { withTenantRepository } from '@/server/db';
import {
  ReputationAI,
  ResponseTransformSchema,
  ResponseVariantSchema,
} from '@/server/domain/reputation-ai';
import {
  facebookDemoConnector,
  googleDemoConnector,
  yelpDemoConnector,
} from '@/server/providers/connectors/demo';
import {
  PublishResultSchema,
  type ConnectorAdapter,
  type FeedbackItem,
} from '@/server/providers/connectors/types';

const feedbackStatuses = [
  'NEW',
  'ASSIGNED',
  'DRAFTING',
  'AWAITING_APPROVAL',
  'RESPONDED',
  'ESCALATED',
  'RESOLVED',
] as const;
const statusSchema = z.enum(feedbackStatuses);
const FeedbackIdSchema = z.string().uuid();
const VersionedFeedbackSchema = z.object({
  feedbackId: FeedbackIdSchema,
  expectedVersion: z.number().int().nonnegative(),
});
const authSchema = z.object({
  userId: z.string().uuid(),
  organizationId: z.string().uuid(),
});
const responseTextSchema = z.string().trim().min(1).max(1_500);

type Db = Parameters<Parameters<typeof withTenantRepository>[2]>[0]['db'];
type Status = z.infer<typeof statusSchema>;
export type WorkflowAuth = z.infer<typeof authSchema>;
export type FeedbackWorkflowContext = Readonly<{
  organizationId: string;
  membershipId: string;
  userId: string;
}>;

/** Authoritative application transition graph. The database trigger mirrors these edges. */
export const feedbackStatusTransitions: Readonly<Record<Status, readonly Status[]>> = {
  NEW: ['ASSIGNED', 'DRAFTING', 'ESCALATED', 'RESOLVED'],
  ASSIGNED: ['DRAFTING', 'ESCALATED', 'RESOLVED'],
  DRAFTING: ['AWAITING_APPROVAL', 'RESPONDED', 'ESCALATED'],
  AWAITING_APPROVAL: ['DRAFTING', 'RESPONDED', 'ESCALATED'],
  RESPONDED: ['RESOLVED', 'ESCALATED'],
  ESCALATED: ['ASSIGNED', 'DRAFTING', 'RESOLVED'],
  RESOLVED: [],
};

function concurrencyError(): never {
  throw new Error('This feedback changed in another session. Refresh and try again.');
}

function assertStatusTransition(
  from: Status,
  to: Status,
  options: { fromPublish?: boolean; hasPublishedResponse?: boolean } = {},
): void {
  if (from === to) return;
  if (!feedbackStatusTransitions[from].includes(to))
    throw new Error(`Cannot move feedback from ${from} to ${to}.`);
  if (to === 'RESPONDED' && (!options.fromPublish || !options.hasPublishedResponse))
    throw new Error(
      'Only a successfully published response can mark feedback as Responded.',
    );
}

async function feedbackForUpdate(
  db: Db,
  organizationId: string,
  feedbackId: string,
  expectedVersion: number,
) {
  const feedback = await db.feedbackItem.findFirst({
    where: { id: feedbackId, organizationId },
  });
  if (!feedback || feedback.version !== expectedVersion) concurrencyError();
  return feedback;
}

async function updateFeedback(
  db: Db,
  feedback: Awaited<ReturnType<typeof feedbackForUpdate>>,
  data: { status?: Status; assigneeMembershipId?: string | null },
  options?: { fromPublish?: boolean; hasPublishedResponse?: boolean },
) {
  if (data.status) assertStatusTransition(feedback.status, data.status, options);
  const updated = await db.feedbackItem.updateMany({
    where: {
      id: feedback.id,
      organizationId: feedback.organizationId,
      version: feedback.version,
    },
    data: { ...data, version: { increment: 1 } },
  });
  if (updated.count !== 1) concurrencyError();
  return feedback.version + 1;
}

async function audit(
  db: Db,
  organizationId: string,
  actorUserId: string,
  feedbackId: string,
  action: string,
  metadata: Record<string, unknown> = {},
) {
  await db.auditEvent.create({
    data: {
      organizationId,
      actorUserId,
      action,
      targetType: 'feedback_item',
      targetId: feedbackId,
      metadata: JSON.parse(JSON.stringify(metadata)),
    },
  });
}

async function nextRevision(db: Db, organizationId: string, feedbackItemId: string) {
  const latest = await db.responseDraft.findFirst({
    where: { organizationId, feedbackItemId },
    orderBy: { revision: 'desc' },
    select: { revision: true },
  });
  return (latest?.revision ?? 0) + 1;
}

/** Reused by automation execution inside its existing tenant transaction. */
export async function assignFeedbackInTenantTransaction(
  db: Db,
  context: FeedbackWorkflowContext,
  input: {
    feedbackId: string;
    expectedVersion: number;
    assigneeMembershipId: string | null;
  },
) {
  const feedback = await feedbackForUpdate(
    db,
    context.organizationId,
    input.feedbackId,
    input.expectedVersion,
  );
  if (input.assigneeMembershipId) {
    const assignee = await db.membership.findFirst({
      where: {
        id: input.assigneeMembershipId,
        organizationId: context.organizationId,
        status: 'ACTIVE',
      },
    });
    if (!assignee) throw new Error('Choose an active teammate in this organization.');
  }
  const version = await updateFeedback(db, feedback, {
    assigneeMembershipId: input.assigneeMembershipId,
    ...(feedback.status === 'NEW' && input.assigneeMembershipId
      ? { status: 'ASSIGNED' }
      : {}),
  });
  await db.feedbackAssignmentEvent.create({
    data: {
      organizationId: context.organizationId,
      feedbackItemId: input.feedbackId,
      assignedMembershipId: input.assigneeMembershipId,
      actorMembershipId: context.membershipId,
    },
  });
  await audit(
    db,
    context.organizationId,
    context.userId,
    input.feedbackId,
    'feedback.assigned',
    {
      assigneeMembershipId: input.assigneeMembershipId,
    },
  );
  return {
    version,
    status:
      feedback.status === 'NEW' && input.assigneeMembershipId
        ? 'ASSIGNED'
        : feedback.status,
  };
}

/** Reused by automation execution inside its existing tenant transaction. */
export async function setFeedbackStatusInTenantTransaction(
  db: Db,
  context: FeedbackWorkflowContext,
  input: { feedbackId: string; expectedVersion: number; status: Status },
) {
  if (input.status === 'RESPONDED')
    throw new Error('Only publishing a response can mark feedback as Responded.');
  const feedback = await feedbackForUpdate(
    db,
    context.organizationId,
    input.feedbackId,
    input.expectedVersion,
  );
  const version = await updateFeedback(db, feedback, { status: input.status });
  await audit(
    db,
    context.organizationId,
    context.userId,
    input.feedbackId,
    'feedback.status_changed',
    { status: input.status },
  );
  return { version };
}

/**
 * Automation drafts may triage new work, but must never rewind a later human
 * workflow state. This uses the same optimistic transition guard as inbox
 * draft generation while letting the automation persist its own draft content.
 */
export async function transitionFeedbackToDraftingForAutomation(
  db: Db,
  context: FeedbackWorkflowContext,
  input: { feedbackId: string; expectedVersion: number },
) {
  const feedback = await feedbackForUpdate(
    db,
    context.organizationId,
    input.feedbackId,
    input.expectedVersion,
  );
  if (!['NEW', 'ASSIGNED'].includes(feedback.status))
    return { version: feedback.version, status: feedback.status };

  const version = await updateFeedback(db, feedback, { status: 'DRAFTING' });
  await audit(
    db,
    context.organizationId,
    context.userId,
    input.feedbackId,
    'feedback.status_changed',
    { status: 'DRAFTING', source: 'automation' },
  );
  return { version, status: 'DRAFTING' as const };
}

function canPublishWithoutApproval(
  role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'RESPONDER' | 'VIEWER',
) {
  return (
    role === 'OWNER' || role === 'ADMIN' || role === 'MANAGER' || role === 'RESPONDER'
  );
}

export async function assignFeedback(
  rawAuth: WorkflowAuth,
  rawInput: z.input<typeof VersionedFeedbackSchema> & {
    assigneeMembershipId: string | null;
  },
) {
  const auth = authSchema.parse(rawAuth);
  const input = VersionedFeedbackSchema.extend({
    assigneeMembershipId: z.string().uuid().nullable(),
  }).parse(rawInput);
  return withTenantRepository(
    auth,
    'feedback:assign',
    async ({ db, organizationId, membershipId, userId }) => {
      return assignFeedbackInTenantTransaction(
        db,
        { organizationId, membershipId, userId },
        input,
      );
    },
  );
}

export async function setFeedbackStatus(
  rawAuth: WorkflowAuth,
  rawInput: z.input<typeof VersionedFeedbackSchema> & { status: Status },
) {
  const auth = authSchema.parse(rawAuth);
  const input = VersionedFeedbackSchema.extend({ status: statusSchema }).parse(rawInput);
  if (input.status === 'RESPONDED')
    throw new Error('Only publishing a response can mark feedback as Responded.');
  return withTenantRepository(
    auth,
    'feedback:triage',
    async ({ db, organizationId, membershipId, userId }) => {
      return setFeedbackStatusInTenantTransaction(
        db,
        { organizationId, membershipId, userId },
        input,
      );
    },
  );
}

export async function bulkSetFeedbackStatus(
  rawAuth: WorkflowAuth,
  rawInput: { items: Array<z.input<typeof VersionedFeedbackSchema>>; status: Status },
) {
  const auth = authSchema.parse(rawAuth);
  const input = z
    .object({
      items: z.array(VersionedFeedbackSchema).min(1).max(100),
      status: statusSchema,
    })
    .parse(rawInput);
  if (input.status === 'RESPONDED')
    throw new Error('Only publishing a response can mark feedback as Responded.');
  if (new Set(input.items.map((item) => item.feedbackId)).size !== input.items.length)
    throw new Error('Bulk feedback items must be unique.');
  return withTenantRepository(
    auth,
    'feedback:triage',
    async ({ db, organizationId, userId }) => {
      const feedback = await db.feedbackItem.findMany({
        where: { organizationId, id: { in: input.items.map((item) => item.feedbackId) } },
      });
      if (feedback.length !== input.items.length)
        throw new Error('One or more feedback items were not found.');
      const byId = new Map(feedback.map((item) => [item.id, item]));
      for (const item of input.items) {
        const current = byId.get(item.feedbackId)!;
        if (current.version !== item.expectedVersion) concurrencyError();
        assertStatusTransition(current.status, input.status);
      }
      for (const item of input.items) {
        const current = byId.get(item.feedbackId)!;
        await updateFeedback(db, current, { status: input.status });
        await audit(
          db,
          organizationId,
          userId,
          item.feedbackId,
          'feedback.bulk_status_changed',
          { status: input.status },
        );
      }
      return { updatedCount: input.items.length };
    },
  );
}

export async function addInternalNote(
  rawAuth: WorkflowAuth,
  rawInput: { feedbackId: string; body: string },
) {
  const auth = authSchema.parse(rawAuth);
  const input = z
    .object({ feedbackId: FeedbackIdSchema, body: z.string().trim().min(1).max(3_000) })
    .parse(rawInput);
  return withTenantRepository(
    auth,
    'notes:write',
    async ({ db, organizationId, membershipId, userId }) => {
      const feedback = await db.feedbackItem.findFirst({
        where: { id: input.feedbackId, organizationId },
      });
      if (!feedback) throw new Error('Feedback item was not found.');
      const note = await db.internalNote.create({
        data: {
          organizationId,
          feedbackItemId: input.feedbackId,
          authorMembershipId: membershipId,
          body: input.body,
        },
      });
      await audit(db, organizationId, userId, input.feedbackId, 'feedback.note_added');
      return note;
    },
  );
}

export async function generateResponseDraft(
  rawAuth: WorkflowAuth,
  rawInput: z.input<typeof VersionedFeedbackSchema> & {
    variant: z.infer<typeof ResponseVariantSchema>;
  },
) {
  const auth = authSchema.parse(rawAuth);
  const input = VersionedFeedbackSchema.extend({ variant: ResponseVariantSchema }).parse(
    rawInput,
  );
  return withTenantRepository(
    auth,
    'responses:draft',
    async ({ db, organizationId, membershipId, userId }) => {
      const feedback = await feedbackForUpdate(
        db,
        organizationId,
        input.feedbackId,
        input.expectedVersion,
      );
      if (!feedback.body) throw new Error('Feedback item is unavailable for generation.');
      const [settings, organization, latestAnalysis] = await Promise.all([
        db.organizationSettings.findFirst({ where: { organizationId } }),
        db.organization.findFirst({ where: { id: organizationId } }),
        db.feedbackAnalysis.findFirst({
          where: { organizationId, feedbackItemId: input.feedbackId },
          orderBy: { version: 'desc' },
        }),
      ]);
      const selected = ReputationAI.generateResponseVariants({
        reviewerName: feedback.authorName ?? undefined,
        reviewBody: feedback.body,
        rating: feedback.rating,
        brandName: organization?.name ?? 'Your team',
        signOff: settings?.defaultSignOff ?? undefined,
        safetyFlags: latestAnalysis?.safetyFlags ?? [],
      }).variants.find((item) => item.variant === input.variant)!;
      const draft = await db.responseDraft.create({
        data: {
          organizationId,
          feedbackItemId: input.feedbackId,
          variant: selected.variant,
          text: selected.text,
          revision: await nextRevision(db, organizationId, input.feedbackId),
          safetyFlags: selected.safetyFlags,
          authorMembershipId: membershipId,
          provider: 'reputeai-rules',
        },
      });
      const version =
        feedback.status === 'DRAFTING'
          ? feedback.version
          : await updateFeedback(db, feedback, { status: 'DRAFTING' });
      await audit(db, organizationId, userId, input.feedbackId, 'response.generated', {
        variant: selected.variant,
        revision: draft.revision,
      });
      return { draft, version };
    },
  );
}

export async function saveResponseDraft(
  rawAuth: WorkflowAuth,
  rawInput: {
    feedbackId: string;
    text: string;
    variant: z.infer<typeof ResponseVariantSchema>;
    transform?: z.infer<typeof ResponseTransformSchema>;
  },
) {
  const auth = authSchema.parse(rawAuth);
  const input = z
    .object({
      feedbackId: FeedbackIdSchema,
      text: responseTextSchema,
      variant: ResponseVariantSchema,
      transform: ResponseTransformSchema.optional(),
    })
    .parse(rawInput);
  return withTenantRepository(
    auth,
    'responses:draft',
    async ({ db, organizationId, membershipId, userId }) => {
      const feedback = await db.feedbackItem.findFirst({
        where: { id: input.feedbackId, organizationId },
      });
      if (!feedback) throw new Error('Feedback item was not found.');
      const previous = await db.responseDraft.findFirst({
        where: { organizationId, feedbackItemId: input.feedbackId },
        orderBy: { revision: 'desc' },
      });
      const draft = await db.responseDraft.create({
        data: {
          organizationId,
          feedbackItemId: input.feedbackId,
          variant: input.variant,
          transformSource: input.transform,
          text: input.text,
          revision: await nextRevision(db, organizationId, input.feedbackId),
          safetyFlags: previous?.safetyFlags ?? [],
          authorMembershipId: membershipId,
          provider: 'reputeai-rules',
        },
      });
      await audit(db, organizationId, userId, input.feedbackId, 'response.draft_saved', {
        revision: draft.revision,
        transform: input.transform,
      });
      return draft;
    },
  );
}

export async function approveResponseDraft(
  rawAuth: WorkflowAuth,
  rawInput: z.input<typeof VersionedFeedbackSchema> & {
    draftId: string;
    acknowledged: boolean;
  },
) {
  const auth = authSchema.parse(rawAuth);
  const input = VersionedFeedbackSchema.extend({
    draftId: z.string().uuid(),
    acknowledged: z.boolean(),
  }).parse(rawInput);
  return withTenantRepository(
    auth,
    'responses:approve',
    async ({ db, organizationId, membershipId, userId }) => {
      const feedback = await feedbackForUpdate(
        db,
        organizationId,
        input.feedbackId,
        input.expectedVersion,
      );
      const draft = await db.responseDraft.findFirst({
        where: { id: input.draftId, feedbackItemId: input.feedbackId, organizationId },
      });
      if (!draft) throw new Error('Draft was not found.');
      const gate = ReputationAI.canPublish({
        safetyFlags: draft.safetyFlags,
        acknowledged: input.acknowledged,
        explicitHumanAction: true,
      });
      if (!gate.allowed)
        throw new Error('Acknowledge the safety review before approval.');
      if (draft.safetyFlags.length && !draft.acknowledgedAt)
        await db.responseDraft.update({
          where: { id: draft.id },
          data: { acknowledgedAt: new Date(), acknowledgedById: membershipId },
        });
      const version =
        feedback.status === 'AWAITING_APPROVAL'
          ? feedback.version
          : await updateFeedback(db, feedback, { status: 'AWAITING_APPROVAL' });
      await audit(db, organizationId, userId, input.feedbackId, 'response.approved', {
        draftId: input.draftId,
      });
      return { version };
    },
  );
}

function demoAdapter(
  source: 'GOOGLE' | 'FACEBOOK' | 'YELP' | 'INSTAGRAM' | 'TRUSTPILOT',
): ConnectorAdapter | null {
  return source === 'GOOGLE'
    ? googleDemoConnector
    : source === 'FACEBOOK'
      ? facebookDemoConnector
      : source === 'YELP'
        ? yelpDemoConnector
        : null;
}

function connectorFeedback(feedback: {
  organizationId: string;
  source: 'GOOGLE' | 'FACEBOOK' | 'YELP' | 'INSTAGRAM' | 'TRUSTPILOT';
  externalId: string;
  type: 'REVIEW' | 'SOCIAL_COMMENT';
  authorName: string | null;
  body: string | null;
  rating: number | null;
  permalink: string | null;
  parentExternalId: string | null;
  publishedAt: Date;
}) {
  return {
    organizationId: feedback.organizationId,
    source: feedback.source,
    externalId: feedback.externalId,
    type: feedback.type,
    authorName: feedback.authorName ?? 'Anonymous customer',
    body: feedback.body ?? '',
    rating: feedback.rating,
    permalink: feedback.permalink,
    parentExternalId: feedback.parentExternalId,
    publishedAt: feedback.publishedAt,
    locationExternalId: null,
  } satisfies FeedbackItem;
}

type PreparedPublish = {
  responseId: string;
  draftId: string;
  feedbackId: string;
  source: 'GOOGLE' | 'FACEBOOK' | 'YELP' | 'INSTAGRAM' | 'TRUSTPILOT';
  connection: {
    id: string;
    organizationId: string;
    source: 'GOOGLE' | 'FACEBOOK' | 'YELP' | 'INSTAGRAM' | 'TRUSTPILOT';
    state: 'CONNECTED';
    credentialRef: string | null;
  } | null;
  feedback: Parameters<typeof connectorFeedback>[0];
  text: string;
};

function persistedConnectorResult(value: unknown) {
  const result = PublishResultSchema.safeParse(value);
  return result.success ? result.data : null;
}

async function reconcilePublishedAttempt(rawAuth: WorkflowAuth, responseId: string) {
  return withTenantRepository(
    rawAuth,
    'responses:draft',
    async ({ db, organizationId, userId }) => {
      const response = await db.publishedResponse.findFirst({
        where: { id: responseId, organizationId },
      });
      if (!response) throw new Error('The publish attempt was not found.');
      if (response.status === 'PUBLISHED')
        return { published: true, duplicate: true, response };
      const external = persistedConnectorResult(response.connectorResult);
      if (!external)
        return { published: false, duplicate: true, pending: true, response };
      const feedback = await db.feedbackItem.findFirst({
        where: { id: response.feedbackItemId, organizationId },
      });
      if (!feedback) throw new Error('Feedback item was not found.');
      // The external result is durable before this point. Do not reuse the version captured
      // before connector I/O: assignment and other unrelated updates may increment it.
      const publishedResponse = await db.publishedResponse.update({
        where: { id: response.id },
        data: {
          status: 'PUBLISHED',
          error: null,
          publishedAt: external.publishedAt,
          externalResponseId: external.externalResponseId,
        },
      });
      let version: number | undefined;
      if (
        feedback.status !== 'RESPONDED' &&
        feedbackStatusTransitions[feedback.status].includes('RESPONDED')
      ) {
        version = await updateFeedback(
          db,
          feedback,
          { status: 'RESPONDED' },
          { fromPublish: true, hasPublishedResponse: true },
        );
        await db.alert.updateMany({
          where: {
            organizationId,
            feedbackItemId: feedback.id,
            status: { in: ['OPEN', 'READ'] },
          },
          data: { status: 'RESOLVED', resolvedAt: new Date() },
        });
      }
      await audit(db, organizationId, userId, feedback.id, 'response.published_demo', {
        responseId: publishedResponse.id,
        idempotencyKey: response.idempotencyKey,
        reconciled: true,
      });
      return { published: true, duplicate: false, response: publishedResponse, version };
    },
  );
}

export async function publishDemoResponse(
  rawAuth: WorkflowAuth,
  rawInput: z.input<typeof VersionedFeedbackSchema> & {
    draftId: string;
    text: string;
    variant: z.infer<typeof ResponseVariantSchema>;
    acknowledged: boolean;
    idempotencyKey: string;
  },
) {
  const auth = authSchema.parse(rawAuth);
  const input = VersionedFeedbackSchema.extend({
    draftId: z.string().uuid(),
    text: responseTextSchema,
    variant: ResponseVariantSchema,
    acknowledged: z.boolean(),
    idempotencyKey: z.string().uuid(),
  }).parse(rawInput);
  const prepared = await withTenantRepository(
    auth,
    'responses:draft',
    async ({ db, organizationId, membershipId, role, userId }) => {
      const existing = await db.publishedResponse.findFirst({
        where: { organizationId, idempotencyKey: input.idempotencyKey },
      });
      const successfulForFeedback = await db.publishedResponse.findFirst({
        where: {
          organizationId,
          feedbackItemId: input.feedbackId,
          OR: [
            { status: 'PUBLISHED' },
            { status: 'PENDING', externalResponseId: { not: null } },
          ],
        },
      });
      if (successfulForFeedback && successfulForFeedback.id !== existing?.id)
        return { reconcile: successfulForFeedback.id } as const;
      if (existing?.status === 'PUBLISHED') return { duplicate: existing } as const;
      if (existing && persistedConnectorResult(existing.connectorResult))
        return { reconcile: existing.id } as const;
      if (existing?.status === 'PENDING') {
        const [feedback, draft, connection] = await Promise.all([
          db.feedbackItem.findFirst({
            where: { id: existing.feedbackItemId, organizationId },
          }),
          existing.responseDraftId
            ? db.responseDraft.findFirst({
                where: { id: existing.responseDraftId, organizationId },
              })
            : null,
          db.connectorConnection.findFirst({
            where: { organizationId, state: 'CONNECTED' },
          }),
        ]);
        if (!feedback || !draft)
          throw new Error('The pending publish attempt is incomplete.');
        const sourceConnection =
          connection?.source === feedback.source
            ? connection
            : await db.connectorConnection.findFirst({
                where: { organizationId, source: feedback.source, state: 'CONNECTED' },
              });
        return {
          prepared: {
            responseId: existing.id,
            draftId: draft.id,
            feedbackId: feedback.id,
            source: feedback.source,
            connection: sourceConnection
              ? {
                  id: sourceConnection.id,
                  organizationId,
                  source: sourceConnection.source,
                  state: 'CONNECTED' as const,
                  credentialRef: sourceConnection.credentialRef,
                }
              : null,
            feedback: connectorFeedback(feedback),
            text: draft.text,
          } satisfies PreparedPublish,
        } as const;
      }
      const feedback = await feedbackForUpdate(
        db,
        organizationId,
        input.feedbackId,
        input.expectedVersion,
      );
      const [settings, sourceDraft] = await Promise.all([
        db.organizationSettings.findFirst({ where: { organizationId } }),
        db.responseDraft.findFirst({
          where: { id: input.draftId, organizationId, feedbackItemId: input.feedbackId },
        }),
      ]);
      if (!sourceDraft) throw new Error('Draft was not found.');
      const approvalRequired = settings?.requireResponseApproval ?? true;
      if (approvalRequired && role === 'RESPONDER')
        throw new Error('A manager must publish responses while approval is required.');
      if (!approvalRequired && !canPublishWithoutApproval(role))
        throw new Error('You do not have permission to publish responses.');
      if (approvalRequired && feedback.status !== 'AWAITING_APPROVAL')
        throw new Error('Submit this draft for approval before publishing.');
      if (
        !approvalRequired &&
        !['DRAFTING', 'AWAITING_APPROVAL'].includes(feedback.status)
      )
        throw new Error('Generate or save a draft before publishing.');
      if (
        !ReputationAI.canPublish({
          safetyFlags: sourceDraft.safetyFlags,
          acknowledged: input.acknowledged || Boolean(sourceDraft.acknowledgedAt),
          explicitHumanAction: true,
        }).allowed
      )
        throw new Error('Acknowledge the safety review before publishing.');
      const immutableDraft = await db.responseDraft.create({
        data: {
          organizationId,
          feedbackItemId: input.feedbackId,
          variant: input.variant,
          text: input.text,
          revision: await nextRevision(db, organizationId, input.feedbackId),
          safetyFlags: sourceDraft.safetyFlags,
          acknowledgedAt: sourceDraft.safetyFlags.length ? new Date() : null,
          acknowledgedById: sourceDraft.safetyFlags.length ? membershipId : null,
          authorMembershipId: membershipId,
          provider: 'reputeai-rules',
        },
      });
      const connection = await db.connectorConnection.findFirst({
        where: { organizationId, source: feedback.source, state: 'CONNECTED' },
      });
      const response = existing
        ? await db.publishedResponse.update({
            where: { id: existing.id },
            data: {
              responseDraftId: immutableDraft.id,
              status: 'PENDING',
              error: null,
              connectorResult: {},
              externalResponseId: null,
            },
          })
        : await db.publishedResponse.create({
            data: {
              organizationId,
              feedbackItemId: input.feedbackId,
              responseDraftId: immutableDraft.id,
              idempotencyKey: input.idempotencyKey,
              status: 'PENDING',
            },
          });
      await audit(
        db,
        organizationId,
        userId,
        input.feedbackId,
        'response.publish_started',
        {
          draftId: immutableDraft.id,
          revision: immutableDraft.revision,
          idempotencyKey: input.idempotencyKey,
        },
      );
      return {
        prepared: {
          responseId: response.id,
          draftId: immutableDraft.id,
          feedbackId: feedback.id,
          source: feedback.source,
          connection: connection
            ? {
                id: connection.id,
                organizationId,
                source: connection.source,
                state: 'CONNECTED' as const,
                credentialRef: connection.credentialRef,
              }
            : null,
          feedback: connectorFeedback(feedback),
          text: immutableDraft.text,
        } satisfies PreparedPublish,
      } as const;
    },
  );
  if ('duplicate' in prepared)
    return { published: true, duplicate: true, response: prepared.duplicate };
  if ('reconcile' in prepared && prepared.reconcile)
    return reconcilePublishedAttempt(auth, prepared.reconcile);
  if (!('prepared' in prepared) || !prepared.prepared)
    throw new Error('The publish attempt could not be prepared.');
  const attempt = prepared.prepared;
  const adapter = demoAdapter(attempt.source);
  let external: z.output<typeof PublishResultSchema>;
  try {
    if (!adapter || !attempt.connection)
      throw new Error('No connected demo connector is available.');
    const publishResult = await adapter.publishResponse(
      {
        id: attempt.connection.id,
        organizationId: attempt.connection.organizationId,
        source: attempt.connection.source,
        state: 'CONNECTED',
        accessTokenReference: attempt.connection.credentialRef,
        expiresAt: null,
      },
      attempt.feedback,
      attempt.text,
      input.idempotencyKey,
    );
    if (publishResult.kind === 'UNSUPPORTED') throw new Error(publishResult.reason);
    external = publishResult;
  } catch (error) {
    const connectorError =
      error instanceof Error ? error.message : 'Demo connector failed.';
    return withTenantRepository(
      auth,
      'responses:draft',
      async ({ db, organizationId, userId }) => {
        const failed = await db.publishedResponse.update({
          where: { id: attempt.responseId },
          data: {
            status: 'FAILED',
            error: `${connectorError} Your immutable draft is still saved.`,
          },
        });
        await audit(
          db,
          organizationId,
          userId,
          attempt.feedbackId,
          'response.publish_failed',
          { responseId: failed.id, error: connectorError },
        );
        return { published: false, duplicate: false, response: failed };
      },
    );
  }
  // This is the durable boundary: a retry can reconcile this result without another external call.
  // Do not treat a failure after the connector succeeds as a connector failure: the response may
  // already be visible externally and must remain recoverable as PENDING.
  await withTenantRepository(
    auth,
    'responses:draft',
    async ({ db, organizationId, userId }) => {
      await db.publishedResponse.update({
        where: { id: attempt.responseId },
        data: {
          status: 'PENDING',
          error: null,
          publishedAt: external.publishedAt,
          externalResponseId: external.externalResponseId,
          connectorResult: external,
        },
      });
      await audit(
        db,
        organizationId,
        userId,
        attempt.feedbackId,
        'response.external_success_recorded',
        { responseId: attempt.responseId, idempotencyKey: input.idempotencyKey },
      );
    },
  );
  return reconcilePublishedAttempt(auth, attempt.responseId);
}
