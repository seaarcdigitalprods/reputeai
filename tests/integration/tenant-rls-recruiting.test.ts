import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ownerUrl = process.env.DATABASE_MIGRATION_URL!;
const runtimeUrl = process.env.DATABASE_URL!;
const owner = new Pool({ connectionString: ownerUrl });
const runtime = new Pool({ connectionString: runtimeUrl, max: 1 });

const firstUserId = randomUUID();
const secondUserId = randomUUID();
const firstOrganizationId = randomUUID();
const secondOrganizationId = randomUUID();
const firstMembershipId = randomUUID();
const secondMembershipId = randomUUID();
const firstEmail = `recruiting-first-${firstUserId}@example.test`;
const secondEmail = `recruiting-second-${secondUserId}@example.test`;

// Seeded recruiting row IDs (all owned by org A). Populated in beforeAll so
// that every test can reference the exact row inserted for each table.
const jobId = randomUUID();
const requirementId = randomUUID();
const candidateId = randomUUID();
const documentId = randomUUID();
const experienceId = randomUUID();
const educationId = randomUUID();
const skillId = randomUUID();
const certificationId = randomUUID();
const matchId = randomUUID();
const requirementMatchId = randomUUID();
const noteId = randomUUID();
const shortlistId = randomUUID();
const shortlistCandidateId = randomUUID();
const auditLogId = randomUUID();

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
  membershipId: string,
): Promise<void> {
  const client = await owner.connect();
  try {
    await client.query('BEGIN');
    await setTenantContext(client, userId, organizationId);
    await client.query(
      `INSERT INTO organizations (id, slug, name, timezone, updated_at)
       VALUES ($1, $2, 'Recruiting fixture', 'UTC', now())`,
      [organizationId, `recruiting-${organizationId.slice(0, 8)}`],
    );
    await client.query(
      `INSERT INTO memberships (id, organization_id, user_id, role, status, updated_at)
       VALUES ($1, $2, $3, 'OWNER', 'ACTIVE', now())`,
      [membershipId, organizationId, userId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Maps each recruiting table to the org-A row seeded in it, so isolation checks
// can iterate over all 14 tables without duplicating boilerplate.
const seededRows: ReadonlyArray<{ table: string; id: string }> = [
  { table: 'jobs', id: jobId },
  { table: 'job_requirements', id: requirementId },
  { table: 'candidates', id: candidateId },
  { table: 'candidate_documents', id: documentId },
  { table: 'candidate_experience', id: experienceId },
  { table: 'candidate_education', id: educationId },
  { table: 'candidate_skills', id: skillId },
  { table: 'candidate_certifications', id: certificationId },
  { table: 'candidate_job_matches', id: matchId },
  { table: 'requirement_matches', id: requirementMatchId },
  { table: 'candidate_notes', id: noteId },
  { table: 'shortlists', id: shortlistId },
  { table: 'shortlist_candidates', id: shortlistCandidateId },
  { table: 'audit_logs', id: auditLogId },
];

describe.sequential('tenant RLS for recruiting tables', () => {
  beforeAll(async () => {
    // Two users, each owning a separate tenant organization with an active
    // OWNER membership. Seeded through the owner (RLS-bypassing) pool.
    await owner.query(
      `INSERT INTO users (id, email, name, updated_at)
       VALUES ($1, $2, 'First Recruiter', now()),
              ($3, $4, 'Second Recruiter', now())`,
      [firstUserId, firstEmail, secondUserId, secondEmail],
    );
    await seedOrganization(firstUserId, firstOrganizationId, firstMembershipId);
    await seedOrganization(secondUserId, secondOrganizationId, secondMembershipId);

    // Seed the full recruiting graph for org A through the runtime role
    // (reputeai_app, subject to RLS) so the WITH CHECK policies exercise
    // same-tenant writes end to end. Insertion order respects FK dependencies.
    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);

      await client.query(
        `INSERT INTO jobs (id, organization_id, title, status, updated_at)
         VALUES ($1, $2, 'Senior Software Engineer', 'ACTIVE', now())`,
        [jobId, firstOrganizationId],
      );
      await client.query(
        `INSERT INTO job_requirements (id, organization_id, job_id, category, requirement_text, priority, weight, updated_at)
         VALUES ($1, $2, $3, 'SKILLS', 'TypeScript', 'REQUIRED', 1.0, now())`,
        [requirementId, firstOrganizationId, jobId],
      );
      await client.query(
        `INSERT INTO candidates (id, organization_id, full_name, email, updated_at)
         VALUES ($1, $2, 'Jane Doe', $3, now())`,
        [candidateId, firstOrganizationId, `jane-${candidateId}@example.test`],
      );
      await client.query(
        `INSERT INTO candidate_documents (id, organization_id, candidate_id, original_filename, file_key, file_type, updated_at)
         VALUES ($1, $2, $3, 'resume.pdf', $4, 'application/pdf', now())`,
        [documentId, firstOrganizationId, candidateId, `${firstOrganizationId}/resume.pdf`],
      );
      await client.query(
        `INSERT INTO candidate_experience (id, organization_id, candidate_id, company, title)
         VALUES ($1, $2, $3, 'Acme Corp', 'Software Engineer')`,
        [experienceId, firstOrganizationId, candidateId],
      );
      await client.query(
        `INSERT INTO candidate_education (id, organization_id, candidate_id, institution, degree)
         VALUES ($1, $2, $3, 'State University', 'B.Sc. Computer Science')`,
        [educationId, firstOrganizationId, candidateId],
      );
      await client.query(
        `INSERT INTO candidate_skills (id, organization_id, candidate_id, skill_name, normalized_skill, source_context)
         VALUES ($1, $2, $3, 'TS', 'TypeScript', 'skills_list')`,
        [skillId, firstOrganizationId, candidateId],
      );
      await client.query(
        `INSERT INTO candidate_certifications (id, organization_id, candidate_id, name, issuer)
         VALUES ($1, $2, $3, 'AWS Solutions Architect', 'Amazon Web Services')`,
        [certificationId, firstOrganizationId, candidateId],
      );
      await client.query(
        `INSERT INTO candidate_notes (id, organization_id, candidate_id, author_membership_id, body)
         VALUES ($1, $2, $3, $4, 'Strong communicator with deep TypeScript experience.')`,
        [noteId, firstOrganizationId, candidateId, firstMembershipId],
      );
      await client.query(
        `INSERT INTO candidate_job_matches (id, organization_id, candidate_id, job_id, overall_score, match_label, updated_at)
         VALUES ($1, $2, $3, $4, 88.5, 'Strong Match', now())`,
        [matchId, firstOrganizationId, candidateId, jobId],
      );
      await client.query(
        `INSERT INTO requirement_matches (id, organization_id, candidate_job_match_id, requirement_id, match_status, score, confidence)
         VALUES ($1, $2, $3, $4, 'STRONG_MATCH', 92.0, 0.9)`,
        [requirementMatchId, firstOrganizationId, matchId, requirementId],
      );
      await client.query(
        `INSERT INTO shortlists (id, organization_id, job_id, name, updated_at)
         VALUES ($1, $2, $3, 'Top candidates', now())`,
        [shortlistId, firstOrganizationId, jobId],
      );
      await client.query(
        `INSERT INTO shortlist_candidates (id, organization_id, shortlist_id, candidate_id)
         VALUES ($1, $2, $3, $4)`,
        [shortlistCandidateId, firstOrganizationId, shortlistId, candidateId],
      );
      await client.query(
        `INSERT INTO audit_logs (id, organization_id, actor_id, action, resource_type, resource_id)
         VALUES ($1, $2, $3, 'CREATED_JOB', 'Job', $4)`,
        [auditLogId, firstOrganizationId, firstUserId, jobId],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    // The seeded organizations, users, and memberships are intentionally left
    // in place: the "last active owner" membership trigger prevents removing an
    // organization while its owner membership exists, and the existing
    // tenant-rls integration suite follows the same no-teardown convention.
    // Seeded rows use random UUIDs, so repeated runs never collide, and RLS
    // keeps prior-run rows invisible to every assertion here.
    await runtime.end();
    await owner.end();
  });

  it('allows same-tenant reads of every recruiting table through the runtime role', async () => {
    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);
      for (const { table, id } of seededRows) {
        await expect(
          client.query(`SELECT id FROM ${table} WHERE id = $1`, [id]),
        ).resolves.toMatchObject({ rowCount: 1 });
      }
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('denies cross-tenant reads across every recruiting table', async () => {
    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await setTenantContext(client, secondUserId, secondOrganizationId);
      // Point lookups by the org-A row id are invisible to org B.
      for (const { table, id } of seededRows) {
        await expect(
          client.query(`SELECT id FROM ${table} WHERE id = $1`, [id]),
        ).resolves.toMatchObject({ rowCount: 0 });
      }
      // A broad scan scoped to org A's organization_id also yields nothing.
      for (const { table } of seededRows) {
        await expect(
          client.query(
            `SELECT count(*)::int AS n FROM ${table} WHERE organization_id = $1`,
            [firstOrganizationId],
          ),
        ).resolves.toMatchObject({ rows: [{ n: 0 }] });
      }
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('denies cross-tenant updates and deletes', async () => {
    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await setTenantContext(client, secondUserId, secondOrganizationId);
      await expect(
        client.query('UPDATE jobs SET status = $1 WHERE id = $2', ['CLOSED', jobId]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await expect(
        client.query('UPDATE candidates SET full_name = $1 WHERE id = $2', [
          'Stolen',
          candidateId,
        ]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await expect(
        client.query('DELETE FROM job_requirements WHERE id = $1', [requirementId]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await expect(
        client.query('DELETE FROM candidate_notes WHERE id = $1', [noteId]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('fails closed without transaction-local context', async () => {
    await expect(runtime.query('SELECT * FROM jobs')).resolves.toMatchObject({
      rowCount: 0,
    });
    await expect(
      runtime.query(
        `INSERT INTO jobs (id, organization_id, title, updated_at)
         VALUES ($1, $2, 'Ghost posting', now())`,
        [randomUUID(), firstOrganizationId],
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('rejects writes that claim another tenant organization_id', async () => {
    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);
      await expect(
        client.query(
          `INSERT INTO jobs (id, organization_id, title, updated_at)
           VALUES ($1, $2, 'Cross-tenant', now())`,
          [randomUUID(), secondOrganizationId],
        ),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('cannot bypass forced RLS with the runtime role', async () => {
    await expect(
      runtime.query('SET row_security = off; SELECT * FROM jobs'),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
