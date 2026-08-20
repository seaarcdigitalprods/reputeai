import { SupportingPage } from '@/components/supporting/supporting-page';
import { getLocationsPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../page-helpers';

export default async function LocationsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { auth, accessLabel, organizations } = await pageContext(
    orgSlug,
    'locations:read',
  );
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Locations"
    >
      <SupportingPage
        kind="locations"
        orgSlug={orgSlug}
        data={await getLocationsPage(auth)}
        canWrite={false}
      />
    </SupportingShell>
  );
}
