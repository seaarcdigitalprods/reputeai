import { notFound } from 'next/navigation';

import { SupportingPage } from '@/components/supporting/supporting-page';
import { getLocationPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../../page-helpers';

export default async function LocationPage({
  params,
}: {
  params: Promise<{ orgSlug: string; locationId: string }>;
}) {
  const { orgSlug, locationId } = await params;
  const { auth, accessLabel, organizations } = await pageContext(
    orgSlug,
    'locations:read',
  );
  const data = await getLocationPage(auth, locationId);
  if (!data) notFound();
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Locations"
    >
      <SupportingPage kind="location" orgSlug={orgSlug} data={data} canWrite={false} />
    </SupportingShell>
  );
}
