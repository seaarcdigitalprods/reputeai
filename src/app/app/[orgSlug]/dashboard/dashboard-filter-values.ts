export const dashboardRanges = [7, 30, 90] as const;
export type DashboardRange = (typeof dashboardRanges)[number];

export type DashboardFiltersValue = Readonly<{
  locationId?: string;
  rangeDays: DashboardRange;
}>;

export function dashboardFilterUrl(
  organizationSlug: string,
  filters: DashboardFiltersValue,
): string {
  const query = new URLSearchParams({ range: String(filters.rangeDays) });
  if (filters.locationId) query.set('locationId', filters.locationId);
  return `/app/${organizationSlug}/dashboard?${query.toString()}`;
}
