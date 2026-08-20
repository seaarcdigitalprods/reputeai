import type { ReactNode } from 'react';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission, type Permission } from '@/server/permissions/permissions';

/**
 * Resolve the signed-in user's organization for a recruiting page and derive the
 * shell context: the session, whether the user may mutate (`canWrite`), the
 * role label for the sidebar, and the organization switcher options.
 *
 * Mirrors the previous `pageContext` helper but drops the reputation-specific
 * access-label banner — the role is still surfaced in the AppShell sidebar
 * footer instead of a separate heading.
 */
export async function pageContext(orgSlug: string, permission: Permission) {
  const auth = await resolveSessionOrganization(orgSlug);
  return {
    auth,
    canWrite: hasPermission(auth.role, permission),
    roleLabel: membershipRoleLabel(auth.role),
    organizations: organizationOptions(auth.organizations),
  };
}

export type PageContext = Awaited<ReturnType<typeof pageContext>>;

/**
 * App-shell wrapper for recruiting pages. Threads the resolved session into the
 * shared {@link AppShell} (organization switcher, active nav item, role label,
 * user name) without rendering a separate access-label banner.
 */
export function SupportingShell({
  orgSlug,
  activeItem,
  organizations,
  roleLabel,
  userName,
  children,
}: {
  orgSlug: string;
  activeItem: string;
  organizations: readonly { slug: string; role: string }[];
  roleLabel: string;
  userName?: string | null;
  children: ReactNode;
}) {
  return (
    <AppShell
      orgSlug={orgSlug}
      activeItem={activeItem}
      title={activeItem}
      organizations={organizations}
      role={roleLabel}
      userName={userName ?? undefined}
    >
      {children}
    </AppShell>
  );
}
