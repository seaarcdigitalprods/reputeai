import { notFound } from 'next/navigation';

import { InboxWorkspace } from '@/components/inbox/inbox-workspace';
import { AppShell } from '@/components/layout/app-shell';
import { membershipRoleLabel, organizationOptions } from '@/lib/auth/session';

import { loadInboxPageData } from '../page-loaders';

export default async function InboxPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const { session: context, data } = await loadInboxPageData(orgSlug, query);
  if (!data) notFound();
  return (
    <AppShell
      activeItem="Inbox"
      title="Unified inbox"
      orgSlug={orgSlug}
      organizations={organizationOptions(context.organizations)}
      role={membershipRoleLabel(context.role)}
    >
      <InboxWorkspace
        orgSlug={orgSlug}
        page={data.page}
        pageCount={data.pageCount}
        total={data.total}
        items={data.items}
        locations={data.filters.locations.map((location) => ({
          id: location.id,
          name: location.name,
        }))}
        memberships={data.filters.memberships}
        canMutate={context.role !== 'VIEWER'}
      />
    </AppShell>
  );
}
