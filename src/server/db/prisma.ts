import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

import { PrismaClient } from '@/generated/prisma/client';
import { validateRuntimeEnv } from '@/env';

type PrismaGlobal = typeof globalThis & {
  reputeaiPool?: Pool;
  reputeaiPrisma?: PrismaClient;
  reputeaiIdentityPool?: Pool;
  reputeaiIdentityPrisma?: PrismaClient;
};

const globalForPrisma = globalThis as PrismaGlobal;

/**
 * Server-private base client. Feature code must use withTenantRepository from
 * src/server/db instead; this client only opens the tenant transaction.
 */
export function getBasePrisma(): PrismaClient {
  if (!globalForPrisma.reputeaiPrisma) {
    const env = validateRuntimeEnv();
    const pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: env.DATABASE_POOL_SIZE,
    });

    globalForPrisma.reputeaiPool = pool;
    globalForPrisma.reputeaiPrisma = new PrismaClient({
      adapter: new PrismaPg(pool),
    });
  }

  return globalForPrisma.reputeaiPrisma;
}

/**
 * Private identity client. It is intentionally separate from the tenant runtime
 * client and is only used by authentication/provisioning code. Its database role
 * has no blanket access to tenant-owned tables.
 */
export function getIdentityPrisma(): PrismaClient {
  if (!globalForPrisma.reputeaiIdentityPrisma) {
    const env = validateRuntimeEnv();
    const pool = new Pool({
      connectionString: env.AUTH_DATABASE_URL,
      max: Math.min(env.DATABASE_POOL_SIZE, 3),
    });

    globalForPrisma.reputeaiIdentityPool = pool;
    globalForPrisma.reputeaiIdentityPrisma = new PrismaClient({
      adapter: new PrismaPg(pool),
    });
  }

  return globalForPrisma.reputeaiIdentityPrisma;
}

export async function disconnectBasePrismaForTests(): Promise<void> {
  await globalForPrisma.reputeaiPrisma?.$disconnect();
  await globalForPrisma.reputeaiPool?.end();
  await globalForPrisma.reputeaiIdentityPrisma?.$disconnect();
  await globalForPrisma.reputeaiIdentityPool?.end();
  delete globalForPrisma.reputeaiPrisma;
  delete globalForPrisma.reputeaiPool;
  delete globalForPrisma.reputeaiIdentityPrisma;
  delete globalForPrisma.reputeaiIdentityPool;
}
