import {
  membershipRoleLabel,
  organizationOptions,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';

import { DashboardOverview } from '@/components/recruiting/dashboard-overview';
import { SupportingShell } from '@/app/app/[orgSlug]/page-helpers';
import { loadDashboardData } from '@/app/app/[orgSlug]/recruiting-loaders';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { session, data } = await loadDashboardData(orgSlug);

  return (
    <SupportingShell
      orgSlug={session.organizationSlug}
      activeItem="Dashboard"
      organizations={organizationOptions(session.organizations)}
      roleLabel={membershipRoleLabel(session.role)}
      userName={session.userName}
    >
      <DashboardOverview
        data={data}
        orgSlug={session.organizationSlug}
        canWrite={hasPermission(session.role, 'jobs:write')}
      />
    </SupportingShell>
  );
}
