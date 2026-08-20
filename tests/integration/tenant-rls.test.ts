import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { withTenantRepository } from '@/server/db';

const ownerUrl = process.env.DATABASE_MIGRATION_URL!;
const runtimeUrl = process.env.DATABASE_URL!;
const owner = new Pool({ connectionString: ownerUrl });
const runtime = new Pool({ connectionString: runtimeUrl, max: 1 });
const execFileAsync = promisify(execFile);

const firstUserId = randomUUID();
const secondUserId = randomUUID();
const firstOrganizationId = randomUUID();
const secondOrganizationId = randomUUID();
const firstLocationId = randomUUID();
const secondLocationId = randomUUID();
const firstTeammateId = randomUUID();
const firstTeammateMembershipId = randomUUID();
const firstEmail = `first-${firstUserId}@example.test`;
const secondEmail = `second-${secondUserId}@example.test`;
const teammateEmail = `teammate-${firstTeammateId}@example.test`;

async function setTenantContext(
  client: Pool | PoolClient,
  userId: string,
  organizationId: string,
): Promise<void> {
  await client.query(
    "SELECT set_config('app.user_id', $1, true), set_config('app.organization_id', $2, true)",
    [userId, organizationId],
  );
}

async function seedOrganization(
  userId: string,
  organizationId: string,
  locationId: string,
  role: 'OWNER' | 'MANAGER' = 'OWNER',
): Promise<void> {
  const client = await owner.connect();

  try {
    await client.query('BEGIN');
    await setTenantContext(client, userId, organizationId);
    await client.query(
      `INSERT INTO organizations (id, slug, name, timezone, updated_at)
       VALUES ($1, $2, $3, 'UTC', now())`,
      [organizationId, `tenant-${organizationId.slice(0, 8)}`, 'Tenant fixture'],
    );
    await client.query(
      `INSERT INTO memberships (id, organization_id, user_id, role, status, updated_at)
       VALUES ($1, $2, $3, $4, 'ACTIVE', now())`,
      [randomUUID(), organizationId, userId, role],
    );
    await client.query(
      `INSERT INTO locations (id, organization_id, name, timezone, updated_at)
       VALUES ($1, $2, 'Fixture location', 'UTC', now())`,
      [locationId, organizationId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

describe.sequential('tenant RLS foundation', () => {
  beforeAll(async () => {
    await owner.query(
      `INSERT INTO users (id, email, name, updated_at)
       VALUES ($1, $2, 'First', now()),
              ($3, $4, 'Second', now())`,
      [firstUserId, firstEmail, secondUserId, secondEmail],
    );
    await seedOrganization(firstUserId, firstOrganizationId, firstLocationId);
    await seedOrganization(secondUserId, secondOrganizationId, secondLocationId);
    await owner.query(
      `INSERT INTO users (id, email, name, updated_at)
       VALUES ($1, $2, 'Teammate', now())`,
      [firstTeammateId, teammateEmail],
    );
    const client = await owner.connect();
    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);
      await client.query(
        `INSERT INTO memberships (id, organization_id, user_id, role, status, updated_at)
         VALUES ($1, $2, $3, 'RESPONDER', 'ACTIVE', now())`,
        [firstTeammateMembershipId, firstOrganizationId, firstTeammateId],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    await runtime.end();
    await owner.end();
  });

  it('allows same-tenant CRUD only through the tenant repository', async () => {
    const feedbackId = await withTenantRepository(
      { userId: firstUserId, organizationId: firstOrganizationId },
      'feedback:triage',
      async ({ db, organizationId }) => {
        const feedback = await db.feedbackItem.create({
          data: {
            organizationId,
            locationId: firstLocationId,
            type: 'REVIEW',
            source: 'GOOGLE',
            externalId: randomUUID(),
            rating: 5,
            publishedAt: new Date(),
          },
        });
        await db.feedbackItem.update({
          where: { id: feedback.id },
          data: { status: 'DRAFTING', version: { increment: 1 } },
        });
        await expect(
          db.feedbackItem.findUniqueOrThrow({ where: { id: feedback.id } }),
        ).resolves.toMatchObject({
          organizationId: firstOrganizationId,
          status: 'DRAFTING',
        });
        return feedback.id;
      },
    );

    await withTenantRepository(
      { userId: firstUserId, organizationId: firstOrganizationId },
      'feedback:triage',
      async ({ db }) => {
        await db.feedbackItem.delete({ where: { id: feedbackId } });
      },
    );
  });

  it('provides a tenant-safe team directory without users-table access', async () => {
    const directory = await withTenantRepository(
      { userId: firstUserId, organizationId: firstOrganizationId },
      'team:read',
      ({ teamDirectory }) => teamDirectory.list(),
    );
    expect(directory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          membershipId: firstTeammateMembershipId,
          userId: firstTeammateId,
          name: 'Teammate',
          email: teammateEmail,
        }),
      ]),
    );
    const otherDirectory = await withTenantRepository(
      { userId: secondUserId, organizationId: secondOrganizationId },
      'team:read',
      ({ teamDirectory }) => teamDirectory.list(),
    );
    expect(otherDirectory).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ membershipId: firstTeammateMembershipId }),
      ]),
    );
    await expect(runtime.query('SELECT * FROM users')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('allows same-tenant assignments and role changes while denying cross-tenant changes', async () => {
    const client = await runtime.connect();
    const feedbackId = randomUUID();

    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);
      await client.query(
        `INSERT INTO feedback_items (id, organization_id, location_id, type, source, external_id, rating, published_at, updated_at)
         VALUES ($1, $2, $3, 'REVIEW', 'GOOGLE', $4, 4, now(), now())`,
        [feedbackId, firstOrganizationId, firstLocationId, randomUUID()],
      );
      await expect(
        client.query(
          "UPDATE feedback_items SET assignee_membership_id = $1, status = 'ASSIGNED' WHERE id = $2",
          [firstTeammateMembershipId, feedbackId],
        ),
      ).resolves.toMatchObject({ rowCount: 1 });
      await expect(
        client.query("UPDATE memberships SET role = 'MANAGER' WHERE id = $1", [
          firstTeammateMembershipId,
        ]),
      ).resolves.toMatchObject({ rowCount: 1 });
      await expect(
        client.query("UPDATE memberships SET role = 'ADMIN' WHERE user_id = $1", [
          secondUserId,
        ]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await expect(
        client.query("UPDATE memberships SET role = 'ADMIN' WHERE user_id = $1", [
          firstUserId,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('enforces legal review transitions and flagged publish acknowledgement in PostgreSQL', async () => {
    const client = await runtime.connect();
    const feedbackId = randomUUID();
    const draftId = randomUUID();

    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);
      await client.query(
        `INSERT INTO feedback_items (id, organization_id, location_id, type, source, external_id, rating, published_at, updated_at)
         VALUES ($1, $2, $3, 'REVIEW', 'GOOGLE', $4, 2, now(), now())`,
        [feedbackId, firstOrganizationId, firstLocationId, randomUUID()],
      );
      await client.query('SAVEPOINT invalid_feedback_transition');
      await expect(
        client.query("UPDATE feedback_items SET status = 'RESPONDED' WHERE id = $1", [
          feedbackId,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
      await client.query('ROLLBACK TO SAVEPOINT invalid_feedback_transition');
      await client.query(
        `INSERT INTO response_drafts (id, organization_id, feedback_item_id, variant, text, revision, safety_flags, updated_at)
         VALUES ($1, $2, $3, 'PROFESSIONAL', 'Draft', 1, ARRAY['LOW_RATING']::"ManualReviewFlag"[], now())`,
        [draftId, firstOrganizationId, feedbackId],
      );
      await client.query('SAVEPOINT unacknowledged_publish');
      await expect(
        client.query(
          `INSERT INTO published_responses (id, organization_id, feedback_item_id, response_draft_id, idempotency_key, status, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'PUBLISHED', now())`,
          [randomUUID(), firstOrganizationId, feedbackId, draftId, randomUUID()],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await client.query('ROLLBACK TO SAVEPOINT unacknowledged_publish');
      await client.query(
        'UPDATE response_drafts SET acknowledged_at = now() WHERE id = $1',
        [draftId],
      );
      await expect(
        client.query(
          `INSERT INTO published_responses (id, organization_id, feedback_item_id, response_draft_id, idempotency_key, status, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'PUBLISHED', now())`,
          [randomUUID(), firstOrganizationId, feedbackId, draftId, randomUUID()],
        ),
      ).resolves.toMatchObject({ rowCount: 1 });
      await client.query("UPDATE feedback_items SET status = 'DRAFTING' WHERE id = $1", [
        feedbackId,
      ]);
      await client.query("UPDATE feedback_items SET status = 'RESPONDED' WHERE id = $1", [
        feedbackId,
      ]);
      await client.query('SAVEPOINT preserve_responded_feedback');
      await expect(
        client.query(
          "UPDATE published_responses SET status = 'FAILED' WHERE feedback_item_id = $1",
          [feedbackId],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await client.query('ROLLBACK TO SAVEPOINT preserve_responded_feedback');
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('keeps login credentials out of migrations and sample environment files', async () => {
    const [tenantMigration, identityMigration, example] = await Promise.all([
      readFile(
        'prisma/migrations/20260820000142_tenant_foundation/migration.sql',
        'utf8',
      ),
      readFile(
        'prisma/migrations/20260820000200_identity_auth_role/migration.sql',
        'utf8',
      ),
      readFile('.env.example', 'utf8'),
    ]);
    expect(tenantMigration).not.toMatch(/CREATE ROLE[\s\S]*?PASSWORD/i);
    expect(identityMigration).not.toMatch(/CREATE ROLE[\s\S]*?PASSWORD/i);
    expect(example).not.toMatch(/postgresql:\/\/[^:@]+:(?!<)[^@]+@/i);
  });

  it('provisions and verifies local runtime logins through the documented command', async () => {
    await expect(
      execFileAsync('node_modules/.bin/tsx', ['scripts/provision-local-db-roles.ts'], {
        cwd: process.cwd(),
        env: process.env,
      }),
    ).resolves.toMatchObject({
      stdout: expect.stringContaining('Provisioned and verified'),
    });
    await expect(
      execFileAsync('node_modules/.bin/tsx', ['scripts/verify-local-db-roles.ts'], {
        cwd: process.cwd(),
        env: process.env,
      }),
    ).resolves.toMatchObject({
      stdout: expect.stringContaining('Verified local runtime roles'),
    });
    await expect(
      owner.query(
        "SELECT rolname, rolcanlogin, rolbypassrls FROM pg_roles WHERE rolname IN ('reputeai_app', 'reputeai_identity') ORDER BY rolname",
      ),
    ).resolves.toMatchObject({
      rows: [
        { rolname: 'reputeai_app', rolcanlogin: true, rolbypassrls: false },
        { rolname: 'reputeai_identity', rolcanlogin: true, rolbypassrls: false },
      ],
    });
  });

  it('fails closed without transaction-local context', async () => {
    await expect(runtime.query('SELECT * FROM feedback_items')).resolves.toMatchObject({
      rowCount: 0,
    });
    await expect(
      runtime.query(
        `INSERT INTO feedback_items (id, organization_id, type, source, external_id, rating, published_at, updated_at)
         VALUES ($1, $2, 'REVIEW', 'GOOGLE', $3, 5, now(), now())`,
        [randomUUID(), firstOrganizationId, randomUUID()],
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('denies direct cross-tenant reads and mutations', async () => {
    const seedId = randomUUID();
    const client = await runtime.connect();

    try {
      await client.query('BEGIN');
      await setTenantContext(client, secondUserId, secondOrganizationId);
      await client.query(
        `INSERT INTO feedback_items (id, organization_id, location_id, type, source, external_id, rating, published_at, updated_at)
         VALUES ($1, $2, $3, 'REVIEW', 'GOOGLE', $4, 1, now(), now())`,
        [seedId, secondOrganizationId, secondLocationId, randomUUID()],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    const attacker = await runtime.connect();
    try {
      await attacker.query('BEGIN');
      await setTenantContext(attacker, firstUserId, firstOrganizationId);
      await expect(
        attacker.query('SELECT id FROM feedback_items WHERE id = $1', [seedId]),
      ).resolves.toMatchObject({
        rowCount: 0,
      });
      await expect(
        attacker.query('UPDATE feedback_items SET rating = 2 WHERE id = $1', [seedId]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await expect(
        attacker.query('DELETE FROM feedback_items WHERE id = $1', [seedId]),
      ).resolves.toMatchObject({
        rowCount: 0,
      });
      await attacker.query('COMMIT');
    } finally {
      attacker.release();
    }
  });

  it('rejects composite tenant link attacks', async () => {
    const client = await runtime.connect();

    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);
      await expect(
        client.query(
          `INSERT INTO feedback_items (id, organization_id, location_id, type, source, external_id, rating, published_at, updated_at)
           VALUES ($1, $2, $3, 'REVIEW', 'GOOGLE', $4, 5, now(), now())`,
          [randomUUID(), firstOrganizationId, secondLocationId, randomUUID()],
        ),
      ).rejects.toMatchObject({ code: '23503' });
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('resets transaction-local context before a pooled connection is reused', async () => {
    const client = await runtime.connect();

    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    await expect(
      runtime.query(
        "SELECT current_setting('app.organization_id', true) AS organization_id",
      ),
    ).resolves.toMatchObject({ rows: [{ organization_id: '' }] });
  });

  it('cannot bypass forced RLS with the runtime role', async () => {
    await expect(
      runtime.query('SET row_security = off; SELECT * FROM feedback_items'),
    ).rejects.toMatchObject({
      code: '42501',
    });
    await expect(runtime.query('SET ROLE reputeai')).rejects.toMatchObject({
      code: '42501',
    });
  });
});
