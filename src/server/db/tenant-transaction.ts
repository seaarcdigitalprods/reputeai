import { Prisma } from '@/generated/prisma/client';
import { validateRuntimeEnv } from '@/env';
import { hasPermission, type Permission } from '@/server/permissions/permissions';

import { getBasePrisma } from './prisma';

type TenantAuthContext = Readonly<{
  userId: string;
  organizationId: string;
}>;

type TenantTeamDirectoryMember = Readonly<{
  membershipId: string;
  organizationId: string;
  userId: string;
  role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'RESPONDER' | 'VIEWER' | 'RECRUITER';
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED' | 'REMOVED';
  createdAt: Date;
  name: string | null;
  email: string;
}>;

type TenantRepository = Readonly<{
  userId: string;
  organizationId: string;
  membershipId: string;
  role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'RESPONDER' | 'VIEWER' | 'RECRUITER';
  db: Prisma.TransactionClient;
  teamDirectory: Readonly<{
    list: () => Promise<TenantTeamDirectoryMember[]>;
    changeRole: (
      membershipId: string,
      role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'RESPONDER' | 'VIEWER' | 'RECRUITER',
    ) => Promise<TenantTeamDirectoryMember>;
  }>;
}>;

let tenantTransactionObserver: (() => void) | undefined;

/** Test instrumentation for callers that need to verify repository boundaries. */
export function observeTenantRepositoryTransactions(observer: () => void): () => void {
  const previousObserver = tenantTransactionObserver;
  tenantTransactionObserver = observer;
  return () => {
    if (tenantTransactionObserver === observer)
      tenantTransactionObserver = previousObserver;
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireUuid(value: string, field: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new Error(`Invalid tenant ${field}.`);
  }
}

/**
 * The only tenant transaction constructor. `set_config(..., true)` scopes RLS
 * context to this transaction, so a pooled connection cannot retain it.
 */
export async function withTenantRepository<Result>(
  authContext: TenantAuthContext,
  requiredPermission: Permission,
  callback: (repository: TenantRepository) => Promise<Result>,
): Promise<Result> {
  requireUuid(authContext.userId, 'user ID');
  requireUuid(authContext.organizationId, 'organization ID');

  const env = validateRuntimeEnv();
  const prisma = getBasePrisma();

  tenantTransactionObserver?.();
  return prisma.$transaction(
    async (transaction) => {
      await transaction.$executeRaw`
        SELECT set_config('app.user_id', ${authContext.userId}, true),
               set_config('app.organization_id', ${authContext.organizationId}, true)
      `;

      const membership = await transaction.membership.findFirst({
        where: {
          organizationId: authContext.organizationId,
          userId: authContext.userId,
          status: 'ACTIVE',
        },
      });

      if (!membership || !hasPermission(membership.role, requiredPermission)) {
        throw new Error('Tenant access denied.');
      }

      return callback({
        userId: authContext.userId,
        organizationId: authContext.organizationId,
        membershipId: membership.id,
        role: membership.role,
        db: transaction,
        teamDirectory: {
          list: () =>
            transaction.$queryRaw<TenantTeamDirectoryMember[]>`
              SELECT
                membership_id AS "membershipId",
                organization_id AS "organizationId",
                user_id AS "userId",
                role,
                status,
                created_at AS "createdAt",
                name,
                email
              FROM tenant_team_directory
              ORDER BY created_at ASC
            `,
          changeRole: async (membershipId, role) => {
            const member = await transaction.membership.findFirst({
              where: {
                id: membershipId,
                organizationId: authContext.organizationId,
                status: 'ACTIVE',
              },
            });
            if (!member) throw new Error('Member is unavailable.');
            if (member.role === 'OWNER' && role !== 'OWNER') {
              const owners = await transaction.membership.count({
                where: {
                  organizationId: authContext.organizationId,
                  status: 'ACTIVE',
                  role: 'OWNER',
                },
              });
              if (owners <= 1)
                throw new Error('Assign another owner before changing the last owner.');
            }
            await transaction.membership.update({
              where: { id: member.id },
              data: { role },
            });
            const [updated] = await transaction.$queryRaw<TenantTeamDirectoryMember[]>`
              SELECT membership_id AS "membershipId", organization_id AS "organizationId",
                     user_id AS "userId", role, status, created_at AS "createdAt", name, email
              FROM tenant_team_directory
              WHERE membership_id = ${member.id}::uuid
            `;
            if (!updated) throw new Error('Member is unavailable.');
            return updated;
          },
        },
      });
    },
    {
      maxWait: env.TENANT_TX_MAX_WAIT_MS,
      timeout: env.TENANT_TX_TIMEOUT_MS,
    },
  );
}
