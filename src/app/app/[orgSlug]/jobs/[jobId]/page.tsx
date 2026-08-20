import { notFound } from 'next/navigation';

import {
  membershipRoleLabel,
  organizationOptions,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';

import { JobHeader } from '@/components/recruiting/job-header';
import { RequirementsEditor } from '@/components/recruiting/requirements-editor';
import { SupportingShell } from '@/app/app/[orgSlug]/page-helpers';
import { loadJobDetailData } from '@/app/app/[orgSlug]/recruiting-loaders';

export const metadata = { title: 'Job Details' };

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; jobId: string }>;
}) {
  const { orgSlug, jobId } = await params;
  const { session, data } = await loadJobDetailData(orgSlug, jobId);

  if (!data) notFound();

  const canWrite = hasPermission(session.role, 'jobs:write');

  return (
    <SupportingShell
      orgSlug={session.organizationSlug}
      activeItem="Jobs"
      organizations={organizationOptions(session.organizations)}
      roleLabel={membershipRoleLabel(session.role)}
      userName={session.userName}
    >
      <div className="space-y-6">
        <JobHeader job={data.job} orgSlug={session.organizationSlug} canWrite={canWrite} />
        <RequirementsEditor
          jobId={data.job.id}
          requirements={data.requirements}
          categoryWeights={data.job.categoryWeights}
          descriptionRaw={data.job.descriptionRaw}
          canWrite={canWrite}
        />
      </div>
    </SupportingShell>
  );
}
