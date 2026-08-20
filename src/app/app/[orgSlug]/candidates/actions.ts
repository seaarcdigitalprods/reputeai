'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { getSessionContext } from '@/lib/auth/session';
import { withTenantRepository } from '@/server/db';
import type { Prisma } from '@/generated/prisma/client';
import { getAIProvider } from '@/server/providers/ai';
import { getStorageProvider } from '@/server/providers/storage';
import {
  scoreCandidate,
  type CandidateScoreResult,
  type RequirementScore,
  type ScoringWeights,
} from '@/server/domain/candidate-scoring';
import { normalizeSkill } from '@/server/domain/skill-normalizer';
import {
  evaluateAllRequirements,
  type CandidateProfile,
  type RequirementEvaluation,
  type RequirementPriority,
} from '@/server/services/requirement-evaluator';
import {
  parseResumeFromText,
  type ParsedResume,
} from '@/server/services/resume-parser';
import { extractResumeText } from '@/server/services/resume-text-extractor';

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; message: string };

const idSchema = z.string().uuid();
const candidateStatusSchema = z.enum(['NEW', 'REVIEWED', 'SHORTLISTED']);
const noteBodySchema = z.string().trim().min(1).max(5_000);
const shortlistNameSchema = z.string().trim().min(2).max(120);
const candidateIdsSchema = z.array(z.string().uuid()).max(50).optional();

type CandidateWithRelations = Prisma.CandidateGetPayload<{
  include: {
    experience: { orderBy: { sortOrder: 'asc' } };
    education: true;
    skillsList: true;
    certifications: true;
  };
}>;

type JobRequirementRow = {
  id: string;
  category: string;
  requirementText: string;
  priority: RequirementPriority;
};

async function authContext() {
  const context = await getSessionContext();
  if (!context) throw new Error('Authentication required.');
  return context;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function candidateDetailPath(slug: string, candidateId: string): string {
  return `/app/${slug}/candidates/${candidateId}`;
}

function jobCandidatesPath(slug: string, jobId: string): string {
  return `/app/${slug}/jobs/${jobId}/candidates`;
}

function jobDetailPath(slug: string, jobId: string): string {
  return `/app/${slug}/jobs/${jobId}`;
}

/** Resolve a job's stored category weights into a partial override for the scorer. */
function resolveWeights(stored: unknown): Partial<ScoringWeights> {
  if (!stored || typeof stored !== 'object') return {};
  const raw = stored as Record<string, unknown>;
  const partial: Partial<ScoringWeights> = {};
  for (const key of [
    'skills',
    'experience',
    'seniority',
    'domain',
    'education',
    'preferred',
  ] as const) {
    if (typeof raw[key] === 'number') partial[key] = raw[key] as number;
  }
  return partial;
}

/** Build the evaluator-facing profile from a parsed candidate and its child rows. */
function buildCandidateProfile(candidate: CandidateWithRelations): CandidateProfile {
  const parsed = (candidate.parsedProfile ?? null) as ParsedResume | null;
  return {
    fullName: candidate.fullName ?? undefined,
    currentTitle: candidate.currentTitle ?? undefined,
    currentEmployer: candidate.currentEmployer ?? undefined,
    yearsOfExperience: candidate.yearsOfExperience ?? undefined,
    skills: candidate.skills,
    experience: candidate.experience.map((role) => ({
      company: role.company,
      title: role.title,
      startDate: role.startDate ?? undefined,
      endDate: role.endDate ?? undefined,
      responsibilities: role.responsibilities,
      technologies: role.technologies,
      achievements: role.achievements,
    })),
    education: candidate.education.map((entry) => ({
      institution: entry.institution,
      degree: entry.degree ?? undefined,
      field: entry.field ?? undefined,
    })),
    certifications: candidate.certifications.map((certification) => ({
      name: certification.name,
      issuer: certification.issuer ?? undefined,
      date: certification.dateObtained ?? undefined,
    })),
    leadershipRoles: parsed?.leadership_roles,
    projects: parsed?.projects,
  };
}

/** Convert an AI evaluation (snake_case) into the scorer's RequirementScore. */
function toRequirementScore(
  requirement: JobRequirementRow,
  evaluation: RequirementEvaluation | undefined,
): RequirementScore {
  if (!evaluation) {
    return {
      requirementId: requirement.id,
      requirementText: requirement.requirementText,
      category: requirement.category,
      priority: requirement.priority,
      matchStatus: 'NOT_FOUND',
      score: 0,
      confidence: 0,
      evidence: '',
      evidenceSource: '',
      explanation: '',
    };
  }
  return {
    requirementId: requirement.id,
    requirementText: requirement.requirementText,
    category: requirement.category,
    priority: requirement.priority,
    matchStatus: evaluation.match_status,
    score: evaluation.score,
    confidence: evaluation.confidence,
    evidence: evaluation.evidence ?? '',
    evidenceSource: evaluation.evidence_source ?? '',
    explanation: evaluation.explanation ?? '',
  };
}

type ScoredCandidate = {
  candidateId: string;
  score: CandidateScoreResult;
  evaluations: Map<string, RequirementEvaluation>;
};

/** Run the AI evaluator + scoring engine for one candidate against a job's requirements. */
async function evaluateCandidate(
  aiProvider: ReturnType<typeof getAIProvider>,
  requirements: JobRequirementRow[],
  candidate: CandidateWithRelations,
  weights: Partial<ScoringWeights>,
): Promise<ScoredCandidate> {
  const profile = buildCandidateProfile(candidate);
  const evaluations = await evaluateAllRequirements(aiProvider, requirements, profile);
  const requirementScores = new Map(
    requirements.map((requirement) => [
      requirement.id,
      toRequirementScore(requirement, evaluations.get(requirement.id)),
    ]),
  );
  const score = scoreCandidate(requirements, requirementScores, weights);
  return { candidateId: candidate.id, score, evaluations };
}

/** Persist (upsert) a candidate/job match and its requirement matches. */
async function persistMatch(
  db: Prisma.TransactionClient,
  organizationId: string,
  jobId: string,
  scoringVersion: number,
  weights: Partial<ScoringWeights>,
  requirements: JobRequirementRow[],
  result: ScoredCandidate,
): Promise<void> {
  const categoryScores = new Map(
    result.score.categories.map((category) => [category.category, category.score]),
  );
  const matchData = {
    overallScore: result.score.overall,
    skillsScore: categoryScores.get('skills') ?? null,
    experienceScore: categoryScores.get('experience') ?? null,
    seniorityScore: categoryScores.get('seniority') ?? null,
    domainScore: categoryScores.get('domain') ?? null,
    educationScore: categoryScores.get('education') ?? null,
    preferredScore: categoryScores.get('preferred') ?? null,
    matchLabel: result.score.label,
    matchSummary: result.score.summary,
    scoringVersion,
    weightsUsed: weights as unknown as Prisma.InputJsonValue,
    areasToClarify: result.score.areasToClarify,
  };

  const existing = await db.candidateJobMatch.findFirst({
    where: { organizationId, jobId, candidateId: result.candidateId },
    select: { id: true },
  });

  let matchId: string;
  if (existing) {
    await db.candidateJobMatch.update({
      where: { id: existing.id },
      data: matchData,
    });
    await db.requirementMatch.deleteMany({
      where: { organizationId, candidateJobMatchId: existing.id },
    });
    matchId = existing.id;
  } else {
    const created = await db.candidateJobMatch.create({
      data: {
        organizationId,
        candidateId: result.candidateId,
        jobId,
        status: 'NEW',
        ...matchData,
      },
    });
    matchId = created.id;
  }

  await db.requirementMatch.createMany({
    data: requirements.map((requirement) => {
      const evaluation = result.evaluations.get(requirement.id);
      return {
        organizationId,
        candidateJobMatchId: matchId,
        requirementId: requirement.id,
        matchStatus: evaluation?.match_status ?? 'NOT_FOUND',
        score: evaluation?.score ?? 0,
        confidence: evaluation?.confidence ?? 0,
        evidence: evaluation?.evidence ?? null,
        evidenceSource: evaluation?.evidence_source ?? null,
        explanation: evaluation?.explanation ?? null,
      };
    }),
  });
}

type ScoringSelection = { allParsed: true } | { ids: string[] };

/**
 * Shared scoring pipeline. Loads the job, requirements, candidate(s), and
 * existing matches; selects candidates needing a (re)score; evaluates and
 * scores each; then persists all matches in a single transaction.
 */
async function runScoring(
  auth: Awaited<ReturnType<typeof authContext>>,
  jobId: string,
  selection: ScoringSelection,
  force: boolean,
): Promise<number> {
  const { job, requirements, candidates, existingMatches } =
    await withTenantRepository(
      auth,
      'candidates:score',
      async ({ db, organizationId }) => {
        const job = await db.job.findFirst({ where: { organizationId, id: jobId } });
        if (!job) throw new Error('Job not found.');

        const requirements = await db.jobRequirement.findMany({
          where: { organizationId, jobId },
          orderBy: { sortOrder: 'asc' },
        });
        if (requirements.length === 0) {
          throw new Error('Add requirements before scoring candidates.');
        }

        const candidateWhere: Prisma.CandidateWhereInput =
          'ids' in selection
            ? { organizationId, id: { in: selection.ids } }
            : { organizationId, parseStatus: 'COMPLETED' };

        const candidates = await db.candidate.findMany({
          where: candidateWhere,
          include: {
            experience: { orderBy: { sortOrder: 'asc' } },
            education: true,
            skillsList: true,
            certifications: true,
          },
        });
        if (candidates.length === 0) {
          throw new Error('No candidates available to score.');
        }

        const existingMatches = await db.candidateJobMatch.findMany({
          where: { organizationId, jobId },
          select: { candidateId: true, scoringVersion: true, overallScore: true },
        });
        return { job, requirements, candidates, existingMatches };
      },
    );

  const requirementRows: JobRequirementRow[] = requirements.map((requirement) => ({
    id: requirement.id,
    category: requirement.category,
    requirementText: requirement.requirementText,
    priority: requirement.priority,
  }));

  const currentVersion = job.scoringVersion;
  const weights = resolveWeights(job.categoryWeights);
  const aiProvider = getAIProvider();

  const matchByCandidate = new Map(
    existingMatches.map((match) => [match.candidateId, match]),
  );
  const toScore = force
    ? candidates
    : candidates.filter((candidate) => {
        const match = matchByCandidate.get(candidate.id);
        return (
          !match ||
          match.scoringVersion < currentVersion ||
          match.overallScore === null
        );
      });

  const results: ScoredCandidate[] = [];
  for (const candidate of toScore) {
    results.push(
      await evaluateCandidate(aiProvider, requirementRows, candidate, weights),
    );
  }

  if (results.length > 0) {
    await withTenantRepository(
      auth,
      'candidates:score',
      async ({ db, organizationId }) => {
        for (const result of results) {
          await persistMatch(
            db,
            organizationId,
            jobId,
            currentVersion,
            weights,
            requirementRows,
            result,
          );
        }
      },
    );
  }

  return results.length;
}

/**
 * Parse a candidate's resume: download the stored file, extract text, run the AI
 * parser, then populate the candidate profile and normalized child tables
 * (experience, education, skills, certifications). The candidate and document
 * `parseStatus` fields track progress; on failure both are marked `FAILED`.
 */
export async function parseCandidate(
  candidateId: string,
): Promise<ActionResult<{ candidateId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(candidateId);
  if (!id.success) return { ok: false, message: 'Invalid candidate ID.' };

  try {
    const document = await withTenantRepository(
      auth,
      'candidates:read',
      async ({ db, organizationId }) => {
        const candidate = await db.candidate.findFirst({
          where: { organizationId, id: id.data },
          select: { id: true },
        });
        if (!candidate) throw new Error('Candidate not found.');
        return db.candidateDocument.findFirst({
          where: { organizationId, candidateId: id.data },
          orderBy: { createdAt: 'asc' },
        });
      },
    );

    if (!document) {
      return { ok: false, message: 'No resume document found for this candidate.' };
    }

    await withTenantRepository(auth, 'candidates:write', async ({ db }) => {
      await db.candidate.update({
        where: { id: id.data },
        data: { parseStatus: 'EXTRACTING', parseError: null },
      });
      await db.candidateDocument.update({
        where: { id: document.id },
        data: { parseStatus: 'EXTRACTING', parseError: null },
      });
    });

    const storage = getStorageProvider();
    const signedUrl = await storage.getSignedUrl(document.fileKey);
    const response = await fetch(signedUrl);
    if (!response.ok) throw new Error('Failed to download the resume file.');
    const buffer = Buffer.from(await response.arrayBuffer());
    const text = await extractResumeText(buffer, document.fileType);

    const aiProvider = getAIProvider();
    const parsed = await parseResumeFromText(aiProvider, text);

    await withTenantRepository(
      auth,
      'candidates:write',
      async ({ db, organizationId }) => {
        await db.candidate.update({
          where: { id: id.data },
          data: {
            fullName: parsed.full_name ?? null,
            email: parsed.email ?? null,
            phone: parsed.phone ?? null,
            location: parsed.location ?? null,
            linkedinUrl: parsed.linkedin_url ?? null,
            currentTitle: parsed.current_title ?? null,
            currentEmployer: parsed.current_employer ?? null,
            yearsOfExperience: parsed.years_of_experience ?? null,
            skills: parsed.skills ?? [],
            parsedProfile: parsed as unknown as Prisma.InputJsonValue,
            resumeFileKey: document.fileKey,
            parseStatus: 'COMPLETED',
            parseError: null,
          },
        });

        await db.candidateExperience.deleteMany({
          where: { organizationId, candidateId: id.data },
        });
        await db.candidateEducation.deleteMany({
          where: { organizationId, candidateId: id.data },
        });
        await db.candidateSkill.deleteMany({
          where: { organizationId, candidateId: id.data },
        });
        await db.candidateCertification.deleteMany({
          where: { organizationId, candidateId: id.data },
        });

        if (parsed.experience?.length) {
          await db.candidateExperience.createMany({
            data: parsed.experience.map((role, index) => ({
              organizationId,
              candidateId: id.data,
              company: role.company,
              title: role.title,
              startDate: role.start_date ?? null,
              endDate: role.end_date ?? null,
              responsibilities: role.responsibilities ?? [],
              technologies: role.technologies ?? [],
              achievements: role.achievements ?? [],
              sortOrder: index,
            })),
          });
        }
        if (parsed.education?.length) {
          await db.candidateEducation.createMany({
            data: parsed.education.map((entry, index) => ({
              organizationId,
              candidateId: id.data,
              institution: entry.institution,
              degree: entry.degree ?? null,
              field: entry.field ?? null,
              startDate: entry.start_date ?? null,
              endDate: entry.end_date ?? null,
              sortOrder: index,
            })),
          });
        }
        if (parsed.skills?.length) {
          await db.candidateSkill.createMany({
            data: parsed.skills.map((skill) => ({
              organizationId,
              candidateId: id.data,
              skillName: skill,
              normalizedSkill: normalizeSkill(skill),
              sourceContext: 'skills_list',
            })),
          });
        }
        if (parsed.certifications?.length) {
          await db.candidateCertification.createMany({
            data: parsed.certifications.map((certification) => ({
              organizationId,
              candidateId: id.data,
              name: certification.name,
              issuer: certification.issuer ?? null,
              dateObtained: certification.date ?? null,
            })),
          });
        }

        await db.candidateDocument.update({
          where: { id: document.id },
          data: { extractedText: text, parseStatus: 'COMPLETED', parseError: null },
        });
      },
    );

    revalidatePath(candidateDetailPath(auth.organizationSlug, id.data));
    revalidatePath(`/app/${auth.organizationSlug}/candidates`);
    return { ok: true, data: { candidateId: id.data } };
  } catch (error) {
    const message = errorMessage(error);
    try {
      await withTenantRepository(auth, 'candidates:write', async ({ db }) => {
        await db.candidate.update({
          where: { id: id.data },
          data: { parseStatus: 'FAILED', parseError: message },
        });
        await db.candidateDocument.updateMany({
          where: { candidateId: id.data },
          data: { parseStatus: 'FAILED', parseError: message },
        });
      });
    } catch {
      /* best-effort status update; the error is already surfaced to the caller */
    }
    return { ok: false, message };
  }
}

/**
 * Score every parsed candidate for a job that lacks a current-scored match
 * (no match, `overallScore` null, or `scoringVersion` behind the job's). Each
 * requirement is AI-evaluated per candidate, then the scoring engine
 * aggregates category and overall scores. Returns the count of scored candidates.
 */
export async function scoreCandidates(
  jobId: string,
): Promise<ActionResult<{ scored: number }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(jobId);
  if (!id.success) return { ok: false, message: 'Invalid job ID.' };

  try {
    const scored = await runScoring(auth, id.data, { allParsed: true }, false);
    revalidatePath(jobCandidatesPath(auth.organizationSlug, id.data));
    revalidatePath(jobDetailPath(auth.organizationSlug, id.data));
    revalidatePath(`/app/${auth.organizationSlug}/dashboard`);
    return { ok: true, data: { scored } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Recalculate a single candidate's score against a job (forced, ignoring staleness). */
export async function recalcCandidate(
  jobId: string,
  candidateId: string,
): Promise<ActionResult<{ candidateId: string }>> {
  const auth = await authContext();
  const jobIdParsed = idSchema.safeParse(jobId);
  const candidateIdParsed = idSchema.safeParse(candidateId);
  if (!jobIdParsed.success) return { ok: false, message: 'Invalid job ID.' };
  if (!candidateIdParsed.success) return { ok: false, message: 'Invalid candidate ID.' };

  try {
    await runScoring(
      auth,
      jobIdParsed.data,
      { ids: [candidateIdParsed.data] },
      true,
    );
    revalidatePath(jobCandidatesPath(auth.organizationSlug, jobIdParsed.data));
    revalidatePath(
      candidateDetailPath(auth.organizationSlug, candidateIdParsed.data),
    );
    return { ok: true, data: { candidateId: candidateIdParsed.data } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/**
 * Update a candidate's review status. The `NEW`/`REVIEWED`/`SHORTLISTED` values
 * live on `CandidateJobMatch.status` (per job); without a job context this
 * updates every match for the candidate, reflecting their overall review state.
 */
export async function updateCandidateStatus(
  candidateId: string,
  status: 'NEW' | 'REVIEWED' | 'SHORTLISTED',
): Promise<ActionResult<{ candidateId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(candidateId);
  if (!id.success) return { ok: false, message: 'Invalid candidate ID.' };
  const parsed = candidateStatusSchema.safeParse(status);
  if (!parsed.success) return { ok: false, message: 'Invalid status.' };

  try {
    await withTenantRepository(
      auth,
      'candidates:write',
      async ({ db, organizationId }) => {
        const candidate = await db.candidate.findFirst({
          where: { organizationId, id: id.data },
          select: { id: true },
        });
        if (!candidate) throw new Error('Candidate not found.');
        await db.candidateJobMatch.updateMany({
          where: { organizationId, candidateId: id.data },
          data: { status: parsed.data },
        });
      },
    );
    revalidatePath(candidateDetailPath(auth.organizationSlug, id.data));
    return { ok: true, data: { candidateId: id.data } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Add a recruiter note to a candidate, authored by the current membership. */
export async function addCandidateNote(
  candidateId: string,
  body: unknown,
): Promise<ActionResult<{ noteId: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(candidateId);
  if (!id.success) return { ok: false, message: 'Invalid candidate ID.' };
  const parsed = noteBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Note cannot be empty.',
    };
  }

  try {
    const note = await withTenantRepository(
      auth,
      'candidates:write',
      async ({ db, organizationId, membershipId }) => {
        const candidate = await db.candidate.findFirst({
          where: { organizationId, id: id.data },
          select: { id: true },
        });
        if (!candidate) throw new Error('Candidate not found.');
        return db.candidateNote.create({
          data: {
            organizationId,
            candidateId: id.data,
            authorMembershipId: membershipId,
            body: parsed.data,
          },
        });
      },
    );
    revalidatePath(candidateDetailPath(auth.organizationSlug, id.data));
    return { ok: true, data: { noteId: note.id } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Create a shortlist for a job, optionally seeded with candidates. */
export async function createShortlist(
  jobId: string,
  name: unknown,
  candidateIds?: unknown,
): Promise<ActionResult<{ shortlistId: string }>> {
  const auth = await authContext();
  const jobIdParsed = idSchema.safeParse(jobId);
  if (!jobIdParsed.success) return { ok: false, message: 'Invalid job ID.' };
  const nameParsed = shortlistNameSchema.safeParse(name);
  if (!nameParsed.success) {
    return {
      ok: false,
      message: nameParsed.error.issues[0]?.message ?? 'Invalid name.',
    };
  }
  const idsParsed = candidateIdsSchema.safeParse(candidateIds);
  if (!idsParsed.success) {
    return { ok: false, message: 'Invalid candidate selection.' };
  }

  try {
    const shortlist = await withTenantRepository(
      auth,
      'shortlists:write',
      async ({ db, organizationId }) => {
        const job = await db.job.findFirst({
          where: { organizationId, id: jobIdParsed.data },
          select: { id: true },
        });
        if (!job) throw new Error('Job not found.');

        const created = await db.shortlist.create({
          data: {
            organizationId,
            jobId: jobIdParsed.data,
            name: nameParsed.data,
          },
        });

        if (idsParsed.data?.length) {
          await db.shortlistCandidate.createMany({
            data: idsParsed.data.map((candidateId) => ({
              organizationId,
              shortlistId: created.id,
              candidateId,
            })),
            skipDuplicates: true,
          });
        }
        return created;
      },
    );
    revalidatePath(jobDetailPath(auth.organizationSlug, jobIdParsed.data));
    revalidatePath(jobCandidatesPath(auth.organizationSlug, jobIdParsed.data));
    return { ok: true, data: { shortlistId: shortlist.id } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Add a candidate to a shortlist (idempotent via the composite unique key). */
export async function addToShortlist(
  shortlistId: string,
  candidateId: string,
): Promise<ActionResult<{ shortlistId: string; candidateId: string }>> {
  const auth = await authContext();
  const shortlistIdParsed = idSchema.safeParse(shortlistId);
  const candidateIdParsed = idSchema.safeParse(candidateId);
  if (!shortlistIdParsed.success) return { ok: false, message: 'Invalid shortlist ID.' };
  if (!candidateIdParsed.success) return { ok: false, message: 'Invalid candidate ID.' };

  try {
    await withTenantRepository(
      auth,
      'shortlists:write',
      async ({ db, organizationId }) => {
        const shortlist = await db.shortlist.findFirst({
          where: { organizationId, id: shortlistIdParsed.data },
          select: { id: true },
        });
        if (!shortlist) throw new Error('Shortlist not found.');
        await db.shortlistCandidate.upsert({
          where: {
            organizationId_shortlistId_candidateId: {
              organizationId,
              shortlistId: shortlistIdParsed.data,
              candidateId: candidateIdParsed.data,
            },
          },
          create: {
            organizationId,
            shortlistId: shortlistIdParsed.data,
            candidateId: candidateIdParsed.data,
          },
          update: {},
        });
      },
    );
    return {
      ok: true,
      data: {
        shortlistId: shortlistIdParsed.data,
        candidateId: candidateIdParsed.data,
      },
    };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Remove a candidate from a shortlist. */
export async function removeFromShortlist(
  shortlistId: string,
  candidateId: string,
): Promise<ActionResult<{ shortlistId: string; candidateId: string }>> {
  const auth = await authContext();
  const shortlistIdParsed = idSchema.safeParse(shortlistId);
  const candidateIdParsed = idSchema.safeParse(candidateId);
  if (!shortlistIdParsed.success) return { ok: false, message: 'Invalid shortlist ID.' };
  if (!candidateIdParsed.success) return { ok: false, message: 'Invalid candidate ID.' };

  try {
    await withTenantRepository(
      auth,
      'shortlists:write',
      async ({ db, organizationId }) => {
        await db.shortlistCandidate.deleteMany({
          where: {
            organizationId,
            shortlistId: shortlistIdParsed.data,
            candidateId: candidateIdParsed.data,
          },
        });
      },
    );
    return {
      ok: true,
      data: {
        shortlistId: shortlistIdParsed.data,
        candidateId: candidateIdParsed.data,
      },
    };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

/**
 * Generate a fresh signed download URL for a candidate's resume. Signed URLs
 * expire, so this is called on demand from the frontend rather than stored.
 */
export async function getResumeDownloadUrl(
  candidateId: string,
): Promise<ActionResult<{ url: string }>> {
  const auth = await authContext();
  const id = idSchema.safeParse(candidateId);
  if (!id.success) return { ok: false, message: 'Invalid candidate ID.' };

  try {
    const fileKey = await withTenantRepository(
      auth,
      'candidates:read',
      async ({ db, organizationId }) => {
        const candidate = await db.candidate.findFirst({
          where: { organizationId, id: id.data },
          select: { id: true, resumeFileKey: true },
        });
        if (!candidate) throw new Error('Candidate not found.');
        if (candidate.resumeFileKey) return candidate.resumeFileKey;
        const document = await db.candidateDocument.findFirst({
          where: { organizationId, candidateId: id.data },
          orderBy: { createdAt: 'asc' },
          select: { fileKey: true },
        });
        if (!document) {
          throw new Error('No resume document found for this candidate.');
        }
        return document.fileKey;
      },
    );

    const storage = getStorageProvider();
    const url = await storage.getSignedUrl(fileKey);
    return { ok: true, data: { url } };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

export type JobShortlistSummary = {
  id: string;
  name: string;
  candidateCount: number;
};

/**
 * List the named shortlists that exist for a job, each with its candidate count.
 * Used by the candidate detail "Add to shortlist" dialog so a recruiter can add
 * the candidate to an existing list or create a new one.
 */
export async function listJobShortlists(
  jobId: string,
): Promise<ActionResult<JobShortlistSummary[]>> {
  const auth = await authContext();
  const id = idSchema.safeParse(jobId);
  if (!id.success) return { ok: false, message: 'Invalid job ID.' };

  try {
    const shortlists = await withTenantRepository(
      auth,
      'shortlists:write',
      async ({ db, organizationId }) => {
        const job = await db.job.findFirst({
          where: { organizationId, id: id.data },
          select: { id: true },
        });
        if (!job) throw new Error('Job not found.');
        return db.shortlist.findMany({
          where: { organizationId, jobId: id.data },
          orderBy: { createdAt: 'desc' },
          include: { _count: { select: { candidates: true } } },
        });
      },
    );
    return {
      ok: true,
      data: shortlists.map((shortlist) => ({
        id: shortlist.id,
        name: shortlist.name,
        candidateCount: shortlist._count.candidates,
      })),
    };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}
