import { resolveSessionOrganization } from '@/lib/auth/session';
import { getInsightsPage } from '@/server/services/supporting-pages';
import { getInboxPage } from '@/server/services/tenant-queries';

import { getDashboardView, parseDashboardFilters } from './dashboard/actions';

type SearchParams = Record<string, string | string[] | undefined>;

type PageLoaderDependencies = Readonly<{
  resolveSessionOrganization: typeof resolveSessionOrganization;
  getDashboardView: typeof getDashboardView;
  getInboxPage: typeof getInboxPage;
  getInsightsPage: typeof getInsightsPage;
}>;

const defaultDependencies: PageLoaderDependencies = {
  resolveSessionOrganization,
  getDashboardView,
  getInboxPage,
  getInsightsPage,
};

const enumValues = {
  source: ['GOOGLE', 'FACEBOOK', 'YELP', 'INSTAGRAM', 'TRUSTPILOT'],
  type: ['REVIEW', 'SOCIAL_COMMENT'],
  status: [
    'NEW',
    'ASSIGNED',
    'DRAFTING',
    'AWAITING_APPROVAL',
    'RESPONDED',
    'ESCALATED',
    'RESOLVED',
  ],
  urgency: ['NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
  sentiment: ['VERY_NEGATIVE', 'NEGATIVE', 'NEUTRAL', 'POSITIVE', 'VERY_POSITIVE'],
} as const;

const get = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;
const oneOf = <Value extends readonly string[]>(
  value: string | undefined,
  options: Value,
) => (value && options.includes(value) ? (value as Value[number]) : undefined);

export async function loadDashboardPageData(
  orgSlug: string,
  searchParams: SearchParams,
  dependencies: Partial<
    Pick<PageLoaderDependencies, 'resolveSessionOrganization' | 'getDashboardView'>
  > = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getDashboardView =
    dependencies.getDashboardView ?? defaultDependencies.getDashboardView;
  const session = await resolveOrganization(orgSlug);
  const filters = parseDashboardFilters(searchParams);
  const data = await getDashboardView(session, filters);
  return { session, filters, data };
}

export async function loadInboxPageData(
  orgSlug: string,
  searchParams: SearchParams,
  dependencies: Partial<
    Pick<PageLoaderDependencies, 'resolveSessionOrganization' | 'getInboxPage'>
  > = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getInboxPage = dependencies.getInboxPage ?? defaultDependencies.getInboxPage;
  const session = await resolveOrganization(orgSlug);
  const date = (value: string | undefined, end = false) =>
    value && !Number.isNaN(Date.parse(value))
      ? new Date(`${value}${end ? 'T23:59:59.999Z' : 'T00:00:00.000Z'}`)
      : undefined;
  const data = await getInboxPage(session, {
    page: Number(get(searchParams.page)) || 1,
    pageSize: 25,
    source: oneOf(get(searchParams.source), enumValues.source),
    type: oneOf(get(searchParams.type), enumValues.type),
    status: oneOf(get(searchParams.status), enumValues.status),
    urgency: oneOf(get(searchParams.urgency), enumValues.urgency),
    sentiment: oneOf(get(searchParams.sentiment), enumValues.sentiment),
    rating: get(searchParams.rating) ? Number(get(searchParams.rating)) : undefined,
    locationId: get(searchParams.locationId),
    assigneeMembershipId: get(searchParams.assigneeMembershipId),
    search: get(searchParams.search),
    responded:
      get(searchParams.responded) === 'true'
        ? true
        : get(searchParams.responded) === 'false'
          ? false
          : undefined,
    publishedAfter: date(get(searchParams.from)),
    publishedBefore: date(get(searchParams.to), true),
  });
  return { session, data };
}

export async function loadInsightsPageData(
  orgSlug: string,
  dependencies: Partial<
    Pick<PageLoaderDependencies, 'resolveSessionOrganization' | 'getInsightsPage'>
  > = defaultDependencies,
) {
  const resolveOrganization =
    dependencies.resolveSessionOrganization ??
    defaultDependencies.resolveSessionOrganization;
  const getInsightsPage =
    dependencies.getInsightsPage ?? defaultDependencies.getInsightsPage;
  const session = await resolveOrganization(orgSlug);
  const data = await getInsightsPage(session);
  return { session, data };
}
