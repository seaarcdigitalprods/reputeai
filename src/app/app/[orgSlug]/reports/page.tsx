import { SupportingPage } from '@/components/supporting/supporting-page';
import { getReportsPage } from '@/server/services/supporting-pages';
import { pageContext, SupportingShell } from '../page-helpers';

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ days?: string; locationId?: string }>;
}) {
  const { orgSlug } = await params;
  const query = await searchParams;
  const { auth, accessLabel, organizations } = await pageContext(orgSlug, 'reports:read');
  const days = query.days && /^\d+$/.test(query.days) ? Number(query.days) : undefined;
  return (
    <SupportingShell
      orgSlug={orgSlug}
      organizations={organizations}
      accessLabel={accessLabel}
      activeItem="Reports"
    >
      <SupportingPage
        kind="reports"
        orgSlug={orgSlug}
        data={await getReportsPage(auth, { days, locationId: query.locationId })}
        canWrite={false}
      />
    </SupportingShell>
  );
}
