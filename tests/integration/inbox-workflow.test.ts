import 'dotenv/config';

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { disconnectBasePrismaForTests } from '@/server/db/prisma';
import { withTenantRepository } from '@/server/db';
import { googleDemoConnector } from '@/server/providers/connectors/demo';
import type { ConnectorAdapter } from '@/server/providers/connectors/types';
import {
  addInternalNote,
  approveResponseDraft,
  assignFeedback,
  bulkSetFeedbackStatus,
  generateResponseDraft,
  publishDemoResponse,
  setFeedbackStatus,
} from '@/server/services/feedback-workflow';
import { getFeedbackDetail, getInboxPage } from '@/server/services/tenant-queries';

const execFileAsync = promisify(execFile);
const owner = {
  userId: 'f7ef08aa-92e5-5c79-89aa-682841d1ad4d',
  organizationId: 'f13b83f7-57b7-5d5f-9d0d-76300a5852a2',
};
const outsider = {
  userId: '0c7cb415-f294-58bb-a15d-aeb4e1c29277',
  organizationId: '4d1f0f42-e1c7-5c3c-8b80-c1730dd5c0e9',
};

async function seed() {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await execFileAsync('node_modules/.bin/tsx', ['prisma/seed.ts'], {
        cwd: process.cwd(),
        env: process.env,
      });
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 750));
    }
  }
}

describe.sequential('inbox feedback workflow', () => {
  beforeAll(seed);
  afterAll(disconnectBasePrismaForTests);

  it('filters review and social feedback by all inbox dimensions', async () => {
    const comments = await getInboxPage(owner, {
      type: 'SOCIAL_COMMENT',
      source: 'FACEBOOK',
      responded: false,
      pageSize: 10,
    });
    expect(comments.total).toBeGreaterThan(0);
    expect(
      comments.items.every(
        (item) =>
          item.type === 'SOCIAL_COMMENT' &&
          item.source === 'FACEBOOK' &&
          !item.publishedResponse,
      ),
    ).toBe(true);
    const negative = await getInboxPage(owner, {
      sentiment: 'VERY_NEGATIVE',
      rating: [1, 2],
      pageSize: 10,
    });
    expect(negative.items).toHaveLength(10);
    expect(
      negative.items.every(
        (item) =>
          item.analysis?.sentimentLevel === 'VERY_NEGATIVE' &&
          (item.rating === 1 || item.rating === 2),
      ),
    ).toBe(true);
  });

  it('appends assignment and note history with version protection', async () => {
    const page = await getInboxPage(owner, { status: 'NEW', pageSize: 1 });
    const feedback = page.items[0]!;
    const assignee = page.filters.memberships.find(
      (member) => member.id !== feedback.assigneeMembershipId,
    )!;
    // Read the current optimistic version straight from the database immediately before
    // assigning. The version captured by the inbox read can diverge when another shared-DB
    // suite mutates this fixture between that read and the assignment, which would fail an
    // otherwise-valid update. The stale version below still proves optimistic locking.
    const current = await withTenantRepository(
      owner,
      'feedback:read',
      ({ db, organizationId }) =>
        db.feedbackItem.findFirst({
          where: { id: feedback.id, organizationId },
          select: { version: true },
        }),
    );
    if (!current) throw new Error('Seed feedback was not found for the assignment test.');
    const startVersion = current.version;
    const assignment = await assignFeedback(owner, {
      feedbackId: feedback.id,
      expectedVersion: startVersion,
      assigneeMembershipId: assignee.id,
    });
    await addInternalNote(owner, {
      feedbackId: feedback.id,
      body: 'Contact customer after verifying the service record.',
    });
    await expect(
      assignFeedback(owner, {
        feedbackId: feedback.id,
        expectedVersion: startVersion,
        assigneeMembershipId: assignee.id,
      }),
    ).rejects.toThrow('changed in another session');
    const detail = await getFeedbackDetail(owner, feedback.id);
    expect(assignment.version).toBe(startVersion + 1);
    expect(detail?.assignments.at(-1)?.assignedMembershipId).toBe(assignee.id);
    expect(detail?.notes.at(-1)?.body).toContain('Contact customer');
  });

  it('centralizes legal status changes and preserves later workflow states when assigning', async () => {
    const drafting = (await getInboxPage(owner, { status: 'DRAFTING', pageSize: 1 }))
      .items[0]!;
    const assignee = (await getInboxPage(owner, { pageSize: 1 })).filters.memberships[0]!;
    await assignFeedback(owner, {
      feedbackId: drafting.id,
      expectedVersion: drafting.version,
      assigneeMembershipId: assignee.id,
    });
    expect((await getFeedbackDetail(owner, drafting.id))?.feedback.status).toBe(
      'DRAFTING',
    );

    const newItem = (await getInboxPage(owner, { status: 'NEW', pageSize: 1 })).items[0]!;
    await expect(
      setFeedbackStatus(owner, {
        feedbackId: newItem.id,
        expectedVersion: newItem.version,
        status: 'AWAITING_APPROVAL',
      }),
    ).rejects.toThrow('Cannot move feedback');
    await expect(
      setFeedbackStatus(owner, {
        feedbackId: newItem.id,
        expectedVersion: newItem.version,
        status: 'RESPONDED',
      }),
    ).rejects.toThrow('Only publishing');
  });

  it('validates a bulk status update atomically before changing any row', async () => {
    const selected = (await getInboxPage(owner, { status: 'NEW', pageSize: 2 })).items;
    await expect(
      bulkSetFeedbackStatus(owner, {
        status: 'DRAFTING',
        items: [
          { feedbackId: selected[0]!.id, expectedVersion: selected[0]!.version },
          { feedbackId: selected[1]!.id, expectedVersion: selected[1]!.version + 1 },
        ],
      }),
    ).rejects.toThrow('changed in another session');
    const unchanged = await getInboxPage(owner, { status: 'NEW', pageSize: 100 });
    expect(unchanged.items.map((item) => item.id)).toContain(selected[0]!.id);
  });

  it('generates drafts, gates safety, transitions state, and deduplicates publish', async () => {
    const page = await getInboxPage(owner, { urgency: 'CRITICAL', pageSize: 1 });
    const feedback = page.items[0]!;
    const generated = await generateResponseDraft(owner, {
      feedbackId: feedback.id,
      expectedVersion: feedback.version,
      variant: 'PROFESSIONAL',
    });
    expect(generated.draft.text).toContain('We are sorry');
    expect(generated.draft.safetyFlags.length).toBeGreaterThan(0);
    await expect(
      approveResponseDraft(owner, {
        feedbackId: feedback.id,
        expectedVersion: generated.version,
        draftId: generated.draft.id,
        acknowledged: false,
      }),
    ).rejects.toThrow('Acknowledge');
    const approved = await approveResponseDraft(owner, {
      feedbackId: feedback.id,
      expectedVersion: generated.version,
      draftId: generated.draft.id,
      acknowledged: true,
    });
    const key = 'a4d310b8-72a4-4f01-9e9c-e8435a429dab';
    const published = await publishDemoResponse(owner, {
      feedbackId: feedback.id,
      expectedVersion: approved.version,
      draftId: generated.draft.id,
      text: `${generated.draft.text} We will follow up directly.`,
      variant: generated.draft.variant,
      acknowledged: true,
      idempotencyKey: key,
    });
    const duplicate = await publishDemoResponse(owner, {
      feedbackId: feedback.id,
      expectedVersion: approved.version,
      draftId: generated.draft.id,
      text: `${generated.draft.text} We will follow up directly.`,
      variant: generated.draft.variant,
      acknowledged: true,
      idempotencyKey: key,
    });
    expect(published.published).toBe(true);
    expect(duplicate).toMatchObject({ published: true, duplicate: true });
    expect((await getFeedbackDetail(owner, feedback.id))?.feedback.status).toBe(
      'RESPONDED',
    );
    const detail = await getFeedbackDetail(owner, feedback.id);
    expect(detail?.drafts[0]?.text).toContain('We will follow up directly.');
    expect(detail?.drafts[0]?.acknowledgedAt).not.toBeNull();
  });

  it('allows a responder to publish only when response approval is disabled', async () => {
    const responder = await withTenantRepository(
      owner,
      'team:read',
      async ({ db, organizationId }) =>
        db.membership.findFirst({
          where: { organizationId, role: 'RESPONDER' },
          select: { userId: true },
        }),
    );
    expect(responder?.userId).toBeTruthy();
    const feedback = (await getInboxPage(owner, { status: 'NEW', pageSize: 1 }))
      .items[0]!;
    const responderAuth = {
      userId: responder!.userId,
      organizationId: owner.organizationId,
    };
    const generated = await generateResponseDraft(responderAuth, {
      feedbackId: feedback.id,
      expectedVersion: feedback.version,
      variant: 'SHORT',
    });
    const draftInput = {
      feedbackId: feedback.id,
      expectedVersion: generated.version,
      draftId: generated.draft.id,
      text: `${generated.draft.text} Direct team response.`,
      variant: 'SHORT' as const,
      acknowledged: true,
    };
    await expect(
      publishDemoResponse(responderAuth, {
        ...draftInput,
        idempotencyKey: '17b7e8cd-2758-4c25-8c12-eaa7f4d7d8c2',
      }),
    ).rejects.toThrow('manager must publish');
    await withTenantRepository(
      owner,
      'settings:write',
      async ({ db, organizationId }) => {
        await db.organizationSettings.update({
          where: { organizationId },
          data: { requireResponseApproval: false },
        });
      },
    );
    const published = await publishDemoResponse(responderAuth, {
      ...draftInput,
      idempotencyKey: 'd1b7e8cd-2758-4c25-8c12-eaa7f4d7d8c2',
    });
    expect(published).toMatchObject({ published: true, duplicate: false });
  });

  it('records connector failure without losing the immutable draft or idempotency key', async () => {
    const feedback = (await getInboxPage(owner, { status: 'NEW', pageSize: 1 }))
      .items[0]!;
    await withTenantRepository(
      owner,
      'connectors:write',
      async ({ db, organizationId }) => {
        await db.connectorConnection.updateMany({
          where: { organizationId, source: feedback.source },
          data: { state: 'ERROR' },
        });
      },
    );
    try {
      const generated = await generateResponseDraft(owner, {
        feedbackId: feedback.id,
        expectedVersion: feedback.version,
        variant: 'FRIENDLY',
      });
      const exactText = `${generated.draft.text} This exact revision survives failure.`;
      const result = await publishDemoResponse(owner, {
        feedbackId: feedback.id,
        expectedVersion: generated.version,
        draftId: generated.draft.id,
        text: exactText,
        variant: 'FRIENDLY',
        acknowledged: true,
        idempotencyKey: '6356d6be-7f05-4f5a-b143-a91600d4945d',
      });
      expect(result.published).toBe(false);
      const detail = await getFeedbackDetail(owner, feedback.id);
      expect(detail?.drafts[0]?.text).toBe(exactText);
      expect(detail?.responses[0]).toMatchObject({ status: 'FAILED' });
    } finally {
      await withTenantRepository(
        owner,
        'connectors:write',
        async ({ db, organizationId }) => {
          await db.connectorConnection.updateMany({
            where: { organizationId, source: feedback.source },
            data: { state: 'CONNECTED' },
          });
        },
      );
    }
  });

  it('reconciles external success after assignment changes the feedback version during connector I/O', async () => {
    const feedback = (
      await getInboxPage(owner, { status: 'NEW', source: 'GOOGLE', pageSize: 1 })
    ).items[0]!;
    const generated = await generateResponseDraft(owner, {
      feedbackId: feedback.id,
      expectedVersion: feedback.version,
      variant: 'PROFESSIONAL',
    });
    const approved = await approveResponseDraft(owner, {
      feedbackId: feedback.id,
      expectedVersion: generated.version,
      draftId: generated.draft.id,
      acknowledged: true,
    });
    const assignee = (await getInboxPage(owner, { pageSize: 1 })).filters.memberships[0]!;
    const connector = googleDemoConnector as unknown as {
      publishResponse: (
        ...args: Parameters<ConnectorAdapter['publishResponse']>
      ) => ReturnType<ConnectorAdapter['publishResponse']>;
    };
    const original = connector.publishResponse.bind(connector);
    connector.publishResponse = async (...args) => {
      await assignFeedback(owner, {
        feedbackId: feedback.id,
        expectedVersion: approved.version,
        assigneeMembershipId: assignee.id,
      });
      return original(...args);
    };
    try {
      const result = await publishDemoResponse(owner, {
        feedbackId: feedback.id,
        expectedVersion: approved.version,
        draftId: generated.draft.id,
        text: `${generated.draft.text} Assignment changed during publish.`,
        variant: 'PROFESSIONAL',
        acknowledged: true,
        idempotencyKey: '247d5589-c460-4c75-ae18-3d4d1704c8e0',
      });
      expect(result).toMatchObject({ published: true, duplicate: false });
      expect((await getFeedbackDetail(owner, feedback.id))?.feedback.status).toBe(
        'RESPONDED',
      );
    } finally {
      connector.publishResponse = original;
    }
  });

  it('retries durable external success without calling the connector or duplicating a new key', async () => {
    const feedback = (
      await getInboxPage(owner, { status: 'NEW', source: 'GOOGLE', pageSize: 1 })
    ).items[0]!;
    const generated = await generateResponseDraft(owner, {
      feedbackId: feedback.id,
      expectedVersion: feedback.version,
      variant: 'SHORT',
    });
    const approved = await approveResponseDraft(owner, {
      feedbackId: feedback.id,
      expectedVersion: generated.version,
      draftId: generated.draft.id,
      acknowledged: true,
    });
    const key = 'fc20470c-c6d1-4578-8c1d-268c7dd9d06a';
    await withTenantRepository(
      owner,
      'responses:draft',
      async ({ db, organizationId }) => {
        await db.publishedResponse.create({
          data: {
            organizationId,
            feedbackItemId: feedback.id,
            responseDraftId: generated.draft.id,
            idempotencyKey: key,
            status: 'PENDING',
            externalResponseId: 'remote-response-interrupted',
            connectorResult: {
              kind: 'PUBLISHED',
              externalResponseId: 'remote-response-interrupted',
              idempotencyKey: key,
              publishedAt: new Date('2026-08-20T12:00:00.000Z').toISOString(),
            },
          },
        });
      },
    );
    const connector = googleDemoConnector as unknown as {
      publishResponse: (
        ...args: Parameters<ConnectorAdapter['publishResponse']>
      ) => ReturnType<ConnectorAdapter['publishResponse']>;
    };
    const original = connector.publishResponse.bind(connector);
    connector.publishResponse = async () => {
      throw new Error('Connector must not run during reconciliation.');
    };
    try {
      const retried = await publishDemoResponse(owner, {
        feedbackId: feedback.id,
        expectedVersion: approved.version,
        draftId: generated.draft.id,
        text: generated.draft.text,
        variant: 'SHORT',
        acknowledged: true,
        idempotencyKey: key,
      });
      expect(retried).toMatchObject({ published: true, duplicate: false });
      const duplicate = await publishDemoResponse(owner, {
        feedbackId: feedback.id,
        expectedVersion: approved.version,
        draftId: generated.draft.id,
        text: generated.draft.text,
        variant: 'SHORT',
        acknowledged: true,
        idempotencyKey: 'b802f4b4-0f82-4fb3-a230-b9c7c9f0baf4',
      });
      expect(duplicate).toMatchObject({ published: true, duplicate: true });
      const detail = await getFeedbackDetail(owner, feedback.id);
      expect(detail?.responses).toHaveLength(1);
      expect(detail?.responses[0]?.externalResponseId).toBe(
        'remote-response-interrupted',
      );
    } finally {
      connector.publishResponse = original;
    }
  });

  it('does not disclose or mutate another tenant’s feedback', async () => {
    const item = (await getInboxPage(owner, { pageSize: 1 })).items[0]!;
    expect(await getFeedbackDetail(outsider, item.id)).toBeNull();
    await expect(
      addInternalNote(outsider, { feedbackId: item.id, body: 'not permitted' }),
    ).rejects.toThrow('not found');
  });
});
