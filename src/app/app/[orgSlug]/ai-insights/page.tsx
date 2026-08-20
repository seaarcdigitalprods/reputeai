import { SupportingPage } from '@/components/supporting/supporting-page';
import { membershipRoleLabel, organizationOptions } from '@/lib/auth/session';

import { loadInsightsPageData } from '../page-loaders';
import { SupportingShell } from '../page-helpers';

export default async function InsightsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { session, data } = await loadInsightsPageData(orgSlug);
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizationOptions(session.organizations)}
      accessLabel={membershipRoleLabel(session.role)}
      activeItem="AI Insights"
    >
      <SupportingPage kind="insights" orgSlug={orgSlug} data={data} canWrite={false} />
    </SupportingShell>
  );
}
