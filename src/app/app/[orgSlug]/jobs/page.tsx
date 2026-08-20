import {
  membershipRoleLabel,
  organizationOptions,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';

import { JobsTable } from '@/components/recruiting/jobs-table';
import { SupportingShell } from '@/app/app/[orgSlug]/page-helpers';
import { loadJobsPageData } from '@/app/app/[orgSlug]/recruiting-loaders';

export const metadata = { title: 'Jobs' };

export default async function JobsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const { session, data } = await loadJobsPageData(orgSlug, sp);

  return (
    <SupportingShell
      orgSlug={session.organizationSlug}
      activeItem="Jobs"
      organizations={organizationOptions(session.organizations)}
      roleLabel={membershipRoleLabel(session.role)}
      userName={session.userName}
    >
      <JobsTable
        data={data}
        orgSlug={session.organizationSlug}
        canWrite={hasPermission(session.role, 'jobs:write')}
      />
    </SupportingShell>
  );
}
