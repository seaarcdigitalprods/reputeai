'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import type { OnboardingState } from '@/lib/onboarding/types';
import { getSessionContext } from '@/lib/auth/session';
import { createInvitationCapability } from '@/lib/auth/service';
import { withTenantRepository } from '@/server/db';
import {
  configureOnboardingDemoSource,
  syncOnboardingDemoSource,
} from '@/server/services/onboarding-demo-import';
import {
  DEFAULT_ALERT_RULES,
  DEFAULT_ALERT_RULE_VERSION,
  hasCanonicalDefaultAlertRules,
} from '@/server/services/default-alert-rules';

const timezones = [
  'UTC',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
] as const;
const sources = ['Google Business Profile', 'Facebook', 'Yelp'] as const;
const inviteRoles = ['Admin', 'Manager', 'Team Member', 'Read Only'] as const;

const businessSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  organizationName: z.string().trim().min(2).max(120),
  website: z
    .string()
    .trim()
    .max(500)
    .transform((value) => value || null)
    .pipe(z.url().nullable()),
  industry: z.string().trim().min(2).max(100),
  timezone: z.enum(timezones),
});
const toneSchema = z.object({
  brandVoice: z.string().trim().min(2).max(120),
  responseGuidelines: z.string().trim().min(10).max(2_000),
  wordsToUse: z.array(z.string().trim().min(1).max(40)).max(20),
  wordsToAvoid: z.array(z.string().trim().min(1).max(40)).max(20),
  defaultSignOff: z
    .string()
    .trim()
    .max(120)
    .transform((value) => value || null),
  requireResponseApproval: z.boolean(),
});
const connectorSchema = z.object({ connectors: z.array(z.enum(sources)).min(1).max(3) });
const locationSchema = z.object({
  locations: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(2).max(120),
        addressLine1: z.string().trim().min(4).max(160),
        addressLine2: z.string().trim().max(160).optional(),
        city: z.string().trim().min(2).max(100),
        region: z.string().trim().min(2).max(100),
        postalCode: z.string().trim().min(3).max(20),
        publicPhone: z
          .string()
          .trim()
          .max(32)
          .transform((value) => value || undefined),
        timezone: z.enum(timezones),
      }),
    )
    .min(1)
    .max(25),
});
const invitationSchema = z.object({
  invites: z
    .array(
      z.object({
        email: z.email().transform((email) => email.trim().toLocaleLowerCase('en-US')),
        role: z.enum(inviteRoles),
      }),
    )
    .max(25),
  defaultAlertNotifications: z.boolean(),
});
const retrySchema = z.object({ source: z.enum(sources) });

const sourceMap: Record<(typeof sources)[number], 'GOOGLE' | 'FACEBOOK' | 'YELP'> = {
  'Google Business Profile': 'GOOGLE',
  Facebook: 'FACEBOOK',
  Yelp: 'YELP',
};
const sourceName: Record<string, (typeof sources)[number]> = {
  GOOGLE: 'Google Business Profile',
  FACEBOOK: 'Facebook',
  YELP: 'Yelp',
};
const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1_000;

function membershipRoleForInvite(role: (typeof inviteRoles)[number]) {
  if (role === 'Admin') return 'ADMIN';
  if (role === 'Manager') return 'MANAGER';
  return role === 'Read Only' ? 'VIEWER' : 'RESPONDER';
}

function inviteRoleLabel(role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'RESPONDER' | 'VIEWER') {
  if (role === 'ADMIN') return 'Admin';
  if (role === 'MANAGER') return 'Manager';
  return role === 'VIEWER' ? 'Read Only' : 'Team Member';
}

function slugFor(name: string) {
  return (
    name
      .toLocaleLowerCase('en-US')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 52) || 'workspace'
  );
}

async function authContext() {
  const context = await getSessionContext();
  if (!context) throw new Error('Authentication required.');
  return context;
}

function completedThrough(completedSteps: number[], step: number) {
  return Array.from({ length: step }, (_, index) => index + 1).every((value) =>
    completedSteps.includes(value),
  );
}

async function state(
  auth?: Awaited<ReturnType<typeof authContext>>,
): Promise<OnboardingState> {
  const resolvedAuth = auth ?? (await authContext());
  return withTenantRepository(
    resolvedAuth,
    'workspace:read',
    async ({ db, organizationId }) => {
      const [
        organization,
        settings,
        progress,
        connectors,
        syncRuns,
        feedbackBySource,
        locations,
        invitations,
      ] = await Promise.all([
        db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
        db.organizationSettings.findUnique({ where: { organizationId } }),
        db.onboardingProgress.findUnique({ where: { organizationId } }),
        db.connectorConnection.findMany({
          where: { organizationId },
          orderBy: { createdAt: 'asc' },
        }),
        db.connectorSyncRun.findMany({
          where: { organizationId },
          orderBy: { startedAt: 'desc' },
        }),
        db.feedbackItem.groupBy({
          by: ['source'],
          where: { organizationId },
          _count: { _all: true },
        }),
        db.location.findMany({
          where: { organizationId, isActive: true },
          orderBy: { name: 'asc' },
        }),
        db.invitation.findMany({
          where: { organizationId, status: 'PENDING' },
          orderBy: { createdAt: 'asc' },
        }),
      ]);
      const connectorSummaries: OnboardingState['connectors'] = connectors.map(
        (connector) => {
          const latest = syncRuns.find(
            (run) => run.connectorConnectionId === connector.id,
          );
          return {
            name: sourceName[connector.source],
            state:
              connector.state === 'CONNECTED'
                ? 'CONNECTED'
                : connector.state === 'ERROR'
                  ? 'ERROR'
                  : connector.state === 'SYNCING'
                    ? 'SYNCING'
                    : 'DISCONNECTED',
            importedCount:
              feedbackBySource.find((item) => item.source === connector.source)?._count
                ._all ?? 0,
            skippedCount: latest?.skippedCount ?? 0,
            mapping: `${sourceName[connector.source]} reviews/comments → feedback inbox`,
            canRetry: latest?.status === 'FAILED',
          };
        },
      );
      return {
        currentStep: progress?.currentStep ?? 1,
        completedSteps: progress?.completedSteps ?? [],
        profile: {
          businessName: organization.name,
          organizationName: organization.name,
          slugPreview: organization.slug,
          industry: settings?.serviceCategory ?? '',
          website: settings?.website ?? '',
          timezone: settings?.timezone ?? organization.timezone,
        },
        tone: {
          brandVoice: settings?.brandVoice ?? 'Warm & professional',
          responseGuidelines: settings?.responseGuidelines ?? '',
          wordsToUse: settings?.wordsToUse ?? [],
          wordsToAvoid: settings?.wordsToAvoid ?? [],
          defaultSignOff: settings?.defaultSignOff ?? '',
          requireResponseApproval: settings?.requireResponseApproval ?? true,
        },
        connectors: connectorSummaries,
        locations: locations.map((location) => ({
          id: location.id,
          name: location.name,
          addressLine1: location.addressLine1 ?? '',
          addressLine2: location.addressLine2 ?? undefined,
          city: location.city ?? '',
          region: location.region ?? '',
          postalCode: location.postalCode ?? '',
          publicPhone: location.publicPhone ?? '',
          timezone: location.timezone,
        })),
        invites: invitations
          .filter((invitation) => invitation.role !== 'OWNER')
          .map((invitation) => ({
            email: invitation.email,
            role: inviteRoleLabel(invitation.role),
          })) as OnboardingState['invites'],
        defaultAlertNotifications: settings?.defaultAlertNotifications ?? true,
        importSummary: {
          importedCount: connectorSummaries.reduce(
            (total, item) => total + item.importedCount,
            0,
          ),
          mappedSources: connectorSummaries.filter((item) => item.importedCount > 0)
            .length,
          retryAvailable: connectorSummaries.some((item) => item.canRetry),
        },
        completedAt: progress?.completedAt?.toISOString() ?? null,
      };
    },
  );
}

async function mutateStep(
  step: number,
  permission: Parameters<typeof withTenantRepository>[1],
  input: unknown,
  schema: z.ZodType,
  operation: (
    repository: Parameters<typeof withTenantRepository>[2] extends (
      repository: infer R,
    ) => unknown
      ? R
      : never,
    values: unknown,
  ) => Promise<void>,
) {
  const auth = await authContext();
  const values = schema.parse(input);
  await withTenantRepository(auth, permission, async (repository) => {
    const progress = await repository.db.onboardingProgress.findUnique({
      where: { organizationId: repository.organizationId },
    });
    const completed = progress?.completedSteps ?? [];
    if (!completedThrough(completed, step - 1))
      throw new Error(`Complete step ${step - 1} before continuing.`);
    await operation(repository, values);
    const completedSteps = [...new Set([...completed, step])].sort((a, b) => a - b);
    const currentStep =
      [1, 2, 3, 4, 5, 6].find((candidate) => !completedSteps.includes(candidate)) ?? 6;
    await repository.db.onboardingProgress.upsert({
      where: { organizationId: repository.organizationId },
      create: { organizationId: repository.organizationId, currentStep, completedSteps },
      update: { currentStep, completedSteps },
    });
  });
  revalidatePath('/onboarding');
  return state(auth);
}

export async function getOnboardingState(): Promise<OnboardingState> {
  return state();
}

export async function saveBusiness(input: unknown) {
  return mutateStep(
    1,
    'settings:write',
    input,
    businessSchema,
    async ({ db, organizationId }, values) => {
      const data = values as z.infer<typeof businessSchema>;
      const desiredSlug = slugFor(data.organizationName);
      // RLS deliberately prevents checking another tenant's slug. Keep the public
      // portion readable while deriving a collision-free server-side suffix.
      await db.organization.update({
        where: { id: organizationId },
        data: {
          name: data.organizationName,
          slug: `${desiredSlug}-${organizationId}`,
          timezone: data.timezone,
        },
      });
      await db.organizationSettings.upsert({
        where: { organizationId },
        create: {
          organizationId,
          timezone: data.timezone,
          serviceCategory: data.industry,
          website: data.website,
        },
        update: {
          timezone: data.timezone,
          serviceCategory: data.industry,
          website: data.website,
        },
      });
    },
  );
}

export async function saveTone(input: unknown) {
  return mutateStep(
    4,
    'settings:write',
    input,
    toneSchema,
    async ({ db, organizationId }, values) => {
      const data = values as z.infer<typeof toneSchema>;
      await db.organizationSettings.update({ where: { organizationId }, data });
    },
  );
}

export async function saveConnectors(input: unknown) {
  const values = connectorSchema.parse(input);
  const auth = await authContext();
  await withTenantRepository(auth, 'connectors:write', async ({ db, organizationId }) => {
    const progress = await db.onboardingProgress.findUniqueOrThrow({
      where: { organizationId },
    });
    if (!completedThrough(progress.completedSteps, 2)) {
      throw new Error('Complete business and locations before connecting sources.');
    }
  });
  for (const name of values.connectors)
    await configureOnboardingDemoSource(auth, sourceMap[name]);
  return mutateStep(
    3,
    'connectors:write',
    values,
    connectorSchema,
    async () => undefined,
  );
}

export async function saveLocations(input: unknown) {
  return mutateStep(
    2,
    'locations:write',
    input,
    locationSchema,
    async ({ db, organizationId }, values) => {
      const locations = (values as z.infer<typeof locationSchema>).locations;
      const ids: string[] = [];
      for (const location of locations) {
        const data = {
          organizationId,
          name: location.name,
          addressLine1: location.addressLine1,
          addressLine2: location.addressLine2,
          city: location.city,
          region: location.region,
          postalCode: location.postalCode,
          publicPhone: location.publicPhone,
          timezone: location.timezone,
          isActive: true,
        };
        const saved = location.id
          ? await db.location.update({ where: { id: location.id }, data })
          : await db.location.create({ data });
        ids.push(saved.id);
      }
      await db.location.updateMany({
        where: { organizationId, id: { notIn: ids } },
        data: { isActive: false },
      });
    },
  );
}

export async function saveInvitations(input: unknown) {
  const pending: { email: string; invitationId: string; expiresAt: Date }[] = [];
  const result = await mutateStep(
    5,
    'team:write',
    input,
    invitationSchema,
    async ({ db, organizationId, userId }, values) => {
      const data = values as z.infer<typeof invitationSchema>;
      await db.organizationSettings.update({
        where: { organizationId },
        data: { defaultAlertNotifications: data.defaultAlertNotifications },
      });
      await Promise.all(
        DEFAULT_ALERT_RULES.map((rule) =>
          db.alertRule.upsert({
            where: { organizationId_name: { organizationId, name: rule.name } },
            create: {
              organizationId,
              ...rule,
              definition: JSON.parse(JSON.stringify(rule.definition)),
              ruleVersion: DEFAULT_ALERT_RULE_VERSION,
              enabled: true,
            },
            update: {
              severity: rule.severity,
              definition: JSON.parse(JSON.stringify(rule.definition)),
              ruleVersion: DEFAULT_ALERT_RULE_VERSION,
              enabled: true,
            },
          }),
        ),
      );
      for (const invite of data.invites) {
        const exists = await db.invitation.findFirst({
          where: { organizationId, email: invite.email, status: 'PENDING' },
        });
        if (!exists) {
          const invitation = await db.invitation.create({
            data: {
              organizationId,
              email: invite.email,
              role: membershipRoleForInvite(invite.role),
              inviterId: userId,
              expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
            },
          });
          pending.push({
            email: invite.email,
            invitationId: invitation.id,
            expiresAt: invitation.expiresAt,
          });
        }
      }
    },
  );
  for (const invitation of pending)
    await createInvitationCapability({
      id: invitation.invitationId,
      email: invitation.email,
      expiresAt: invitation.expiresAt,
    });
  return result;
}

export async function retryImport(input: unknown) {
  const auth = await authContext();
  const { source } = retrySchema.parse(input);
  await withTenantRepository(auth, 'connectors:write', async ({ db, organizationId }) => {
    const progress = await db.onboardingProgress.findUniqueOrThrow({
      where: { organizationId },
    });
    if (!completedThrough(progress.completedSteps, 5)) {
      throw new Error('Complete setup before retrying an import.');
    }
    const configured = await db.connectorConnection.findFirst({
      where: {
        organizationId,
        source: sourceMap[source],
        state: { in: ['CONNECTED', 'ERROR'] },
      },
      select: { id: true },
    });
    if (!configured) throw new Error('Configure this source before retrying its import.');
  });
  await syncOnboardingDemoSource(auth, sourceMap[source]);
  revalidatePath('/onboarding');
  return state(auth);
}

export async function launch() {
  const auth = await authContext();
  const sourcesToSync = await withTenantRepository(
    auth,
    'settings:write',
    async ({ db, organizationId }) => {
      const progress = await db.onboardingProgress.findUniqueOrThrow({
        where: { organizationId },
      });
      if (!completedThrough(progress.completedSteps, 5))
        throw new Error('Complete every setup step before launch.');
      const [locations, configuredSources, defaultRules] = await Promise.all([
        db.location.count({ where: { organizationId, isActive: true } }),
        db.connectorConnection.findMany({
          where: { organizationId },
          select: { source: true, state: true },
        }),
        db.alertRule.findMany({
          where: { organizationId },
          select: { name: true, severity: true, ruleVersion: true, enabled: true },
        }),
      ]);
      if (!locations || !hasCanonicalDefaultAlertRules(defaultRules))
        throw new Error(
          'An active location and every enabled default-v1 alert rule are required before launch.',
        );
      const configured = configuredSources
        .filter(
          (connection) =>
            connection.state === 'CONNECTED' || connection.state === 'ERROR',
        )
        .map((connection) => connection.source)
        .filter(
          (source): source is 'GOOGLE' | 'FACEBOOK' | 'YELP' =>
            source === 'GOOGLE' || source === 'FACEBOOK' || source === 'YELP',
        );
      if (!configured.length)
        throw new Error('Connect at least one source before importing feedback.');
      return configured;
    },
  );
  for (const source of sourcesToSync) await syncOnboardingDemoSource(auth, source);

  const organizationSlug = await withTenantRepository(
    auth,
    'settings:write',
    async ({ db, organizationId }) => {
      const [feedback, defaultRules, latestRuns] = await Promise.all([
        db.feedbackItem.count({ where: { organizationId } }),
        db.alertRule.findMany({
          where: { organizationId },
          select: { name: true, severity: true, ruleVersion: true, enabled: true },
        }),
        db.connectorSyncRun.findMany({ where: { organizationId } }),
      ]);
      if (
        !feedback ||
        !hasCanonicalDefaultAlertRules(defaultRules) ||
        !latestRuns.some((run) => run.status === 'SUCCEEDED')
      )
        throw new Error(
          'A successful feedback import and default-v1 alert rules are required.',
        );
      await db.onboardingProgress.update({
        where: { organizationId },
        data: {
          completedSteps: [1, 2, 3, 4, 5, 6],
          currentStep: 6,
          completedAt: new Date(),
        },
      });
      return (await db.organization.findUniqueOrThrow({ where: { id: organizationId } }))
        .slug;
    },
  );
  revalidatePath('/onboarding');
  redirect(`/app/${organizationSlug}/dashboard`);
}
