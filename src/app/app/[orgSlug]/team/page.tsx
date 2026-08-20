import { SupportingPage } from '@/components/supporting/supporting-page';
import { getTeamPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../page-helpers';

export default async function TeamPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { auth, canWrite, accessLabel, organizations } = await pageContext(
    orgSlug,
    'team:write',
  );
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Team"
    >
      <SupportingPage
        kind="team"
        orgSlug={orgSlug}
        data={await getTeamPage(auth)}
        canWrite={canWrite}
      />
    </SupportingShell>
  );
}
