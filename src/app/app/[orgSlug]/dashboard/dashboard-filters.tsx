'use client';

import { useRouter } from 'next/navigation';

import {
  dashboardFilterUrl,
  type DashboardFiltersValue,
} from './dashboard-filter-values';

export function DashboardFilters({
  organizationSlug,
  locations,
  value,
}: {
  organizationSlug: string;
  locations: { id: string; name: string }[];
  value: DashboardFiltersValue;
}) {
  const router = useRouter();
  const update = (next: Partial<DashboardFiltersValue>) =>
    router.push(dashboardFilterUrl(organizationSlug, { ...value, ...next }));

  return (
    <div className="flex flex-wrap gap-2" aria-label="Dashboard filters">
      <label className="sr-only" htmlFor="dashboard-location">
        Location filter
      </label>
      <select
        id="dashboard-location"
        className="h-9 rounded-lg border bg-panel px-3 text-xs text-foreground"
        value={value.locationId ?? ''}
        onChange={(event) => update({ locationId: event.target.value || undefined })}
      >
        <option value="">All locations</option>
        {locations.map((location) => (
          <option key={location.id} value={location.id}>
            {location.name}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="dashboard-range">
        Date range
      </label>
      <select
        id="dashboard-range"
        className="h-9 rounded-lg border bg-panel px-3 text-xs text-foreground"
        value={value.rangeDays}
        onChange={(event) =>
          update({ rangeDays: Number(event.target.value) as 7 | 30 | 90 })
        }
      >
        <option value="7">Last 7 days</option>
        <option value="30">Last 30 days</option>
        <option value="90">Last 90 days</option>
      </select>
    </div>
  );
}
