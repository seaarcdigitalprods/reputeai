import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';

import { JobCreateForm } from '@/components/recruiting/job-create-form';
import { SupportingShell } from '@/app/app/[orgSlug]/page-helpers';

export const metadata = { title: 'Create Job' };

export default async function CreateJobPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);

  return (
    <SupportingShell
      orgSlug={session.organizationSlug}
      activeItem="Jobs"
      organizations={organizationOptions(session.organizations)}
      roleLabel={membershipRoleLabel(session.role)}
      userName={session.userName}
    >
      <JobCreateForm orgSlug={session.organizationSlug} />
    </SupportingShell>
  );
}
