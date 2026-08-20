import { getDashboardData, type DashboardData } from '@/server/services';

import {
  dashboardRanges,
  type DashboardFiltersValue,
  type DashboardRange,
} from './dashboard-filter-values';

export type DashboardFilters = DashboardFiltersValue;

export function parseDashboardFilters(
  searchParams: Record<string, string | string[] | undefined>,
): DashboardFilters {
  const range = Number(
    Array.isArray(searchParams.range) ? searchParams.range[0] : searchParams.range,
  );
  const locationId = Array.isArray(searchParams.locationId)
    ? searchParams.locationId[0]
    : searchParams.locationId;

  return {
    ...(locationId ? { locationId } : {}),
    rangeDays: dashboardRanges.includes(range as DashboardRange)
      ? (range as DashboardRange)
      : 30,
  };
}

export async function getDashboardView(
  auth: { userId: string; organizationId: string },
  filters: DashboardFilters,
): Promise<DashboardData> {
  return getDashboardData(auth, filters);
}
