import { AppShell } from '@/components/layout/app-shell';
import { membershipRoleLabel, organizationOptions } from '@/lib/auth/session';

import { DashboardOverview } from './dashboard-overview';
import { loadDashboardPageData } from '../page-loaders';

export const metadata = { title: 'Reputation overview' };

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [route, query] = await Promise.all([params, searchParams]);
  const { session, filters, data } = await loadDashboardPageData(route.orgSlug, query);
  return (
    <AppShell
      activeItem="Dashboard"
      title="Reputation overview"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <DashboardOverview
        data={data}
        filters={filters}
        organizationName={data.organization.name}
        organizationSlug={session.organizationSlug}
      />
    </AppShell>
  );
}
