'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { getSessionContext } from '@/lib/auth/session';
import { withTenantRepository } from '@/server/db';
import { getAIProvider } from '@/server/providers/ai';
import {
  mapRequirements,
  parseJobDescription as parseJobDescriptionWithAI,
  type RequirementCategory,
} from '@/server/services/jd-parser';

/**
 * Discriminated union returned by every recruiting server action, mirroring the
 * {@link AuthServiceResult} convention so callers branch on `ok` without
 * try/catch for business outcomes. Authentication failures still throw (the
 * caller is expected to be signed in, matching the onboarding action pattern).
 */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; message: string };

const workLocationSchema = z.enum(['REMOTE', 'HYBRID', 'ONSITE']);
const employmentTypeSchema = z.enum([
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'INTERNSHIP',
  'TEMPORARY',
]);
const prioritySchema = z.enum(['REQUIRED', 'PREFERRED', 'NICE_TO_HAVE']);
const jobStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'CLOSED']);
const idSchema = z.string().uuid();

const REQUIREMENT_CATEGORIES = [
  'skills',
  'experience',
  'seniority',
  'domain',
  'education',
  'preferred',
] as const satisfies readonly RequirementCategory[];

const optionalString = z
  .string()
  .trim()
  .max(160)
  .optional()
  .transform((value) => (value ? value : undefined));

const createJobSchema = z.object({
  title: z.string().trim().min(2).max(160),
  department: optionalString,
  location: optionalString,
  workLocation: workLocationSchema.optional(),
  employmentType: employmentTypeSchema.optional(),
  descriptionRaw: z
    .string()
    .max(20_000)
    .optional()
    .transform((value) => (value ? value : undefined)),
});

const updateJobSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  department: optionalString,
  location: optionalString,
  workLocation: workLocationSchema.optional(),
  employmentType: employmentTypeSchema.optional(),
  descriptionRaw: z
    .string()
    .max(20_000)
    .optional()
    .transform((value) => (value ? value : undefined)),
});

const updateRequirementSchema = z.object({
  priority: prioritySchema.optional(),
  weight: z.number().min(0).max(100).optional(),
  requirementText: z.string().trim().min(2).max(500).optional(),
});

const addRequirementSchema = z.object({
  category: z.enum(REQUIREMENT_CATEGORIES),
  requirementText: z.string().trim().min(2).max(500),
  priority: prioritySchema.optional(),
  weight: z.number().min(0).max(100).optional(),
});

const weightsSchema = z
  .object({
    skills: z.number().min(0).max(1),
    experience: z.number().min(0).max(1),
    seniority: z.number().min(0).max(1),
    domain: z.number().min(0).max(1),
    education: z.number().min(0).max(1),
    preferred: z.number().min(0).max(1),
  })
  .refine(
    (weights) =>
      Math.abs(
        weights.skills +
          weights.experience +
          weights.seniority +
          weights.domain +
          weights.education +
          weights.preferred -
          1,
      ) < 0.001,
    { message: 'Category weights must total 1.00.' },
  );

async function authContext() {
  const context = await getSessionContext();
  if (!context) throw new Error('Authentication required.');
  return context;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function jobsPath(slug: string): string {
  return `/app/${slug}/jobs`;
}

function jobDetailPath(slug: string, jobId: string): string {
  return `/app/${slug}/jobs/${jobId}`;
}

/**
 * Bump a job's `scoringVersion` so existing matches become stale. A match is
 * considered stale when its own `scoringVersion` lags the job's (see
 * `getCandidateRanking`), so no destructive update of match rows is needed —
 * their last-computed scores stay visible until a recalculation supersedes them.
 */
async function bumpScoringVersion(
  db: Parameters<Parameters<typeof withTenantRepository>[2]>[0]['db'],
  jobId: string,
): Promise<void> {
  await db.job.update({
    where: { id: jobId },
    data: { scoringVersion: { increment: 1 } },
  });
}

/**
 * Create a job. When `descriptionRaw` is supplied, a JD parse is triggered in
 * the background (best-effort, non-blocking) so the action returns promptly.
 */
export async function createJob(
  input: unknown,
): Promise<ActionResult<{ jobId: string }>> {
  const auth = await authContext();
  const parsed = createJobSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Invalid job details.' };
  }

  try {
    const job = await withTenantRepository(
      auth,
      'jobs:write',
      async ({ db, organizationId }) =>
        db.job.create({
          data: {
            organizationId,
            title: parsed.data.title,
            department: parsed.data.department,
            location: parsed.data.location,
            workLocation: parsed.data.workLocation,
            employmentType: parsed.data.employmentType,
            descriptionRaw: parsed.data.descriptionRaw,
            status: 'DRAFT',
          },
        }),
    );

    revalidatePath(jobsPath(auth.organizationSlug));
    if (parsed.data.descriptionRaw) {
      void parseJobDescription(job.id).catch(() => undefined);
    }
    return { ok: true, data: { jobId: job.id } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Update editable job fields. Only supplied fields are written. */
export async function updateJob(
  jobId: string,
  input: unknown,
): Promise<ActionResult<{ jobId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(jobId);
  if (!id.success) return { ok: false, message: 'Invalid job ID.' };
  const parsed = updateJobSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Invalid job details.' };
  }

  try {
    await withTenantRepository(auth, 'jobs:write', async ({ db, organizationId }) => {
      const existing = await db.job.findFirst({
        where: { organizationId, id: id.data },
        select: { id: true },
      });
      if (!existing) throw new Error('Job not found.');
      await db.job.update({ where: { id: id.data }, data: parsed.data });
    });
    revalidatePath(jobsPath(auth.organizationSlug));
    revalidatePath(jobDetailPath(auth.organizationSlug, id.data));
    return { ok: true, data: { jobId: id.data } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/**
 * Parse a job's raw description with the AI provider and persist the extracted
 * requirements. Existing AI-extracted requirements are replaced; manually added
 * (custom) requirements are preserved. Bumps `scoringVersion` to mark existing
 * matches stale.
 */
export async function parseJobDescription(
  jobId: string,
): Promise<ActionResult<{ requirementCount: number }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(jobId);
  if (!id.success) return { ok: false, message: 'Invalid job ID.' };

  try {
    const descriptionRaw = await withTenantRepository(
      auth,
      'jobs:read',
      async ({ db, organizationId }) => {
        const job = await db.job.findFirst({
          where: { organizationId, id: id.data },
          select: { descriptionRaw: true },
        });
        if (!job) throw new Error('Job not found.');
        return job.descriptionRaw;
      },
    );

    if (!descriptionRaw) {
      return { ok: false, message: 'This job has no description to parse.' };
    }

    const aiProvider = getAIProvider();
    const parsed = await parseJobDescriptionWithAI(aiProvider, descriptionRaw);
    const mapped = mapRequirements(parsed);

    const requirementCount = await withTenantRepository(
      auth,
      'jobs:write',
      async ({ db, organizationId }) => {
        await db.jobRequirement.deleteMany({
          where: { organizationId, jobId: id.data, isCustom: false },
        });
        if (mapped.length > 0) {
          await db.jobRequirement.createMany({
            data: mapped.map((requirement, index) => ({
              organizationId,
              jobId: id.data,
              category: requirement.category,
              requirementText: requirement.requirementText,
              priority: requirement.priority,
              isCustom: false,
              extractedByAI: true,
              sortOrder: index,
            })),
          });
        }
        await bumpScoringVersion(db, id.data);
        return mapped.length;
      },
    );

    revalidatePath(jobDetailPath(auth.organizationSlug, id.data));
    return { ok: true, data: { requirementCount } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Update a requirement's priority, weight, and/or text. Marks matches stale. */
export async function updateRequirement(
  requirementId: string,
  input: unknown,
): Promise<ActionResult<{ requirementId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(requirementId);
  if (!id.success) return { ok: false, message: 'Invalid requirement ID.' };
  const parsed = updateRequirementSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Invalid requirement.' };
  }

  try {
    await withTenantRepository(auth, 'jobs:write', async ({ db, organizationId }) => {
      const requirement = await db.jobRequirement.findFirst({
        where: { organizationId, id: id.data },
        select: { id: true, jobId: true },
      });
      if (!requirement) throw new Error('Requirement not found.');
      await db.jobRequirement.update({
        where: { id: requirement.id },
        data: {
          ...(parsed.data.priority && { priority: parsed.data.priority }),
          ...(parsed.data.weight !== undefined && { weight: parsed.data.weight }),
          ...(parsed.data.requirementText && {
            requirementText: parsed.data.requirementText,
          }),
        },
      });
      await bumpScoringVersion(db, requirement.jobId);
    });
    revalidatePath(jobsPath(auth.organizationSlug));
    return { ok: true, data: { requirementId: id.data } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Add a custom (recruiter-authored) requirement to a job. Marks matches stale. */
export async function addRequirement(
  jobId: string,
  input: unknown,
): Promise<ActionResult<{ requirementId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(jobId);
  if (!id.success) return { ok: false, message: 'Invalid job ID.' };
  const parsed = addRequirementSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Invalid requirement.' };
  }

  try {
    const requirement = await withTenantRepository(
      auth,
      'jobs:write',
      async ({ db, organizationId }) => {
        const job = await db.job.findFirst({
          where: { organizationId, id: id.data },
          select: { id: true },
        });
        if (!job) throw new Error('Job not found.');

        const maxSortOrder = await db.jobRequirement.aggregate({
          where: { organizationId, jobId: id.data },
          _max: { sortOrder: true },
        });
        const nextSortOrder = (maxSortOrder._max.sortOrder ?? -1) + 1;

        const created = await db.jobRequirement.create({
          data: {
            organizationId,
            jobId: id.data,
            category: parsed.data.category,
            requirementText: parsed.data.requirementText,
            priority: parsed.data.priority ?? 'REQUIRED',
            weight: parsed.data.weight ?? 1.0,
            isCustom: true,
            extractedByAI: false,
            sortOrder: nextSortOrder,
          },
        });
        await bumpScoringVersion(db, id.data);
        return created;
      },
    );
    revalidatePath(jobDetailPath(auth.organizationSlug, id.data));
    return { ok: true, data: { requirementId: requirement.id } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Delete a requirement. Cascades to its requirement matches; marks matches stale. */
export async function deleteRequirement(
  requirementId: string,
): Promise<ActionResult<{ requirementId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(requirementId);
  if (!id.success) return { ok: false, message: 'Invalid requirement ID.' };

  try {
    await withTenantRepository(auth, 'jobs:write', async ({ db, organizationId }) => {
      const requirement = await db.jobRequirement.findFirst({
        where: { organizationId, id: id.data },
        select: { id: true, jobId: true },
      });
      if (!requirement) throw new Error('Requirement not found.');
      await db.jobRequirement.delete({ where: { id: requirement.id } });
      await bumpScoringVersion(db, requirement.jobId);
    });
    revalidatePath(jobsPath(auth.organizationSlug));
    return { ok: true, data: { requirementId: id.data } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/**
 * Update a job's per-category scoring weights. The weights must total 1.00.
 * Bumps `scoringVersion` so existing matches become stale and need recalculation.
 */
export async function updateWeights(
  jobId: string,
  input: unknown,
): Promise<ActionResult<{ jobId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(jobId);
  if (!id.success) return { ok: false, message: 'Invalid job ID.' };
  const parsed = weightsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Invalid weights.' };
  }

  try {
    await withTenantRepository(auth, 'jobs:write', async ({ db, organizationId }) => {
      const job = await db.job.findFirst({
        where: { organizationId, id: id.data },
        select: { id: true },
      });
      if (!job) throw new Error('Job not found.');
      await db.job.update({
        where: { id: id.data },
        data: { categoryWeights: parsed.data as unknown as never },
      });
      await bumpScoringVersion(db, id.data);
    });
    revalidatePath(jobDetailPath(auth.organizationSlug, id.data));
    return { ok: true, data: { jobId: id.data } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Transition a job between draft, active, and closed. */
export async function setJobStatus(
  jobId: string,
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED',
): Promise<ActionResult<{ jobId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(jobId);
  if (!id.success) return { ok: false, message: 'Invalid job ID.' };
  const parsed = jobStatusSchema.safeParse(status);
  if (!parsed.success) return { ok: false, message: 'Invalid status.' };

  try {
    await withTenantRepository(auth, 'jobs:write', async ({ db, organizationId }) => {
      const job = await db.job.findFirst({
        where: { organizationId, id: id.data },
        select: { id: true },
      });
      if (!job) throw new Error('Job not found.');
      await db.job.update({ where: { id: id.data }, data: { status: parsed.data } });
    });
    revalidatePath(jobsPath(auth.organizationSlug));
    revalidatePath(jobDetailPath(auth.organizationSlug, id.data));
    return { ok: true, data: { jobId: id.data } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}
