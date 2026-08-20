import { SupportingPage } from '@/components/supporting/supporting-page';
import { getAutomationsPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../page-helpers';

export default async function AutomationsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { auth, canWrite, accessLabel, organizations } = await pageContext(
    orgSlug,
    'automations:write',
  );
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Automations"
    >
      <SupportingPage
        kind="automations"
        orgSlug={orgSlug}
        data={await getAutomationsPage(auth)}
        canWrite={canWrite}
      />
    </SupportingShell>
  );
}
