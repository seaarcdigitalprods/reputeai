import 'dotenv/config';

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { verifyPassword } from '@/lib/auth/password';
import {
  disconnectBasePrismaForTests,
  getBasePrisma,
  getIdentityPrisma,
} from '@/server/db/prisma';
import { canRunDemoSeed } from '../../prisma/fixtures/seed-policy';
import {
  getDashboardData,
  getFeedbackDetail,
  getInboxPage,
} from '@/server/services/tenant-queries';

const execFileAsync = promisify(execFile);
const owner = {
  userId: 'f7ef08aa-92e5-5c79-89aa-682841d1ad4d',
  organizationId: 'f13b83f7-57b7-5d5f-9d0d-76300a5852a2',
};
const outsider = {
  userId: '0c7cb415-f294-58bb-a15d-aeb4e1c29277',
  organizationId: '4d1f0f42-e1c7-5c3c-8b80-c1730dd5c0e9',
};

async function seed(): Promise<void> {
  await execFileAsync('node_modules/.bin/tsx', ['prisma/seed.ts'], {
    cwd: process.cwd(),
    env: process.env,
  });
}

describe.sequential('pinned Evergreen demo queries', () => {
  beforeAll(seed, 60_000);
  afterAll(disconnectBasePrismaForTests);

  it('seeds exact review totals, locations, and realistic social comments', async () => {
    const prisma = getBasePrisma();
    const counts = await prisma.$transaction(async (db) => {
      await db.$executeRaw`SELECT set_config('app.user_id', ${owner.userId}, true), set_config('app.organization_id', ${owner.organizationId}, true)`;
      return Promise.all([
        db.feedbackItem.count({
          where: { organizationId: owner.organizationId, type: 'REVIEW' },
        }),
        db.feedbackItem.groupBy({
          by: ['locationId'],
          where: { organizationId: owner.organizationId, type: 'REVIEW' },
          _count: true,
        }),
        db.feedbackItem.count({
          where: {
            organizationId: owner.organizationId,
            type: 'SOCIAL_COMMENT',
            source: 'FACEBOOK',
          },
        }),
        db.feedbackItem.count({
          where: {
            organizationId: owner.organizationId,
            body: { contains: 'Maya Patel' },
          },
        }),
      ]);
    });
    expect(counts[0]).toBe(1492);
    expect(counts[1].map((item) => item._count).sort((a, b) => b - a)).toEqual([
      678, 486, 328,
    ]);
    expect(counts[2]).toBeGreaterThanOrEqual(48);
    expect(counts[3]).toBeGreaterThan(0);
  });

  it('is idempotent when seeded twice', async () => {
    const prisma = getBasePrisma();
    const countAudits = () =>
      prisma.$transaction(async (db) => {
        await db.$executeRaw`SELECT set_config('app.user_id', ${owner.userId}, true), set_config('app.organization_id', ${owner.organizationId}, true)`;
        return db.auditEvent.count({ where: { organizationId: owner.organizationId } });
      });
    // A concurrent suite sharing this database may have already added Evergreen
    // audit events, so assert only that a re-seed adds zero net new rows rather
    // than an absolute count. The seed keeps audit history append-only.
    const auditCountBefore = await countAudits();
    await seed();
    const dashboard = await getDashboardData(owner, {
      now: new Date('2026-08-20T12:00:00.000Z'),
    });
    expect(
      dashboard.locationComparison.reduce((total, item) => total + item.reviewCount, 0),
    ).toBe(dashboard.kpis.reviewCount);
    expect(dashboard.rollingScore.label).toBe('Reputation Score · Rolling 90 days');
    expect(dashboard.kpis.totalReviews).toBe(1492);
    expect(dashboard.kpis.averageResponseHours).not.toBeNull();
    expect(
      dashboard.ratingDistribution.reduce((total, item) => total + item.count, 0),
    ).toBeGreaterThan(0);
    expect(await countAudits()).toBe(auditCountBefore);
  });

  it('keeps the rolling score and current-month metric independent of range controls', async () => {
    const now = new Date('2026-08-20T12:00:00.000Z');
    const [lastWeek, lastQuarter] = await Promise.all([
      getDashboardData(owner, { rangeDays: 7, now }),
      getDashboardData(owner, { rangeDays: 90, now }),
    ]);

    expect(lastWeek.rollingScore).toMatchObject({
      score: lastQuarter.rollingScore.score,
      previousScore: lastQuarter.rollingScore.previousScore,
      scoreDelta: lastQuarter.rollingScore.scoreDelta,
      window: lastQuarter.rollingScore.window,
    });
    expect(lastWeek.kpis.reviewsThisMonth).toBe(lastQuarter.kpis.reviewsThisMonth);
    expect(lastWeek.range).toMatchObject({
      days: 7,
      timeZone: 'America/Los_Angeles',
    });
    expect(lastQuarter.range).toMatchObject({ days: 90 });
  });

  it('seeds Argon2id credentials for every documented Evergreen role', async () => {
    const users = await getIdentityPrisma().user.findMany({
      where: {
        email: {
          in: [
            'demo.owner@evergreenhomes.test',
            'maya@evergreenhomes.test',
            'jordan@evergreenhomes.test',
            'viewer@evergreenhomes.test',
          ],
        },
      },
      select: { email: true, passwordHash: true },
    });
    expect(users.map((user) => user.email).sort()).toEqual([
      'demo.owner@evergreenhomes.test',
      'jordan@evergreenhomes.test',
      'maya@evergreenhomes.test',
      'viewer@evergreenhomes.test',
    ]);
    await expect(
      Promise.all(
        users.map((user) => verifyPassword(user.passwordHash!, 'EvergreenDemo!2026')),
      ),
    ).resolves.toEqual([true, true, true, true]);
  });

  it('uses organization-local calendar buckets and selected-range definitions', async () => {
    const dashboard = await getDashboardData(owner, {
      now: new Date('2026-08-20T02:00:00.000Z'),
      rangeDays: 7,
    });
    expect(dashboard.organization.timezone).toBe('America/Los_Angeles');
    expect(dashboard.range).toMatchObject({
      days: 7,
      timeZone: 'America/Los_Angeles',
    });
    expect(dashboard.trend.map((item) => item.date)).toEqual([
      '2026-08-13',
      '2026-08-14',
      '2026-08-15',
      '2026-08-16',
      '2026-08-17',
      '2026-08-18',
      '2026-08-19',
    ]);
    expect(
      dashboard.ratingDistribution.reduce((total, item) => total + item.count, 0),
    ).toBe(dashboard.kpis.reviewCount);
    expect(
      dashboard.locationComparison.reduce((total, item) => total + item.reviewCount, 0),
    ).toBe(dashboard.kpis.reviewCount);
    expect(dashboard.kpis.totalReviews).toBe(1492);
    expect(dashboard.rollingScoreComparison.previous).not.toBeNull();
  });

  it('requires the exact production demo-seed override', async () => {
    expect(canRunDemoSeed({ NODE_ENV: 'production' })).toBe(false);
    expect(canRunDemoSeed({ NODE_ENV: 'production', ALLOW_DEMO_SEED: 'TRUE' })).toBe(
      false,
    );
    expect(canRunDemoSeed({ NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true' })).toBe(
      true,
    );
    await expect(
      execFileAsync('node_modules/.bin/tsx', ['prisma/seed.ts'], {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'production', ALLOW_DEMO_SEED: 'TRUE' },
      }),
    ).rejects.toMatchObject({ stderr: expect.stringContaining('ALLOW_DEMO_SEED=true') });
  });

  it('filters and paginates inbox rows from tenant-owned data', async () => {
    const critical = await getInboxPage(owner, { urgency: 'CRITICAL', pageSize: 5 });
    expect(critical.total).toBeGreaterThan(0);
    expect(critical.items).toHaveLength(5);
    expect(critical.items.every((item) => item.urgency === 'CRITICAL')).toBe(true);

    const searched = await getInboxPage(owner, { search: 'Maya Patel', pageSize: 50 });
    expect(searched.total).toBeGreaterThan(0);
    expect(
      searched.items.every(
        (item) =>
          item.body?.includes('Maya Patel') || item.authorName?.includes('Maya Patel'),
      ),
    ).toBe(true);

    const detail = await getFeedbackDetail(owner, searched.items[0].id);
    expect(detail?.feedback.organizationId).toBe(owner.organizationId);
    expect(detail?.analysis.length).toBeGreaterThan(0);
  });

  it('never returns Evergreen records for the outsider tenant', async () => {
    const externalId = 'evergreen-curated-001';
    const outsiderInbox = await getInboxPage(outsider, {
      search: externalId,
      pageSize: 25,
    });
    const outsiderDashboard = await getDashboardData(outsider, {
      now: new Date('2026-08-20T12:00:00.000Z'),
    });
    expect(outsiderInbox.total).toBe(0);
    expect(outsiderDashboard.locationComparison).toHaveLength(1);
    expect(outsiderDashboard.locationComparison[0].reviewCount).toBe(1);
  });

  it('denies a user who attempts to select another organization', async () => {
    await expect(
      getDashboardData({ userId: owner.userId, organizationId: outsider.organizationId }),
    ).rejects.toThrow('Tenant access denied.');
  });
});
