/**
 * Recruiting page loaders.
 *
 * Each loader resolves the signed-in user's organization (never trusting the
 * route slug on its own) and delegates to the tenant-scoped query service in
 * `recruiting-queries.ts`. Search params are coerced here so the query service
 * receives typed filters. Dependency injection mirrors the previous
 * `page-loaders.ts` pattern so loaders stay unit-testable without replacing
 * Next.js request internals.
 */

import { resolveSessionOrganization } from '@/lib/auth/session';
import {
  firstParam,
  getCandidateCompare,
  getCandidateDetail,
  getCandidateRanking,
  getJobDetail,
  getJobsPage,
  getRecruitingDashboard,
  positiveInt,
  type RankingFilters,
  type TenantAuth,
} from '@/server/services/recruiting-queries';

type SearchParams = Record<string, string | string[] | undefined>;

type LoaderDependencies = Readonly<{
  resolveSessionOrganization: typeof resolveSessionOrganization;
  getRecruitingDashboard: typeof getRecruitingDashboard;
  getJobsPage: typeof getJobsPage;
  getJobDetail: typeof getJobDetail;
  getCandidateRanking: typeof getCandidateRanking;
  getCandidateDetail: typeof getCandidateDetail;
  getCandidateCompare: typeof getCandidateCompare;
}>;

const defaultDependencies: LoaderDependencies = {
  resolveSessionOrganization,
  getRecruitingDashboard,
  getJobsPage,
  getJobDetail,
  getCandidateRanking,
  getCandidateDetail,
  getCandidateCompare,
};

const RANKING_SORT_FIELDS = ['score', 'name', 'yoe', 'created', 'experience'] as const;
type RankingSortField = (typeof RANKING_SORT_FIELDS)[number];

function tenantAuth(session: {
  userId: string;
  organizationId: string;
}): TenantAuth {
  return { userId: session.userId, organizationId: session.organizationId };
}

/** Load dashboard KPIs and recent jobs. */
export async function loadDashboardData(
  orgSlug: string,
  dependencies: Partial<Pick<LoaderDependencies, 'resolveSessionOrganization' | 'getRecruitingDashboard'>> = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getDashboard =
    dependencies.getRecruitingDashboard ?? defaultDependencies.getRecruitingDashboard;
  const session = await resolveOrganization(orgSlug);
  const data = await getDashboard(tenantAuth(session));
  return { session, data };
}

/** Load the paginated, status-filtered jobs list. */
export async function loadJobsPageData(
  orgSlug: string,
  searchParams: SearchParams,
  dependencies: Partial<Pick<LoaderDependencies, 'resolveSessionOrganization' | 'getJobsPage'>> = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getJobsPage =
    dependencies.getJobsPage ?? defaultDependencies.getJobsPage;
  const session = await resolveOrganization(orgSlug);
  const data = await getJobsPage(tenantAuth(session), {
    page: positiveInt(searchParams.page),
    pageSize: positiveInt(searchParams.pageSize),
    status: firstParam(searchParams.status),
  });
  return { session, data };
}

/** Load a single job with its requirements. */
export async function loadJobDetailData(
  orgSlug: string,
  jobId: string,
  dependencies: Partial<Pick<LoaderDependencies, 'resolveSessionOrganization' | 'getJobDetail'>> = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getJobDetail =
    dependencies.getJobDetail ?? defaultDependencies.getJobDetail;
  const session = await resolveOrganization(orgSlug);
  const data = await getJobDetail(tenantAuth(session), jobId);
  return { session, data };
}

/** Load the ranked candidate table for a job, with sort/filter search params. */
export async function loadCandidatesRankingData(
  orgSlug: string,
  jobId: string,
  searchParams: SearchParams,
  dependencies: Partial<Pick<LoaderDependencies, 'resolveSessionOrganization' | 'getCandidateRanking'>> = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getRanking =
    dependencies.getCandidateRanking ?? defaultDependencies.getCandidateRanking;
  const session = await resolveOrganization(orgSlug);

  const sortByRaw = firstParam(searchParams.sortBy);
  const sortBy: RankingSortField | undefined =
    sortByRaw && (RANKING_SORT_FIELDS as readonly string[]).includes(sortByRaw)
      ? (sortByRaw as RankingSortField)
      : undefined;
  const sortDirRaw = firstParam(searchParams.sortDir);
  const sortDir =
    sortDirRaw === 'asc' || sortDirRaw === 'desc' ? sortDirRaw : undefined;
  const minScore = positiveInt(searchParams.minScore);
  const maxScore = positiveInt(searchParams.maxScore);

  const filters: RankingFilters = {
    sortBy,
    sortDir,
    minScore,
    maxScore,
    minYoe: positiveInt(searchParams.minYoe),
    maxYoe: positiveInt(searchParams.maxYoe),
    status: firstParam(searchParams.status),
    search: firstParam(searchParams.search),
  };
  const data = await getRanking(tenantAuth(session), jobId, filters);
  return { session, data };
}

/** Load the full candidate profile and match breakdown. */
export async function loadCandidateDetailData(
  orgSlug: string,
  candidateId: string,
  dependencies: Partial<Pick<LoaderDependencies, 'resolveSessionOrganization' | 'getCandidateDetail'>> = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getCandidate =
    dependencies.getCandidateDetail ?? defaultDependencies.getCandidateDetail;
  const session = await resolveOrganization(orgSlug);
  const data = await getCandidate(tenantAuth(session), candidateId);
  return { session, data };
}

/** Load side-by-side comparison data for 2–3 candidates (`?ids=a,b,c`). */
export async function loadCompareData(
  orgSlug: string,
  candidateIds: string[],
  dependencies: Partial<Pick<LoaderDependencies, 'resolveSessionOrganization' | 'getCandidateCompare'>> = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getCompare =
    dependencies.getCandidateCompare ?? defaultDependencies.getCandidateCompare;
  const session = await resolveOrganization(orgSlug);
  const data = await getCompare(tenantAuth(session), candidateIds);
  return { session, data };
}
