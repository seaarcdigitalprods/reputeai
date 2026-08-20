import { AppShell } from '@/components/layout/app-shell';
import { SettingsForm } from '@/components/settings/settings-form';
import { Card, CardContent } from '@/components/ui/card';
import { withTenantRepository } from '@/server/db';
import { hasPermission } from '@/server/permissions/permissions';

import { pageContext } from '../page-helpers';

export const metadata = { title: 'Settings' };

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { auth, canWrite, roleLabel, organizations } = await pageContext(
    orgSlug,
    'settings:write',
  );
  const canRead = hasPermission(auth.role, 'settings:read');
  const organization = canRead
    ? await withTenantRepository(
        auth,
        'settings:read',
        async ({ db, organizationId }) =>
          db.organization.findUniqueOrThrow({
            where: { id: organizationId },
            select: { name: true, timezone: true, website: true, industry: true },
          }),
      )
    : null;

  return (
    <AppShell
      activeItem="Settings"
      title="Settings"
      orgSlug={auth.organizationSlug}
      organizations={organizations}
      role={roleLabel}
      userName={auth.userName ?? undefined}
    >
      <section className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Manage your organization profile.
          </p>
        </div>
        {organization ? (
          <SettingsForm
            canWrite={canWrite}
            initialData={{
              name: organization.name,
              timezone: organization.timezone,
              website: organization.website ?? '',
              industry: organization.industry ?? '',
            }}
          />
        ) : (
          <Card>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                You don&apos;t have permission to view these settings.
              </p>
            </CardContent>
          </Card>
        )}
      </section>
    </AppShell>
  );
}
