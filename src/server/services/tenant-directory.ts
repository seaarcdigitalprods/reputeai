import { z } from 'zod';

import { withTenantRepository } from '@/server/db';

type TenantAuth = Readonly<{ userId: string; organizationId: string }>;
const membershipIdSchema = z.string().uuid();
const roleSchema = z.enum(['OWNER', 'ADMIN', 'MANAGER', 'RESPONDER', 'VIEWER']);

/** Tenant-scoped directory mutation boundary; callers never update memberships directly. */
export async function changeDirectoryMemberRole(
  auth: TenantAuth,
  rawMembershipId: string,
  rawRole: string,
) {
  const membershipId = membershipIdSchema.parse(rawMembershipId);
  const role = roleSchema.parse(rawRole);
  return withTenantRepository(
    auth,
    'team:write',
    async ({ db, organizationId, userId, teamDirectory }) => {
      const member = await teamDirectory.changeRole(membershipId, role);
      await db.auditEvent.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'directory.member_role_changed',
          targetType: 'membership',
          targetId: member.membershipId,
          metadata: { role },
        },
      });
      return { id: member.membershipId, role };
    },
  );
}
