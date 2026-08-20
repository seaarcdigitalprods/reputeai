import type { ReactNode } from 'react';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission, type Permission } from '@/server/permissions/permissions';

export async function pageContext(orgSlug: string, permission: Permission) {
  const auth = await resolveSessionOrganization(orgSlug);
  return {
    auth,
    canWrite: hasPermission(auth.role, permission),
    accessLabel: membershipRoleLabel(auth.role),
    organizations: organizationOptions(auth.organizations),
  };
}

export function SupportingShell({
  orgSlug,
  activeItem,
  organizations,
  accessLabel,
  children,
}: {
  orgSlug: string;
  activeItem: string;
  organizations: readonly { slug: string; role: string }[];
  accessLabel: string;
  children: ReactNode;
}) {
  return (
    <AppShell
      orgSlug={orgSlug}
      activeItem={activeItem}
      title={activeItem}
      organizations={organizations}
      role={accessLabel}
    >
      <p
        className="mb-4 text-sm font-semibold text-muted"
        aria-label={`Your access: ${accessLabel}`}
      >
        {accessLabel}
      </p>
      {children}
    </AppShell>
  );
}
