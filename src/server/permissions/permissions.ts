import type { MembershipRole } from '@/generated/prisma/client';

export const permissions = [
  'workspace:read',
  'feedback:read',
  'feedback:triage',
  'feedback:assign',
  'notes:write',
  'responses:draft',
  'responses:approve',
  'responses:publish',
  'insights:read',
  'alerts:read',
  'alerts:write',
  'locations:read',
  'locations:write',
  'team:read',
  'team:write',
  'connectors:read',
  'connectors:write',
  'automations:read',
  'automations:write',
  'requests:read',
  'requests:write',
  'reports:read',
  'reports:export',
  'jobs:read',
  'jobs:write',
  'candidates:read',
  'candidates:write',
  'candidates:score',
  'shortlists:read',
  'shortlists:write',
  'settings:read',
  'settings:write',
  'organization:ownership',
] as const;

export type Permission = (typeof permissions)[number];

const allPermissions = new Set<Permission>(permissions);

const readPermissions: Permission[] = [
  'workspace:read',
  'feedback:read',
  'insights:read',
  'alerts:read',
  'locations:read',
  'reports:read',
];

/** The single authoritative server-side role matrix. */
export const rolePermissions: Readonly<Record<MembershipRole, ReadonlySet<Permission>>> =
  {
    OWNER: allPermissions,
    ADMIN: new Set(
      permissions.filter((permission) => permission !== 'organization:ownership'),
    ),
    MANAGER: new Set([
      ...readPermissions,
      'feedback:triage',
      'feedback:assign',
      'notes:write',
      'responses:draft',
      'responses:approve',
      'responses:publish',
      'alerts:write',
      'locations:write',
      'team:read',
      'connectors:read',
      'automations:read',
      'automations:write',
      'requests:read',
      'requests:write',
      'settings:read',
    ]),
    RESPONDER: new Set([
      'workspace:read',
      'feedback:read',
      'feedback:triage',
      'notes:write',
      'responses:draft',
      'insights:read',
      'alerts:read',
      'locations:read',
      'reports:read',
    ]),
    VIEWER: new Set(readPermissions),
    RECRUITER: new Set([
      'workspace:read',
      'jobs:read',
      'jobs:write',
      'candidates:read',
      'candidates:write',
      'candidates:score',
      'shortlists:read',
      'shortlists:write',
      'settings:read',
    ]),
  };

export function hasPermission(role: MembershipRole, permission: Permission): boolean {
  return rolePermissions[role].has(permission);
}
