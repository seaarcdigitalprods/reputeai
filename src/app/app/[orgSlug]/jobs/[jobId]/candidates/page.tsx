import { notFound } from 'next/navigation';

import {
  membershipRoleLabel,
  organizationOptions,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';

import { CandidateRankingTable } from '@/components/recruiting/candidate-ranking-table';
import { SupportingShell } from '@/app/app/[orgSlug]/page-helpers';
import { loadCandidatesRankingData } from '@/app/app/[orgSlug]/recruiting-loaders';

export const metadata = { title: 'Candidates' };

export default async function CandidatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; jobId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug, jobId } = await params;
  const sp = await searchParams;
  const { session, data } = await loadCandidatesRankingData(orgSlug, jobId, sp);

  if (!data.job) notFound();

  return (
    <SupportingShell
      orgSlug={session.organizationSlug}
      activeItem="Jobs"
      organizations={organizationOptions(session.organizations)}
      roleLabel={membershipRoleLabel(session.role)}
      userName={session.userName}
    >
      <div className="space-y-6">
        <div className="rounded-lg border bg-background px-4 py-3">
          <p className="text-xs leading-relaxed text-muted">
            Candidates are ranked solely on job-relevant qualifications. Race,
            ethnicity, religion, sex, gender, sexual orientation, disability,
            pregnancy, genetic information, political affiliation, name, address,
            age, and photo are never used as ranking signals.
          </p>
        </div>
        <CandidateRankingTable
          data={data}
          orgSlug={session.organizationSlug}
          jobId={jobId}
          canScore={hasPermission(session.role, 'candidates:score')}
        />
      </div>
    </SupportingShell>
  );
}
