/**
 * Recruiting-domain read queries.
 *
 * Every query runs inside a single RLS-scoped `withTenantRepository`
 * transaction so row-level security enforces tenant isolation for each page.
 * The page loaders in `recruiting-loaders.ts` resolve the session and delegate
 * here, mirroring the previous `tenant-queries.ts` pattern.
 */

import type { Prisma } from '@/generated/prisma/client';

import { withTenantRepository } from '@/server/db';

/** Tenant identity accepted by {@link withTenantRepository}. */
export type TenantAuth = Readonly<{ userId: string; organizationId: string }>;

export type DashboardKpis = {
  activeJobs: number;
  candidatesAnalyzed: number;
  strongMatches: number;
  awaitingReview: number;
};

export type DashboardRecentJob = {
  id: string;
  title: string;
  department: string | null;
  status: string;
  createdAt: Date;
  candidateCount: number;
  topMatch: number | null;
};

export type DashboardData = {
  kpis: DashboardKpis;
  recentJobs: DashboardRecentJob[];
};

export type JobsPageJob = {
  id: string;
  title: string;
  department: string | null;
  location: string | null;
  employmentType: string | null;
  workLocation: string | null;
  status: string;
  createdAt: Date;
  candidateCount: number;
};

export type JobsPageData = {
  jobs: JobsPageJob[];
  total: number;
  page: number;
  pageSize: number;
};

export type JobDetailRequirement = {
  id: string;
  category: string;
  requirementText: string;
  priority: string;
  weight: number;
  isCustom: boolean;
  extractedByAI: boolean;
  sortOrder: number;
};

export type JobDetailData = {
  job: {
    id: string;
    title: string;
    department: string | null;
    location: string | null;
    workLocation: string | null;
    employmentType: string | null;
    descriptionRaw: string | null;
    status: string;
    scoringVersion: number;
    categoryWeights: unknown;
    createdAt: Date;
    updatedAt: Date;
  };
  requirements: JobDetailRequirement[];
};

export type RankingCandidate = {
  matchId: string;
  candidateId: string;
  fullName: string | null;
  currentTitle: string | null;
  currentEmployer: string | null;
  yearsOfExperience: number | null;
  location: string | null;
  skills: string[];
  overallScore: number | null;
  experienceScore: number | null;
  matchLabel: string | null;
  status: string;
  scoringVersion: number;
  stale: boolean;
};

export type RankingData = {
  job: {
    id: string;
    title: string;
    department: string | null;
    status: string;
    scoringVersion: number;
  } | null;
  candidates: RankingCandidate[];
  /**
   * Parsed candidates that still need (re)scoring for this job — parsed
   * candidates minus matches that are current (`overallScore` present and
   * `scoringVersion` at least the job's). Drives the "Score Candidates" action.
   */
  unscoredCount: number;
};

export type CandidateDetailRequirementMatch = {
  id: string;
  requirementId: string;
  matchStatus: string;
  score: number;
  confidence: number;
  evidence: string | null;
  evidenceSource: string | null;
  explanation: string | null;
  requirement: {
    id: string;
    category: string;
    requirementText: string;
    priority: string;
  };
};

export type CandidateDetailMatch = {
  id: string;
  jobId: string;
  overallScore: number | null;
  skillsScore: number | null;
  experienceScore: number | null;
  seniorityScore: number | null;
  domainScore: number | null;
  educationScore: number | null;
  preferredScore: number | null;
  matchLabel: string | null;
  matchSummary: string | null;
  status: string;
  scoringVersion: number;
  areasToClarify: string[];
  job: { id: string; title: string; department: string | null };
  requirementMatches: CandidateDetailRequirementMatch[];
};

export type CandidateDetailData = {
  candidate: {
    id: string;
    fullName: string | null;
    email: string | null;
    phone: string | null;
    location: string | null;
    linkedinUrl: string | null;
    currentTitle: string | null;
    currentEmployer: string | null;
    yearsOfExperience: number | null;
    skills: string[];
    parsedProfile: unknown;
    parseStatus: string;
    parseError: string | null;
    createdAt: Date;
    updatedAt: Date;
    experience: Array<{
      id: string;
      company: string;
      title: string;
      startDate: string | null;
      endDate: string | null;
      durationMonths: number | null;
      responsibilities: string[];
      technologies: string[];
      achievements: string[];
      sortOrder: number;
    }>;
    education: Array<{
      id: string;
      institution: string;
      degree: string | null;
      field: string | null;
      startDate: string | null;
      endDate: string | null;
      sortOrder: number;
    }>;
    skillsList: Array<{
      id: string;
      skillName: string;
      normalizedSkill: string;
      sourceContext: string;
      evidenceText: string | null;
    }>;
    certifications: Array<{
      id: string;
      name: string;
      issuer: string | null;
      dateObtained: string | null;
    }>;
    documents: Array<{
      id: string;
      originalFilename: string;
      fileType: string;
      parseStatus: string;
      createdAt: Date;
    }>;
    notes: Array<{
      id: string;
      authorMembershipId: string;
      body: string;
      createdAt: Date;
    }>;
  };
  matches: CandidateDetailMatch[];
};

export type CompareData = {
  candidates: CandidateDetailData[];
};

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const RANKING_LIMIT = 100;

/** Normalize a search-param value to a single string. */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** Parse a positive integer search param, returning `undefined` when absent/invalid. */
export function positiveInt(value: string | string[] | undefined): number | undefined {
  const raw = firstParam(value);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined;
}

/**
 * Load dashboard KPIs (active jobs, parsed candidates, strong matches, awaiting
 * review) plus the five most recent jobs with per-job candidate counts and top
 * match scores.
 */
export async function getRecruitingDashboard(
  auth: TenantAuth,
): Promise<DashboardData> {
  return withTenantRepository(auth, 'workspace:read', async ({ db, organizationId }) => {
    const [activeJobs, candidatesAnalyzed, strongMatches, awaitingReview, recentJobs] =
      await Promise.all([
        db.job.count({ where: { organizationId, status: 'ACTIVE' } }),
        db.candidate.count({
          where: { organizationId, parseStatus: 'COMPLETED' },
        }),
        db.candidateJobMatch.count({
          where: { organizationId, overallScore: { gte: 90 } },
        }),
        db.candidateJobMatch.count({
          where: { organizationId, status: 'NEW' },
        }),
        db.job.findMany({
          where: { organizationId },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            title: true,
            department: true,
            status: true,
            createdAt: true,
          },
        }),
      ]);

    const jobIds = recentJobs.map((job) => job.id);
    const aggregates = jobIds.length
      ? await db.candidateJobMatch.groupBy({
          by: ['jobId'],
          where: { organizationId, jobId: { in: jobIds } },
          _count: { _all: true },
          _max: { overallScore: true },
        })
      : [];

    const aggregateByJob = new Map(
      aggregates.map((row) => [row.jobId, row]),
    );

    return {
      kpis: { activeJobs, candidatesAnalyzed, strongMatches, awaitingReview },
      recentJobs: recentJobs.map((job) => {
        const aggregate = aggregateByJob.get(job.id);
        return {
          id: job.id,
          title: job.title,
          department: job.department,
          status: job.status,
          createdAt: job.createdAt,
          candidateCount: aggregate?._count._all ?? 0,
          topMatch: aggregate?._max.overallScore ?? null,
        };
      }),
    };
  });
}

export type JobsPageFilters = {
  page?: number;
  pageSize?: number;
  status?: string;
};

/**
 * Paginated job list with per-job candidate counts, optionally filtered by
 * status. Defaults to the first page of 25 results.
 */
export async function getJobsPage(
  auth: TenantAuth,
  filters: JobsPageFilters,
): Promise<JobsPageData> {
  return withTenantRepository(auth, 'jobs:read', async ({ db, organizationId }) => {
    const page = filters.page && filters.page > 0 ? filters.page : 1;
    const pageSize =
      filters.pageSize && filters.pageSize > 0
        ? Math.min(filters.pageSize, MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE;

    const where: Prisma.JobWhereInput = { organizationId };
    if (filters.status) where.status = filters.status;

    const [total, jobs] = await Promise.all([
      db.job.count({ where }),
      db.job.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          department: true,
          location: true,
          employmentType: true,
          workLocation: true,
          status: true,
          createdAt: true,
        },
      }),
    ]);

    const jobIds = jobs.map((job) => job.id);
    const counts = jobIds.length
      ? await db.candidateJobMatch.groupBy({
          by: ['jobId'],
          where: { organizationId, jobId: { in: jobIds } },
          _count: { _all: true },
        })
      : [];

    const countByJob = new Map(
      counts.map((row) => [row.jobId, row._count._all]),
    );

    return {
      jobs: jobs.map((job) => ({
        ...job,
        candidateCount: countByJob.get(job.id) ?? 0,
      })),
      total,
      page,
      pageSize,
    };
  });
}

/**
 * Fetch a single job with its requirements, ordered by sort order then creation
 * time. Returns `null` when the job does not belong to the tenant.
 */
export async function getJobDetail(
  auth: TenantAuth,
  jobId: string,
): Promise<JobDetailData | null> {
  return withTenantRepository(auth, 'jobs:read', async ({ db, organizationId }) => {
    const job = await db.job.findFirst({
      where: { organizationId, id: jobId },
    });
    if (!job) return null;

    const requirements = await db.jobRequirement.findMany({
      where: { organizationId, jobId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });

    return {
      job: {
        id: job.id,
        title: job.title,
        department: job.department,
        location: job.location,
        workLocation: job.workLocation,
        employmentType: job.employmentType,
        descriptionRaw: job.descriptionRaw,
        status: job.status,
        scoringVersion: job.scoringVersion,
        categoryWeights: job.categoryWeights as unknown,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      },
      requirements: requirements.map((requirement) => ({
        id: requirement.id,
        category: requirement.category,
        requirementText: requirement.requirementText,
        priority: requirement.priority,
        weight: requirement.weight,
        isCustom: requirement.isCustom,
        extractedByAI: requirement.extractedByAI,
        sortOrder: requirement.sortOrder,
      })),
    };
  });
}

export type RankingFilters = {
  sortBy?: 'score' | 'name' | 'yoe' | 'created' | 'experience';
  sortDir?: 'asc' | 'desc';
  minScore?: number;
  maxScore?: number;
  minYoe?: number;
  maxYoe?: number;
  status?: string;
  search?: string;
};

/**
 * Ranked candidate list for a job. Joins `CandidateJobMatch` with its candidate,
 * applies score-range / status / name-search filters, sorts, and flags matches
 * whose `scoringVersion` lags the job's (stale — needs recalculation).
 */
export async function getCandidateRanking(
  auth: TenantAuth,
  jobId: string,
  filters: RankingFilters,
): Promise<RankingData> {
  return withTenantRepository(
    auth,
    'candidates:read',
    async ({ db, organizationId }) => {
      const job = await db.job.findFirst({
        where: { organizationId, id: jobId },
        select: {
          id: true,
          title: true,
          department: true,
          status: true,
          scoringVersion: true,
        },
      });
      if (!job) return { job: null, candidates: [], unscoredCount: 0 };

      const sortDir: 'asc' | 'desc' = filters.sortDir === 'asc' ? 'asc' : 'desc';
      const orderBy: Prisma.CandidateJobMatchOrderByWithRelationInput = (() => {
        switch (filters.sortBy) {
          case 'name':
            return { candidate: { fullName: sortDir } };
          case 'yoe':
            return { candidate: { yearsOfExperience: sortDir } };
          case 'experience':
            return { experienceScore: sortDir };
          case 'created':
            return { createdAt: sortDir };
          case 'score':
          default:
            return { overallScore: sortDir };
        }
      })();

      const overallScore: Prisma.FloatFilter | undefined =
        filters.minScore !== undefined || filters.maxScore !== undefined
          ? {
              ...(filters.minScore !== undefined && { gte: filters.minScore }),
              ...(filters.maxScore !== undefined && { lte: filters.maxScore }),
            }
          : undefined;

      const candidate: Prisma.CandidateWhereInput | undefined =
        filters.search ||
        filters.minYoe !== undefined ||
        filters.maxYoe !== undefined
          ? {
              ...(filters.search && {
                fullName: { contains: filters.search, mode: 'insensitive' },
              }),
              ...((filters.minYoe !== undefined ||
                filters.maxYoe !== undefined) && {
                yearsOfExperience: {
                  ...(filters.minYoe !== undefined && { gte: filters.minYoe }),
                  ...(filters.maxYoe !== undefined && { lte: filters.maxYoe }),
                },
              }),
            }
          : undefined;

      const where: Prisma.CandidateJobMatchWhereInput = {
        organizationId,
        jobId,
        ...(overallScore && { overallScore }),
        ...(filters.status && { status: filters.status as never }),
        ...(candidate && { candidate }),
      };

      const [matches, parsedCount, currentScoredCount] = await Promise.all([
        db.candidateJobMatch.findMany({
          where,
          orderBy,
          take: RANKING_LIMIT,
          include: { candidate: true },
        }),
        db.candidate.count({
          where: { organizationId, parseStatus: 'COMPLETED' },
        }),
        db.candidateJobMatch.count({
          where: {
            organizationId,
            jobId,
            overallScore: { not: null },
            scoringVersion: { gte: job.scoringVersion },
          },
        }),
      ]);

      const unscoredCount = Math.max(0, parsedCount - currentScoredCount);

      return {
        job,
        unscoredCount,
        candidates: matches.map((match) => ({
          matchId: match.id,
          candidateId: match.candidateId,
          fullName: match.candidate.fullName,
          currentTitle: match.candidate.currentTitle,
          currentEmployer: match.candidate.currentEmployer,
          yearsOfExperience: match.candidate.yearsOfExperience,
          location: match.candidate.location,
          skills: match.candidate.skills.slice(0, 8),
          overallScore: match.overallScore,
          experienceScore: match.experienceScore,
          matchLabel: match.matchLabel,
          status: match.status,
          scoringVersion: match.scoringVersion,
          stale: match.scoringVersion < job.scoringVersion,
        })),
      };
    },
  );
}

/**
 * Full candidate profile — parsed profile, experience, education, skills,
 * certifications, documents, notes — plus every job match with its requirement
 * breakdown. Returns `null` when the candidate does not belong to the tenant.
 */
export async function getCandidateDetail(
  auth: TenantAuth,
  candidateId: string,
): Promise<CandidateDetailData | null> {
  return withTenantRepository(
    auth,
    'candidates:read',
    async ({ db, organizationId }) => {
      const candidate = await db.candidate.findFirst({
        where: { organizationId, id: candidateId },
        include: {
          experience: { orderBy: { sortOrder: 'asc' } },
          education: { orderBy: { sortOrder: 'asc' } },
          skillsList: { orderBy: { createdAt: 'asc' } },
          certifications: { orderBy: { createdAt: 'asc' } },
          documents: { orderBy: { createdAt: 'desc' } },
          notes: { orderBy: { createdAt: 'desc' } },
          jobMatches: {
            orderBy: { overallScore: 'desc' },
            include: {
              job: { select: { id: true, title: true, department: true } },
              requirementMatches: {
                include: {
                  requirement: {
                    select: {
                      id: true,
                      category: true,
                      requirementText: true,
                      priority: true,
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!candidate) return null;

      const { jobMatches, ...candidateFields } = candidate;
      return {
        candidate: { ...candidateFields, parsedProfile: candidateFields.parsedProfile as unknown },
        matches: jobMatches.map((match) => ({
          id: match.id,
          jobId: match.jobId,
          overallScore: match.overallScore,
          skillsScore: match.skillsScore,
          experienceScore: match.experienceScore,
          seniorityScore: match.seniorityScore,
          domainScore: match.domainScore,
          educationScore: match.educationScore,
          preferredScore: match.preferredScore,
          matchLabel: match.matchLabel,
          matchSummary: match.matchSummary,
          status: match.status,
          scoringVersion: match.scoringVersion,
          areasToClarify: match.areasToClarify,
          job: match.job,
          requirementMatches: match.requirementMatches.map((requirementMatch) => ({
            id: requirementMatch.id,
            requirementId: requirementMatch.requirementId,
            matchStatus: requirementMatch.matchStatus,
            score: requirementMatch.score,
            confidence: requirementMatch.confidence,
            evidence: requirementMatch.evidence,
            evidenceSource: requirementMatch.evidenceSource,
            explanation: requirementMatch.explanation,
            requirement: requirementMatch.requirement,
          })),
        })),
      };
    },
  );
}

/**
 * Side-by-side comparison data for 2–3 candidates. Each candidate is loaded with
 * the full profile and match breakdown (same shape as
 * {@link getCandidateDetail}). Unknown / cross-tenant ids are silently dropped.
 */
export async function getCandidateCompare(
  auth: TenantAuth,
  candidateIds: string[],
): Promise<CompareData> {
  const ids = candidateIds.slice(0, 3);
  if (ids.length === 0) return { candidates: [] };

  const candidates = await Promise.all(
    ids.map((id) => getCandidateDetail(auth, id)),
  );
  return {
    candidates: candidates.filter(
      (candidate): candidate is CandidateDetailData => candidate !== null,
    ),
  };
}
