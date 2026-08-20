import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

import { PrismaClient } from '../src/generated/prisma/client';
import { seedNorthstar } from './fixtures/northstar';
import { canRunDemoSeed } from './fixtures/seed-policy';

/**
 * Demo seed teardown is NOT supported.
 *
 * There is no `downSeed()` / rollback path. The seed is idempotent instead:
 * every row is written through an upsert keyed on a deterministic SHA256-derived
 * ID (or a composite unique key), so re-running `pnpm db:seed` converges to the
 * pinned Northstar Technologies fixture set without deleting or mutating rows
 * outside that tenant. To fully reset, drop and re-provision the database.
 */

async function main() {
  if (!canRunDemoSeed(process.env))
    throw new Error('Demo seed is disabled in production unless ALLOW_DEMO_SEED=true.');
  const databaseUrl = process.env.DATABASE_MIGRATION_URL;
  if (!databaseUrl)
    throw new Error('DATABASE_MIGRATION_URL is required to seed demo fixtures.');
  const pool = new Pool({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    await seedNorthstar(prisma);
    console.info(
      'Seeded Northstar Technologies: 1 active job, 11 weighted requirements, and 22 ranked candidates.',
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
