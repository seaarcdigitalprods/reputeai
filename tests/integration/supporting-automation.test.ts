import 'dotenv/config';

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { withTenantRepository } from '@/server/db';
import { disconnectBasePrismaForTests } from '@/server/db/prisma';
import { runManualAutomation } from '@/server/services/supporting-execution';

const execFileAsync = promisify(execFile);
const owner = {
  userId: 'f7ef08aa-92e5-5c79-89aa-682841d1ad4d',
  organizationId: 'f13b83f7-57b7-5d5f-9d0d-76300a5852a2',
};
const statuses = [
  'NEW',
  'ASSIGNED',
  'DRAFTING',
  'AWAITING_APPROVAL',
  'RESPONDED',
  'ESCALATED',
] as const;

async function seed() {
  await execFileAsync('node_modules/.bin/tsx', ['prisma/seed.ts'], {
    cwd: process.cwd(),
    env: process.env,
  });
}

describe.sequential('manual supporting automations', () => {
  beforeAll(seed, 60_000);
  afterAll(disconnectBasePrismaForTests);

  it.each(statuses)(
    'creates a draft without rewinding %s feedback',
    async (startingStatus) => {
      const suffix = randomUUID();
      const keyword = `automation-draft-${suffix}`;
      const fixture = await withTenantRepository(
        owner,
        'automations:write',
        async ({ db, organizationId }) => {
          const location = await db.location.findFirstOrThrow({
            where: { organizationId },
            select: { id: true },
          });
          const feedback = await db.feedbackItem.create({
            data: {
              organizationId,
              locationId: location.id,
              type: 'REVIEW',
              source: 'GOOGLE',
              externalId: `automation-${suffix}`,
              authorName: 'Automation fixture',
              body: `Please review ${keyword}.`,
              rating: 3,
              publishedAt: new Date(),
              status: startingStatus,
              urgency: 'NONE',
            },
            select: { id: true },
          });
          const rule = await db.automationRule.create({
            data: {
              organizationId,
              name: `Draft ${startingStatus}`,
              position: 10_000 + statuses.indexOf(startingStatus),
              trigger: 'KEYWORD_MATCH',
              conditions: { keyword },
              actions: ['CREATE_DRAFT'],
            },
            select: { id: true },
          });
          return { feedbackId: feedback.id, ruleId: rule.id };
        },
      );

      const result = await runManualAutomation(owner, fixture.ruleId);
      expect(result).toMatchObject({ ok: true, status: 'SUCCEEDED', published: false });

      const persisted = await withTenantRepository(
        owner,
        'automations:read',
        async ({ db, organizationId }) => {
          const feedback = await db.feedbackItem.findFirstOrThrow({
            where: { id: fixture.feedbackId, organizationId },
            select: { status: true },
          });
          const drafts = await db.responseDraft.findMany({
            where: { organizationId, feedbackItemId: fixture.feedbackId },
            select: { id: true },
          });
          return { feedback, drafts };
        },
      );

      expect(persisted.drafts).toHaveLength(1);
      expect(persisted.feedback.status).toBe(
        ['NEW', 'ASSIGNED'].includes(startingStatus) ? 'DRAFTING' : startingStatus,
      );
    },
  );
});
