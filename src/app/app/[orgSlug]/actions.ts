'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { createInvitationCapability } from '@/lib/auth/service';
import { resolveSessionOrganization } from '@/lib/auth/session';
import { withTenantRepository } from '@/server/db';
import {
  runManualAutomation,
  syncDemoConnector,
} from '@/server/services/supporting-execution';
import { changeDirectoryMemberRole } from '@/server/services/tenant-directory';

const slugSchema = z.string().trim().min(1).max(100);
const idSchema = z.string().uuid();
const alertStatusSchema = z.enum(['READ', 'DISMISSED']);
const automationSchema = z.object({
  name: z.string().trim().min(3).max(100),
  trigger: z.enum(['NEW_FEEDBACK', 'LOW_RATING', 'KEYWORD_MATCH', 'UNANSWERED_AGE']),
  action: z.enum(['CREATE_ALERT', 'ASSIGN_MEMBER', 'SET_STATUS', 'CREATE_DRAFT']),
  keyword: z.string().trim().max(80).optional(),
  unansweredAgeHours: z.coerce.number().int().min(1).max(720).optional(),
});
const requestSchema = z.object({
  recipientName: z.string().trim().min(2).max(120),
  recipientContact: z.string().trim().min(5).max(200),
  channel: z.enum(['EMAIL', 'SMS']),
  locationId: idSchema.optional(),
  message: z.string().trim().min(10).max(500),
  consent: z.literal(true),
});
const invitationSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(['ADMIN', 'MANAGER', 'RESPONDER', 'VIEWER']),
});
const settingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  timezone: z.string().trim().min(2).max(80),
  website: z.union([z.url().max(500), z.literal('')]),
  serviceCategory: z.string().trim().max(100),
  brandVoice: z.string().trim().max(240),
  responseGuidelines: z.string().trim().max(2_000),
  wordsToUse: z.string().max(500),
  wordsToAvoid: z.string().max(500),
  defaultSignOff: z.string().trim().max(120),
  requireResponseApproval: z.boolean(),
});

async function authFor(orgSlug: unknown) {
  const slug = slugSchema.parse(orgSlug);
  return resolveSessionOrganization(slug);
}

function refresh(orgSlug: string, page: string) {
  revalidatePath(`/app/${orgSlug}/${page}`);
}

export async function updateAlertStatus(input: unknown) {
  const values = z
    .object({ orgSlug: slugSchema, id: idSchema, status: alertStatusSchema })
    .parse(input);
  const auth = await authFor(values.orgSlug);
  await withTenantRepository(auth, 'alerts:write', async ({ db, organizationId }) => {
    const result = await db.alert.updateMany({
      where: { id: values.id, organizationId, status: { in: ['OPEN', 'READ'] } },
      data:
        values.status === 'READ'
          ? { status: 'READ', readAt: new Date() }
          : { status: 'DISMISSED', dismissedAt: new Date() },
    });
    if (result.count !== 1) throw new Error('Alert is unavailable.');
  });
  refresh(values.orgSlug, 'alerts');
}

export async function saveAutomation(input: unknown) {
  const values = z
    .object({ orgSlug: slugSchema, id: idSchema.optional(), ...automationSchema.shape })
    .parse(input);
  const auth = await authFor(values.orgSlug);
  await withTenantRepository(
    auth,
    'automations:write',
    async ({ db, organizationId }) => {
      const conditions = {
        ...(values.keyword ? { keyword: values.keyword } : {}),
        ...(values.unansweredAgeHours
          ? { unansweredAgeHours: values.unansweredAgeHours }
          : {}),
      };
      if (values.id) {
        const result = await db.automationRule.updateMany({
          where: { id: values.id, organizationId },
          data: {
            name: values.name,
            trigger: values.trigger,
            actions: [values.action],
            conditions,
          },
        });
        if (result.count !== 1) throw new Error('Automation is unavailable.');
      } else {
        const last = await db.automationRule.aggregate({
          where: { organizationId },
          _max: { position: true },
        });
        await db.automationRule.create({
          data: {
            organizationId,
            name: values.name,
            position: (last._max.position ?? 0) + 1,
            trigger: values.trigger,
            actions: [values.action],
            conditions,
          },
        });
      }
    },
  );
  refresh(values.orgSlug, 'automations');
}

export async function toggleAutomation(input: unknown) {
  const values = z
    .object({ orgSlug: slugSchema, id: idSchema, enabled: z.boolean() })
    .parse(input);
  const auth = await authFor(values.orgSlug);
  await withTenantRepository(
    auth,
    'automations:write',
    async ({ db, organizationId }) => {
      const result = await db.automationRule.updateMany({
        where: { id: values.id, organizationId },
        data: { enabled: values.enabled },
      });
      if (result.count !== 1) throw new Error('Automation is unavailable.');
    },
  );
  refresh(values.orgSlug, 'automations');
}

export async function moveAutomation(input: unknown) {
  const values = z
    .object({ orgSlug: slugSchema, id: idSchema, direction: z.enum(['up', 'down']) })
    .parse(input);
  const auth = await authFor(values.orgSlug);
  await withTenantRepository(
    auth,
    'automations:write',
    async ({ db, organizationId }) => {
      const rules = await db.automationRule.findMany({
        where: { organizationId },
        orderBy: { position: 'asc' },
      });
      const index = rules.findIndex((rule) => rule.id === values.id);
      const target = index + (values.direction === 'up' ? -1 : 1);
      if (index < 0 || target < 0 || target >= rules.length) return;
      await db.automationRule.update({
        where: { id: rules[index].id },
        data: { position: -1 },
      });
      await db.automationRule.update({
        where: { id: rules[target].id },
        data: { position: rules[index].position },
      });
      await db.automationRule.update({
        where: { id: rules[index].id },
        data: { position: rules[target].position },
      });
    },
  );
  refresh(values.orgSlug, 'automations');
}

export async function runAutomationManually(input: unknown) {
  const values = z.object({ orgSlug: slugSchema, id: idSchema }).parse(input);
  const auth = await authFor(values.orgSlug);
  const result = await runManualAutomation(auth, values.id);
  refresh(values.orgSlug, 'automations');
  if (!result.ok) throw new Error(`Manual run failed: ${result.message}`);
  return result;
}

export async function createReviewRequest(input: unknown) {
  const values = z.object({ orgSlug: slugSchema, ...requestSchema.shape }).parse(input);
  const auth = await authFor(values.orgSlug);
  await withTenantRepository(
    auth,
    'requests:write',
    async ({ db, organizationId, userId }) => {
      if (
        values.locationId &&
        !(await db.location.findFirst({
          where: { id: values.locationId, organizationId },
        }))
      )
        throw new Error('Location is unavailable.');
      const request = await db.reviewRequest.create({
        data: {
          organizationId,
          locationId: values.locationId,
          recipientName: values.recipientName,
          recipientContact: values.recipientContact,
          channel: values.channel,
          message: values.message,
          consentConfirmedAt: new Date(),
          status: 'SENT',
          createdById: userId,
        },
      });
      await db.reviewRequestStatusEvent.create({
        data: { organizationId, reviewRequestId: request.id, status: 'SENT' },
      });
    },
  );
  refresh(values.orgSlug, 'review-requests');
}

export async function advanceReviewRequest(input: unknown) {
  const values = z.object({ orgSlug: slugSchema, id: idSchema }).parse(input);
  const auth = await authFor(values.orgSlug);
  await withTenantRepository(auth, 'requests:write', async ({ db, organizationId }) => {
    const request = await db.reviewRequest.findFirst({
      where: { id: values.id, organizationId },
    });
    if (!request) throw new Error('Request is unavailable.');
    const next = (
      {
        SENT: 'DELIVERED',
        DELIVERED: 'CLICKED',
        CLICKED: 'REVIEW_RECEIVED',
        REVIEW_RECEIVED: null,
      } as const
    )[request.status];
    if (!next) return;
    await db.reviewRequest.update({ where: { id: request.id }, data: { status: next } });
    await db.reviewRequestStatusEvent.create({
      data: { organizationId, reviewRequestId: request.id, status: next },
    });
  });
  refresh(values.orgSlug, 'review-requests');
}

export async function connectDemoIntegration(input: unknown) {
  const values = z
    .object({ orgSlug: slugSchema, source: z.enum(['GOOGLE', 'FACEBOOK', 'YELP']) })
    .parse(input);
  const auth = await authFor(values.orgSlug);
  await withTenantRepository(auth, 'connectors:write', async ({ db, organizationId }) => {
    const label = {
      GOOGLE: 'Google Business Profile',
      FACEBOOK: 'Facebook Page',
      YELP: 'Yelp',
    }[values.source];
    await db.connectorConnection.upsert({
      where: {
        organizationId_source_label: { organizationId, source: values.source, label },
      },
      create: {
        organizationId,
        source: values.source,
        label,
        state: 'CONNECTED',
        capabilities: { demo: true, reviews: true },
        config: { demo: true, disclaimer: 'No external authorization was performed.' },
        lastSyncedAt: new Date(),
      },
      update: {
        state: 'CONNECTED',
        config: { demo: true, disclaimer: 'No external authorization was performed.' },
      },
    });
  });
  refresh(values.orgSlug, 'integrations');
}

export async function syncDemoIntegration(input: unknown) {
  const values = z.object({ orgSlug: slugSchema, id: idSchema }).parse(input);
  const auth = await authFor(values.orgSlug);
  const result = await syncDemoConnector(auth, values.id);
  refresh(values.orgSlug, 'integrations');
  return {
    ...result,
    message: `Fetched ${result.fetchedReviews} reviews and ${result.fetchedComments} comments; imported ${result.importedCount}, skipped ${result.skippedCount} duplicates.`,
  };
}

export async function inviteTeamMember(input: unknown) {
  const values = z
    .object({ orgSlug: slugSchema, ...invitationSchema.shape })
    .parse(input);
  const auth = await authFor(values.orgSlug);
  const invitation = await withTenantRepository(
    auth,
    'team:write',
    async ({ db, organizationId, userId }) => {
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1_000);
      return db.invitation.upsert({
        where: {
          organizationId_email_status: {
            organizationId,
            email: values.email,
            status: 'PENDING',
          },
        },
        create: {
          organizationId,
          email: values.email,
          role: values.role,
          inviterId: userId,
          expiresAt,
        },
        update: { role: values.role, inviterId: userId, expiresAt },
      });
    },
  );
  await createInvitationCapability(invitation);
  refresh(values.orgSlug, 'team');
}

export async function updateMemberRole(input: unknown) {
  const values = z
    .object({
      orgSlug: slugSchema,
      id: idSchema,
      role: z.enum(['OWNER', 'ADMIN', 'MANAGER', 'RESPONDER', 'VIEWER']),
    })
    .parse(input);
  const auth = await authFor(values.orgSlug);
  await changeDirectoryMemberRole(auth, values.id, values.role);
  refresh(values.orgSlug, 'team');
}

export async function saveSettings(input: unknown) {
  const values = z.object({ orgSlug: slugSchema, ...settingsSchema.shape }).parse(input);
  const auth = await authFor(values.orgSlug);
  await withTenantRepository(
    auth,
    'settings:write',
    async ({ db, organizationId, userId }) => {
      const split = (value: string) =>
        value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 30);
      await db.organization.update({
        where: { id: organizationId },
        data: { name: values.name, timezone: values.timezone },
      });
      await db.organizationSettings.upsert({
        where: { organizationId },
        create: {
          organizationId,
          timezone: values.timezone,
          website: values.website || null,
          serviceCategory: values.serviceCategory || null,
          brandVoice: values.brandVoice || null,
          responseGuidelines: values.responseGuidelines || null,
          wordsToUse: split(values.wordsToUse),
          wordsToAvoid: split(values.wordsToAvoid),
          defaultSignOff: values.defaultSignOff || null,
          requireResponseApproval: values.requireResponseApproval,
        },
        update: {
          timezone: values.timezone,
          website: values.website || null,
          serviceCategory: values.serviceCategory || null,
          brandVoice: values.brandVoice || null,
          responseGuidelines: values.responseGuidelines || null,
          wordsToUse: split(values.wordsToUse),
          wordsToAvoid: split(values.wordsToAvoid),
          defaultSignOff: values.defaultSignOff || null,
          requireResponseApproval: values.requireResponseApproval,
        },
      });
      await db.auditEvent.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'settings.updated',
          targetType: 'organization',
          targetId: organizationId,
          metadata: { fields: ['profile', 'aiVoice', 'alerts'] },
        },
      });
    },
  );
  refresh(values.orgSlug, 'settings');
}
