'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import type { OnboardingState } from '@/lib/onboarding/types';
import { getSessionContext } from '@/lib/auth/session';
import { withTenantRepository } from '@/server/db';

const industries = [
  'Technology',
  'Finance',
  'Healthcare',
  'Retail',
  'Manufacturing',
  'Consulting',
  'Education',
  'Other',
] as const;
const workLocations = ['REMOTE', 'HYBRID', 'ONSITE'] as const;
const employmentTypes = [
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'INTERNSHIP',
  'TEMPORARY',
] as const;

const companyProfileSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  website: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => (value ? value : null))
    .pipe(z.url().nullable()),
  industry: z.enum(industries),
});

const optionalString = z
  .string()
  .trim()
  .max(160)
  .optional()
  .transform((value) => (value ? value : undefined));

const jobSchema = z.object({
  jobTitle: z.string().trim().min(2).max(160),
  jobDepartment: optionalString,
  jobLocation: optionalString,
  jobWorkLocation: z.enum(workLocations),
  jobEmploymentType: z.enum(employmentTypes),
  jobDescription: z
    .string()
    .trim()
    .max(20_000)
    .optional()
    .transform((value) => (value ? value : undefined)),
});

/** Lowercase, hyphenated, alphanumeric-only slug derived from a company name. */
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

/** First recruiting step that has not yet been completed (capped at step 3). */
function progressAfter(completed: number[]): {
  currentStep: number;
  completedSteps: number[];
} {
  const completedSteps = [...new Set(completed)].sort((a, b) => a - b);
  const currentStep = [1, 2, 3].find((step) => !completedSteps.includes(step)) ?? 3;
  return { currentStep, completedSteps };
}

async function state(
  auth?: Awaited<ReturnType<typeof authContext>>,
): Promise<OnboardingState> {
  const resolvedAuth = auth ?? (await authContext());
  return withTenantRepository(
    resolvedAuth,
    'workspace:read',
    async ({ db, organizationId }) => {
      const [organization, progress, latestJob] = await Promise.all([
        db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
        db.onboardingProgress.findUnique({ where: { organizationId } }),
        db.job.findFirst({
          where: { organizationId },
          orderBy: { createdAt: 'desc' },
        }),
      ]);
      const step = progress?.currentStep ?? 1;
      const hasJob = Boolean(latestJob);
      return {
        step,
        companyName: organization.name,
        website: organization.website ?? '',
        industry: organization.industry ?? '',
        jobTitle: latestJob?.title ?? '',
        jobDepartment: latestJob?.department ?? '',
        jobLocation: latestJob?.location ?? '',
        jobWorkLocation: latestJob?.workLocation ?? 'ONSITE',
        jobEmploymentType: latestJob?.employmentType ?? 'FULL_TIME',
        jobDescription: latestJob?.descriptionRaw ?? '',
        // A user who reached the launch step without creating a job chose to skip.
        skipJobCreation: !hasJob && step >= 3,
        organizationSlug: organization.slug,
        jobId: latestJob?.id ?? null,
      };
    },
  );
}

export async function getOnboardingState(): Promise<OnboardingState> {
  return state();
}

/** Step 1 — persist the organization profile and advance to job creation. */
export async function saveCompanyProfile(
  input: unknown,
): Promise<OnboardingState> {
  const auth = await authContext();
  const data = companyProfileSchema.parse(input);
  await withTenantRepository(
    auth,
    'settings:write',
    async ({ db, organizationId }) => {
      const desiredSlug = slugFor(data.companyName);
      // RLS deliberately prevents checking another tenant's slug, so a
      // collision-free server-side suffix keeps the public portion readable.
      await db.organization.update({
        where: { id: organizationId },
        data: {
          name: data.companyName,
          slug: `${desiredSlug}-${organizationId}`,
          website: data.website,
          industry: data.industry,
        },
      });
      const progress = await db.onboardingProgress.findUnique({
        where: { organizationId },
      });
      const next = progressAfter([...(progress?.completedSteps ?? []), 1]);
      await db.onboardingProgress.upsert({
        where: { organizationId },
        create: {
          organizationId,
          currentStep: next.currentStep,
          completedSteps: next.completedSteps,
        },
        update: {
          currentStep: next.currentStep,
          completedSteps: next.completedSteps,
        },
      });
    },
  );
  revalidatePath('/onboarding');
  return state(auth);
}

/** Step 2 — create the first job and advance to the launch summary. */
export async function saveJob(input: unknown): Promise<OnboardingState> {
  const auth = await authContext();
  const data = jobSchema.parse(input);
  await withTenantRepository(auth, 'jobs:write', async ({ db, organizationId }) => {
    const progress = await db.onboardingProgress.findUnique({
      where: { organizationId },
    });
    const completed = progress?.completedSteps ?? [];
    if (!completed.includes(1))
      throw new Error('Complete your company profile before posting a job.');
    await db.job.create({
      data: {
        organizationId,
        title: data.jobTitle,
        department: data.jobDepartment,
        location: data.jobLocation,
        workLocation: data.jobWorkLocation,
        employmentType: data.jobEmploymentType,
        descriptionRaw: data.jobDescription,
        status: 'DRAFT',
      },
    });
    const next = progressAfter([...completed, 2]);
    await db.onboardingProgress.upsert({
      where: { organizationId },
      create: {
        organizationId,
        currentStep: next.currentStep,
        completedSteps: next.completedSteps,
        completedAt: new Date(),
      },
      update: {
        currentStep: next.currentStep,
        completedSteps: next.completedSteps,
        completedAt: new Date(),
      },
    });
  });
  revalidatePath('/onboarding');
  return state(auth);
}

/** Step 2 — skip job creation and advance to the launch summary. */
export async function skipJobCreation(): Promise<OnboardingState> {
  const auth = await authContext();
  await withTenantRepository(
    auth,
    'settings:write',
    async ({ db, organizationId }) => {
      const progress = await db.onboardingProgress.findUnique({
        where: { organizationId },
      });
      const completed = progress?.completedSteps ?? [];
      if (!completed.includes(1))
        throw new Error('Complete your company profile before continuing.');
      const next = progressAfter([...completed, 2]);
      await db.onboardingProgress.upsert({
        where: { organizationId },
        create: {
          organizationId,
          currentStep: next.currentStep,
          completedSteps: next.completedSteps,
          completedAt: new Date(),
        },
        update: {
          currentStep: next.currentStep,
          completedSteps: next.completedSteps,
          completedAt: new Date(),
        },
      });
    },
  );
  revalidatePath('/onboarding');
  return state(auth);
}
