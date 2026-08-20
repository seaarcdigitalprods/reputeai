import { SupportingPage } from '@/components/supporting/supporting-page';
import { getSettingsPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../page-helpers';

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { auth, canWrite, accessLabel, organizations } = await pageContext(
    orgSlug,
    'settings:write',
  );
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Settings"
    >
      <SupportingPage
        kind="settings"
        orgSlug={orgSlug}
        data={await getSettingsPage(auth)}
        canWrite={canWrite}
      />
    </SupportingShell>
  );
}
