import { SupportingPage } from '@/components/supporting/supporting-page';
import { getIntegrationsPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../page-helpers';

export default async function IntegrationsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { auth, canWrite, accessLabel, organizations } = await pageContext(
    orgSlug,
    'connectors:write',
  );
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Integrations"
    >
      <SupportingPage
        kind="integrations"
        orgSlug={orgSlug}
        data={await getIntegrationsPage(auth)}
        canWrite={canWrite}
      />
    </SupportingShell>
  );
}
