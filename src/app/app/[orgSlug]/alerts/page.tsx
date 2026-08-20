import { SupportingPage } from '@/components/supporting/supporting-page';
import { getAlertsPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../page-helpers';

export default async function AlertsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { auth, canWrite, accessLabel, organizations } = await pageContext(
    orgSlug,
    'alerts:write',
  );
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Alerts"
    >
      <SupportingPage
        kind="alerts"
        orgSlug={orgSlug}
        data={await getAlertsPage(auth)}
        canWrite={canWrite}
      />
    </SupportingShell>
  );
}
