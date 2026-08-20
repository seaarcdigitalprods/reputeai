import 'dotenv/config';

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  loadDashboardPageData,
  loadInboxPageData,
  loadInsightsPageData,
} from '@/app/app/[orgSlug]/page-loaders';
import { resolveUserOrganization } from '@/lib/auth/session';
import type { resolveSessionOrganization as ResolveSessionOrganization } from '@/lib/auth/session';
import { observeTenantRepositoryTransactions } from '@/server/db';
import { disconnectBasePrismaForTests } from '@/server/db/prisma';

const execFileAsync = promisify(execFile);
type RouteResolver = typeof ResolveSessionOrganization;
const owner: Awaited<ReturnType<typeof ResolveSessionOrganization>> = {
  userId: 'f7ef08aa-92e5-5c79-89aa-682841d1ad4d',
  organizationId: 'f13b83f7-57b7-5d5f-9d0d-76300a5852a2',
  organizationSlug: 'evergreen-home-services',
  role: 'OWNER',
  organizations: [
    {
      id: 'f13b83f7-57b7-5d5f-9d0d-76300a5852a2',
      slug: 'evergreen-home-services',
      role: 'OWNER',
    },
  ],
};

async function seed(): Promise<void> {
  await execFileAsync('node_modules/.bin/tsx', ['prisma/seed.ts'], {
    cwd: process.cwd(),
    env: process.env,
  });
}

async function expectOneTenantTransaction(
  load: (resolveOrganization: RouteResolver) => Promise<void>,
): Promise<void> {
  let transactionCount = 0;
  const resolveOrganization = vi.fn<RouteResolver>((organizationSlug) =>
    resolveUserOrganization(owner.userId, organizationSlug),
  );
  const stopObserving = observeTenantRepositoryTransactions(() => {
    transactionCount += 1;
  });

  try {
    await load(resolveOrganization);
  } finally {
    stopObserving();
  }

  expect(resolveOrganization).toHaveBeenCalledOnce();
  expect(resolveOrganization).toHaveBeenCalledWith(owner.organizationSlug);
  expect(transactionCount).toBe(1);
}

describe.sequential('one tenant transaction per organization page request', () => {
  beforeAll(seed, 60_000);
  afterAll(disconnectBasePrismaForTests);

  it('loads dashboard membership resolution and reads in one tenant transaction', async () => {
    await expectOneTenantTransaction(async (resolveSessionOrganization) => {
      const result = await loadDashboardPageData(
        owner.organizationSlug,
        { range: '7' },
        { resolveSessionOrganization },
      );

      expect(result.session.organizationId).toBe(owner.organizationId);
      expect(result.data.organization.slug).toBe(owner.organizationSlug);
      expect(result.data.kpis.totalReviews).toBeGreaterThan(0);
    });
  });

  it('loads inbox membership resolution and reads in one tenant transaction', async () => {
    await expectOneTenantTransaction(async (resolveSessionOrganization) => {
      const result = await loadInboxPageData(
        owner.organizationSlug,
        { page: '1', urgency: 'CRITICAL' },
        { resolveSessionOrganization },
      );

      expect(result.session.organizationId).toBe(owner.organizationId);
      expect(result.data.filters.memberships).not.toHaveLength(0);
      expect(result.data.items.every((item) => item.urgency === 'CRITICAL')).toBe(true);
    });
  });

  it('loads AI Insights membership resolution and reads in one tenant transaction', async () => {
    await expectOneTenantTransaction(async (resolveSessionOrganization) => {
      const result = await loadInsightsPageData(owner.organizationSlug, {
        resolveSessionOrganization,
      });

      expect(result.session.organizationId).toBe(owner.organizationId);
      expect(result.data.cards).not.toHaveLength(0);
      expect(result.data.urgentReviews).toBeGreaterThanOrEqual(0);
    });
  });
});
