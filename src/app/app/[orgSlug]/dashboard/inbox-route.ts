export type DashboardInboxFilters = Readonly<{
  from?: string;
  to?: string;
  locationId?: string;
}>;

/** Builds the canonical app-scoped inbox URLs used by dashboard drill-throughs. */
export function dashboardInboxRoute(
  organizationSlug: string,
  options: Readonly<{ feedbackId?: string; filters?: DashboardInboxFilters }> = {},
): string {
  const base = `/app/${encodeURIComponent(organizationSlug)}/inbox`;
  if (options.feedbackId) return `${base}/${encodeURIComponent(options.feedbackId)}`;

  const query = new URLSearchParams();
  if (options.filters?.from) query.set('from', options.filters.from);
  if (options.filters?.to) query.set('to', options.filters.to);
  if (options.filters?.locationId) query.set('locationId', options.filters.locationId);
  const suffix = query.toString();
  return suffix ? `${base}?${suffix}` : base;
}
