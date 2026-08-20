import { SupportingPage } from '@/components/supporting/supporting-page';
import { getRequestsPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../page-helpers';

export default async function RequestsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { auth, canWrite, accessLabel, organizations } = await pageContext(
    orgSlug,
    'requests:write',
  );
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Review Requests"
    >
      <SupportingPage
        kind="requests"
        orgSlug={orgSlug}
        data={await getRequestsPage(auth)}
        canWrite={canWrite}
      />
    </SupportingShell>
  );
}
