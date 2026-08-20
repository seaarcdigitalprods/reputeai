import 'dotenv/config';

import { createHash } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

import { PrismaClient } from '../src/generated/prisma/client';
import { evaluateDefaultAlerts } from '../src/server/domain/alerts';
import { ReputationAI } from '../src/server/domain/reputation-ai';
import { ReputationScoreService } from '../src/server/domain/reputation-score';
import {
  DEMO_AS_OF,
  EVERGREEN_EMPLOYEES,
  evergreenCuratedFeedback,
  socialCommentTemplates,
} from './fixtures/evergreen-home-services';
import { canRunDemoSeed } from './fixtures/seed-policy';

const DAY_MS = 86_400_000;
const DEMO_ORGANIZATION_ID = 'f13b83f7-57b7-5d5f-9d0d-76300a5852a2';
const OUTSIDER_ORGANIZATION_ID = '4d1f0f42-e1c7-5c3c-8b80-c1730dd5c0e9';
const DEMO_OWNER_ID = 'f7ef08aa-92e5-5c79-89aa-682841d1ad4d';
const OUTSIDER_ID = '0c7cb415-f294-58bb-a15d-aeb4e1c29277';
const DEMO_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$TiBYLowBBnvHYkHNWZmCtw$xTN/8rN2ZPuiLky+4xkVL46d6Bt+VTKKnJnEZY6xZ20';
const locationIds = {
  Seattle: '0d3e432e-f194-539a-aafd-1f1bf710a5ac',
  Bellevue: '73a6e091-7d82-5cc1-a341-5633a822a23d',
  Redmond: 'f26b8608-d563-5e5c-a9bc-1f8fd04b171a',
} as const;

type LocationName = keyof typeof locationIds;
type SeedFeedback = {
  id: string;
  location: LocationName;
  type: 'REVIEW' | 'SOCIAL_COMMENT';
  source: 'GOOGLE' | 'FACEBOOK' | 'YELP';
  externalId: string;
  authorName: string;
  body: string;
  rating: number | null;
  status:
    | 'NEW'
    | 'ASSIGNED'
    | 'DRAFTING'
    | 'AWAITING_APPROVAL'
    | 'RESPONDED'
    | 'ESCALATED'
    | 'RESOLVED';
  publishedAt: Date;
  assigneeMembershipId: string | null;
};

const idFor = (key: string) => {
  const digest = createHash('sha256').update(key).digest('hex');
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
};
const daysBeforeDemo = (days: number) => new Date(DEMO_AS_OF.getTime() - days * DAY_MS);
const chunks = <Value>(values: readonly Value[], size = 250) =>
  Array.from({ length: Math.ceil(values.length / size) }, (_, index) =>
    values.slice(index * size, (index + 1) * size),
  );

function generatedReview(location: LocationName, index: number): SeedFeedback {
  const employee = EVERGREEN_EMPLOYEES[index % EVERGREEN_EMPLOYEES.length];
  const ratings = [5, 5, 5, 4, 5, 4, 3, 5, 2, 5, 4, 1] as const;
  const rating = ratings[index % ratings.length];
  const status =
    rating <= 2
      ? (['NEW', 'ASSIGNED', 'DRAFTING', 'ESCALATED'] as const)[index % 4]
      : (['RESPONDED', 'RESOLVED', 'NEW', 'DRAFTING', 'AWAITING_APPROVAL'] as const)[
          index % 5
        ];
  const body =
    rating >= 4
      ? `${employee} provided professional heating service, explained the repair clearly, and made scheduling easy.`
      : rating === 3
        ? `The heating repair was completed, but the appointment ran late and communication about the bill could be better.`
        : `Our furnace repair failed and the delayed response has been stressful. Please call about the service and billing.`;
  return {
    id: idFor(`evergreen:review:${location}:${index}`),
    location,
    type: 'REVIEW',
    source: index % 7 === 0 ? 'YELP' : index % 5 === 0 ? 'FACEBOOK' : 'GOOGLE',
    externalId: `evergreen-${location.toLowerCase()}-review-${String(index + 1).padStart(4, '0')}`,
    authorName: `${location} Customer ${String(index + 1).padStart(4, '0')}`,
    body,
    rating,
    status,
    publishedAt: daysBeforeDemo((index * 17 + location.length * 11) % 360),
    assigneeMembershipId:
      status === 'NEW'
        ? null
        : idFor(`evergreen:membership:${index % 2 ? 'manager' : 'responder'}`),
  };
}

function buildFeedback(): SeedFeedback[] {
  const curated = evergreenCuratedFeedback.map((fixture, index): SeedFeedback => ({
    id: idFor(`evergreen:curated:${index}`),
    location: fixture.location,
    type: fixture.type ?? 'REVIEW',
    source: fixture.source,
    externalId: `evergreen-curated-${String(index + 1).padStart(3, '0')}`,
    authorName: fixture.authorName,
    body: fixture.body,
    rating: fixture.rating,
    status: fixture.status,
    publishedAt: daysBeforeDemo(index * 3 + 1),
    assigneeMembershipId:
      fixture.status === 'NEW'
        ? null
        : idFor(`evergreen:membership:${index % 2 ? 'manager' : 'responder'}`),
  }));
  const reviewCounts = { Seattle: 678, Bellevue: 486, Redmond: 328 } as const;
  const generated = (Object.keys(reviewCounts) as LocationName[]).flatMap((location) => {
    const curatedReviewCount = curated.filter(
      (item) => item.location === location && item.type === 'REVIEW',
    ).length;
    return Array.from(
      { length: reviewCounts[location] - curatedReviewCount },
      (_, index) => generatedReview(location, index),
    );
  });
  const comments = Array.from({ length: 48 }, (_, index): SeedFeedback => {
    const location = (['Seattle', 'Bellevue', 'Redmond'] as const)[index % 3];
    return {
      id: idFor(`evergreen:facebook-comment:${index}`),
      location,
      type: 'SOCIAL_COMMENT',
      source: 'FACEBOOK',
      externalId: `evergreen-facebook-comment-${String(index + 1).padStart(3, '0')}`,
      authorName: `Facebook Neighbor ${String(index + 1).padStart(3, '0')}`,
      body: socialCommentTemplates[index % socialCommentTemplates.length].replace(
        '{location}',
        location,
      ),
      rating: null,
      status: (['NEW', 'ASSIGNED', 'RESPONDED', 'RESOLVED'] as const)[index % 4],
      publishedAt: daysBeforeDemo(index + 2),
      assigneeMembershipId:
        index % 4 === 0 ? null : idFor('evergreen:membership:responder'),
    };
  });
  return [...curated, ...generated, ...comments];
}

async function inTenant(
  prisma: PrismaClient,
  userId: string,
  organizationId: string,
  work: (db: PrismaClient) => Promise<void>,
) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await prisma.$transaction(
        async (transaction) => {
          await transaction.$executeRaw`
            SELECT set_config('app.user_id', ${userId}, true),
                   set_config('app.organization_id', ${organizationId}, true)
          `;
          await work(transaction as unknown as PrismaClient);
        },
        { maxWait: 10_000, timeout: 60_000 },
      );
      return;
    } catch (error) {
      if (!String(error).includes('deadlock detected') || attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}

async function seedEvergreen(prisma: PrismaClient) {
  const ownerMembershipId = idFor('evergreen:membership:owner');
  const managerMembershipId = idFor('evergreen:membership:manager');
  const responderMembershipId = idFor('evergreen:membership:responder');
  const viewerMembershipId = idFor('evergreen:membership:viewer');
  const managerId = idFor('evergreen:user:manager');
  const responderId = idFor('evergreen:user:responder');
  const viewerId = idFor('evergreen:user:viewer');
  const feedback = buildFeedback();

  await prisma.user.upsert({
    where: { email: 'demo.owner@evergreenhomes.test' },
    update: { name: 'Alex Evergreen', passwordHash: DEMO_PASSWORD_HASH },
    create: {
      id: DEMO_OWNER_ID,
      email: 'demo.owner@evergreenhomes.test',
      name: 'Alex Evergreen',
      passwordHash: DEMO_PASSWORD_HASH,
    },
  });
  await prisma.user.upsert({
    where: { email: 'maya@evergreenhomes.test' },
    update: { name: 'Maya Patel', passwordHash: DEMO_PASSWORD_HASH },
    create: {
      id: managerId,
      email: 'maya@evergreenhomes.test',
      name: 'Maya Patel',
      passwordHash: DEMO_PASSWORD_HASH,
    },
  });
  await prisma.user.upsert({
    where: { email: 'jordan@evergreenhomes.test' },
    update: { name: 'Jordan Kim', passwordHash: DEMO_PASSWORD_HASH },
    create: {
      id: responderId,
      email: 'jordan@evergreenhomes.test',
      name: 'Jordan Kim',
      passwordHash: DEMO_PASSWORD_HASH,
    },
  });
  await prisma.user.upsert({
    where: { email: 'viewer@evergreenhomes.test' },
    update: { name: 'Riley Morgan', passwordHash: DEMO_PASSWORD_HASH },
    create: {
      id: viewerId,
      email: 'viewer@evergreenhomes.test',
      name: 'Riley Morgan',
      passwordHash: DEMO_PASSWORD_HASH,
    },
  });

  await inTenant(prisma, DEMO_OWNER_ID, DEMO_ORGANIZATION_ID, async (db) => {
    // Delete child rows explicitly because several cross-tenant integrity links are RESTRICT.
    // Audit history is intentionally append-only: it is never deleted here, so a concurrent
    // suite's runtime audit rows survive a re-seed. Deterministic fixture IDs plus
    // skipDuplicates below keep the seeded fixture set idempotent (zero net new rows).
    await db.notificationPreference.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.reviewRequestStatusEvent.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.reviewRequest.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.automationRun.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.automationRule.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.alert.deleteMany({ where: { organizationId: DEMO_ORGANIZATION_ID } });
    await db.alertRule.deleteMany({ where: { organizationId: DEMO_ORGANIZATION_ID } });
    await db.connectorSyncRun.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.connectorConnection.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.insightCard.deleteMany({ where: { organizationId: DEMO_ORGANIZATION_ID } });
    await db.reputationScoreSnapshot.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    // Schema hardening prevents a response from being removed while its feedback is
    // marked RESPONDED. Resolve those rows before replacing the fixture graph.
    await db.feedbackItem.updateMany({
      where: { organizationId: DEMO_ORGANIZATION_ID, status: 'RESPONDED' },
      data: { status: 'RESOLVED' },
    });
    await db.publishedResponse.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.responseDraft.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.feedbackAnalysis.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.internalNote.deleteMany({ where: { organizationId: DEMO_ORGANIZATION_ID } });
    await db.feedbackAssignmentEvent.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.feedbackItem.deleteMany({ where: { organizationId: DEMO_ORGANIZATION_ID } });
    await db.location.deleteMany({ where: { organizationId: DEMO_ORGANIZATION_ID } });
    await db.onboardingProgress.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.organizationSettings.deleteMany({
      where: { organizationId: DEMO_ORGANIZATION_ID },
    });
    await db.organization.upsert({
      where: { id: DEMO_ORGANIZATION_ID },
      create: {
        id: DEMO_ORGANIZATION_ID,
        slug: 'evergreen-home-services',
        name: 'Evergreen Home Services',
        timezone: 'America/Los_Angeles',
      },
      update: {
        slug: 'evergreen-home-services',
        name: 'Evergreen Home Services',
        timezone: 'America/Los_Angeles',
      },
    });
    await Promise.all(
      [
        {
          id: ownerMembershipId,
          organizationId: DEMO_ORGANIZATION_ID,
          userId: DEMO_OWNER_ID,
          role: 'OWNER',
          status: 'ACTIVE',
        },
        {
          id: managerMembershipId,
          organizationId: DEMO_ORGANIZATION_ID,
          userId: managerId,
          role: 'MANAGER',
          status: 'ACTIVE',
        },
        {
          id: responderMembershipId,
          organizationId: DEMO_ORGANIZATION_ID,
          userId: responderId,
          role: 'RESPONDER',
          status: 'ACTIVE',
        },
        {
          id: viewerMembershipId,
          organizationId: DEMO_ORGANIZATION_ID,
          userId: viewerId,
          role: 'VIEWER',
          status: 'ACTIVE',
        },
      ].map((membership) =>
        db.membership.upsert({
          where: {
            organizationId_userId: {
              organizationId: DEMO_ORGANIZATION_ID,
              userId: membership.userId,
            },
          },
          create: membership,
          update: { role: membership.role, status: membership.status },
        }),
      ),
    );
    await db.organizationSettings.create({
      data: {
        id: idFor('evergreen:settings'),
        organizationId: DEMO_ORGANIZATION_ID,
        timezone: 'America/Los_Angeles',
        serviceCategory: 'Home Services',
        website: 'https://evergreenhomes.example.test',
        brandVoice: 'Warm, clear, accountable, and practical.',
        responseGuidelines:
          'Acknowledge concerns, never promise a specific outcome, and move safety issues offline immediately.',
        wordsToUse: ['thank you', 'team', 'care'],
        wordsToAvoid: ['guarantee', 'fault'],
        defaultSignOff: '— Evergreen Home Services',
        employeeNames: EVERGREEN_EMPLOYEES,
      },
    });
    await db.onboardingProgress.create({
      data: {
        id: idFor('evergreen:onboarding'),
        organizationId: DEMO_ORGANIZATION_ID,
        currentStep: 6,
        completedSteps: [1, 2, 3, 4, 5, 6],
        completedAt: DEMO_AS_OF,
      },
    });
    await db.location.createMany({
      data: (Object.keys(locationIds) as LocationName[]).map((name) => ({
        id: locationIds[name],
        organizationId: DEMO_ORGANIZATION_ID,
        name: `${name} Home Services`,
        addressLine1:
          name === 'Seattle'
            ? '1201 3rd Avenue'
            : name === 'Bellevue'
              ? '10900 NE 4th Street'
              : '8200 164th Avenue NE',
        city: name,
        region: 'WA',
        postalCode:
          name === 'Seattle' ? '98101' : name === 'Bellevue' ? '98004' : '98052',
        timezone: 'America/Los_Angeles',
        publicPhone: '206-555-0148',
      })),
    });
    for (const batch of chunks(feedback)) {
      await db.feedbackItem.createMany({
        data: batch.map((item) => ({
          organizationId: DEMO_ORGANIZATION_ID,
          id: item.id,
          locationId: locationIds[item.location],
          type: item.type,
          source: item.source,
          externalId: item.externalId,
          authorName: item.authorName,
          body: item.body,
          rating: item.rating,
          permalink: `https://demo.reputeai.test/${item.source.toLowerCase()}/${item.externalId}`,
          parentExternalId:
            item.type === 'SOCIAL_COMMENT'
              ? `evergreen-facebook-post-${item.location.toLowerCase()}`
              : null,
          threadExternalId:
            item.type === 'SOCIAL_COMMENT'
              ? `evergreen-facebook-post-${item.location.toLowerCase()}`
              : null,
          publishedAt: item.publishedAt,
          status: item.status,
          urgency:
            item.rating === 1
              ? 'CRITICAL'
              : item.rating === 2
                ? 'HIGH'
                : item.status === 'DRAFTING'
                  ? 'MEDIUM'
                  : 'LOW',
          assigneeMembershipId: item.assigneeMembershipId,
        })),
      });
    }
    const analyses = feedback.map((item) => {
      const analysis = ReputationAI.analyzeFeedback({
        id: item.id,
        body: item.body,
        rating: item.rating,
        employeeNames: EVERGREEN_EMPLOYEES,
      });
      return {
        id: idFor(`evergreen:analysis:${item.id}`),
        organizationId: DEMO_ORGANIZATION_ID,
        feedbackItemId: item.id,
        version: 1,
        provider: 'reputeai-rules',
        modelVersion: analysis.version,
        sentimentScore: analysis.sentimentScore,
        sentimentLevel: analysis.sentimentLevel,
        topics: analysis.topics,
        employeeMentions: analysis.employeePraise.map((praise) => praise.employeeName),
        urgency: analysis.safetyFlags.length
          ? 'HIGH'
          : item.rating !== null && item.rating <= 2
            ? 'MEDIUM'
            : 'NONE',
        safetyFlags: analysis.safetyFlags,
        matchedRuleIds: analysis.evidence.map((evidence) => evidence.ruleId),
        fallbackUsed: false,
        metadata: {
          stableHash: analysis.stableHash,
          employeePraise: analysis.employeePraise,
          evidence: analysis.evidence,
        },
      };
    });
    for (const batch of chunks(analyses))
      await db.feedbackAnalysis.createMany({ data: batch });
    const responseItems = feedback
      .filter(
        (item) =>
          item.type === 'REVIEW' &&
          ['RESPONDED', 'RESOLVED', 'AWAITING_APPROVAL'].includes(item.status),
      )
      .slice(0, 120);
    for (const item of responseItems) {
      const analysis = analyses.find(
        (candidate) => candidate.feedbackItemId === item.id,
      )!;
      const safetyFlags = analysis.safetyFlags;
      const draftId = idFor(`evergreen:draft:${item.id}`);
      await db.responseDraft.create({
        data: {
          id: draftId,
          organizationId: DEMO_ORGANIZATION_ID,
          feedbackItemId: item.id,
          variant: 'PROFESSIONAL',
          text: ReputationAI.generateResponseVariants({
            reviewerName: item.authorName,
            reviewBody: item.body,
            rating: item.rating,
            brandName: 'Evergreen Home Services',
            signOff: '— Evergreen Home Services',
            safetyFlags,
          }).variants[0].text,
          revision: 1,
          safetyFlags,
          acknowledgedAt: safetyFlags.length ? DEMO_AS_OF : null,
          acknowledgedById: safetyFlags.length ? managerMembershipId : null,
          authorMembershipId: responderMembershipId,
          provider: 'reputeai-rules',
        },
      });
      if (item.status !== 'AWAITING_APPROVAL')
        await db.publishedResponse.create({
          data: {
            id: idFor(`evergreen:published:${item.id}`),
            organizationId: DEMO_ORGANIZATION_ID,
            feedbackItemId: item.id,
            responseDraftId: draftId,
            idempotencyKey: `seed-publish-${item.id}`,
            status: 'PUBLISHED',
            connectorResult: { source: item.source, seeded: true },
            externalResponseId: `seed-response-${item.externalId}`,
            publishedAt: new Date(item.publishedAt.getTime() + 6 * 3_600_000),
          },
        });
    }
    await db.feedbackAssignmentEvent.createMany({
      data: feedback
        .filter((item) => item.assigneeMembershipId)
        .slice(0, 160)
        .map((item) => ({
          id: idFor(`evergreen:assignment:${item.id}`),
          organizationId: DEMO_ORGANIZATION_ID,
          feedbackItemId: item.id,
          assignedMembershipId: item.assigneeMembershipId,
          actorMembershipId: managerMembershipId,
          createdAt: new Date(item.publishedAt.getTime() + 3_600_000),
        })),
    });
    await db.internalNote.createMany({
      data: feedback
        .filter((item) => item.rating !== null && item.rating <= 2)
        .slice(0, 36)
        .map((item, index) => ({
          id: idFor(`evergreen:note:${item.id}`),
          organizationId: DEMO_ORGANIZATION_ID,
          feedbackItemId: item.id,
          authorMembershipId: index % 2 ? managerMembershipId : responderMembershipId,
          body:
            index % 3 === 0
              ? 'Called customer; document the service timeline before responding.'
              : 'Review the work order and confirm the next available follow-up appointment.',
          createdAt: new Date(item.publishedAt.getTime() + 2 * 3_600_000),
        })),
    });
    const alertRules = [
      {
        id: idFor('evergreen:alert-rule:one-star'),
        name: 'One-star review',
        severity: 'CRITICAL' as const,
      },
      {
        id: idFor('evergreen:alert-rule:safety'),
        name: 'Safety keywords',
        severity: 'CRITICAL' as const,
      },
      {
        id: idFor('evergreen:alert-rule:refund'),
        name: 'Refund request',
        severity: 'REVIEW_NEEDED' as const,
      },
    ];
    await db.alertRule.createMany({
      data: alertRules.map((rule) => ({
        ...rule,
        organizationId: DEMO_ORGANIZATION_ID,
        enabled: true,
        ruleVersion: 'default-v1',
        definition: { seeded: true },
      })),
    });
    const alerts = feedback.flatMap((item) => {
      const analysis = analyses.find(
        (candidate) => candidate.feedbackItemId === item.id,
      )!;
      return evaluateDefaultAlerts({
        feedbackId: item.id,
        type: item.type,
        rating: item.rating,
        sentimentLevel: analysis.sentimentLevel,
        body: item.body,
        publishedAt: item.publishedAt,
        publishedResponseAt: responseItems.some(
          (candidate) =>
            candidate.id === item.id && candidate.status !== 'AWAITING_APPROVAL',
        )
          ? new Date(item.publishedAt.getTime() + 6 * 3_600_000)
          : null,
        now: DEMO_AS_OF,
      }).map((candidate) => ({
        id: idFor(`evergreen:alert:${candidate.dedupeKey}`),
        organizationId: DEMO_ORGANIZATION_ID,
        alertRuleId: candidate.ruleId.includes('refund')
          ? alertRules[2].id
          : candidate.ruleId.includes('safety')
            ? alertRules[1].id
            : alertRules[0].id,
        feedbackItemId: item.id,
        severity: candidate.severity,
        status: item.status === 'RESOLVED' ? ('RESOLVED' as const) : ('OPEN' as const),
        dedupeKey: candidate.dedupeKey,
        title: candidate.ruleId.replaceAll('.', ' '),
        evidence: { message: candidate.evidence, ruleVersion: candidate.ruleVersion },
      }));
    });
    for (const batch of chunks(alerts)) await db.alert.createMany({ data: batch });
    const automationRules = [
      {
        id: idFor('evergreen:automation:low-rating'),
        name: 'Route low ratings',
        position: 0,
        trigger: 'LOW_RATING' as const,
        actions: ['CREATE_ALERT', 'ASSIGN_MEMBER'] as const,
      },
      {
        id: idFor('evergreen:automation:unanswered'),
        name: 'Escalate unanswered negatives',
        position: 1,
        trigger: 'UNANSWERED_AGE' as const,
        actions: ['CREATE_ALERT', 'SET_STATUS'] as const,
      },
    ];
    await db.automationRule.createMany({
      data: automationRules.map((rule) => ({
        ...rule,
        organizationId: DEMO_ORGANIZATION_ID,
        enabled: true,
        conditions:
          rule.trigger === 'UNANSWERED_AGE'
            ? { unansweredAgeHours: 24 }
            : { ratingAtMost: 2 },
      })),
    });
    await db.automationRun.createMany({
      data: feedback
        .filter((item) => item.rating !== null && item.rating <= 2)
        .slice(0, 48)
        .map((item, index) => ({
          id: idFor(`evergreen:automation-run:${item.id}`),
          organizationId: DEMO_ORGANIZATION_ID,
          automationRuleId: automationRules[index % automationRules.length].id,
          feedbackItemId: item.id,
          triggerVersion: 'seed-v1',
          status: index % 9 === 0 ? 'SKIPPED' : 'SUCCEEDED',
          result: {
            assignedMembershipId: responderMembershipId,
            actions: automationRules[index % automationRules.length].actions,
          },
        })),
    });
    const reviews = feedback
      .filter((item) => item.type === 'REVIEW')
      .map((item) => ({
        id: item.id,
        locationId: locationIds[item.location],
        publishedAt: item.publishedAt,
        rating: item.rating!,
        sentimentScore: analyses.find((analysis) => analysis.feedbackItemId === item.id)!
          .sentimentScore,
        publishedResponseAt: responseItems.some(
          (candidate) =>
            candidate.id === item.id && candidate.status !== 'AWAITING_APPROVAL',
        )
          ? new Date(item.publishedAt.getTime() + 6 * 3_600_000)
          : null,
      }));
    const scoreRows = [
      undefined,
      ...(Object.keys(locationIds) as LocationName[]),
    ].flatMap((scope) =>
      Array.from({ length: 7 }, (_, index) => {
        const asOf = daysBeforeDemo((6 - index) * 14);
        const result = ReputationScoreService.calculate({
          scope: scope ? 'LOCATION' : 'ORGANIZATION',
          scopeId: scope ? locationIds[scope] : DEMO_ORGANIZATION_ID,
          locationId: scope ? locationIds[scope] : undefined,
          activeLocationCount: 3,
          asOf,
          reviews,
        });
        return {
          id: idFor(`evergreen:score:${scope ?? 'organization'}:${asOf.toISOString()}`),
          organizationId: DEMO_ORGANIZATION_ID,
          locationId: scope ? locationIds[scope] : null,
          formulaVersion: result.formulaVersion,
          windowStart: result.window.start,
          windowEnd: result.window.end,
          rawInputs: result.rawInputs,
          components: result.components,
          total: result.score ?? 0,
          previousTotal: result.previousScore,
          provisional: result.provisional,
          calculatedAt: asOf,
        };
      }),
    );
    for (const row of scoreRows) await db.reputationScoreSnapshot.create({ data: row });
    await db.insightCard.createMany({
      data: [
        {
          id: idFor('evergreen:insight:strength'),
          organizationId: DEMO_ORGANIZATION_ID,
          type: 'EMPLOYEE_PRAISE',
          title: 'Technician praise is a clear strength',
          summary:
            'Customers repeatedly name Maya, Jordan, Luis, and Avery for clear explanations and respectful service.',
          evidence: { employees: EVERGREEN_EMPLOYEES },
          recommendedAction: 'Share recent praise with the field team.',
        },
        {
          id: idFor('evergreen:insight:risk'),
          organizationId: DEMO_ORGANIZATION_ID,
          locationId: locationIds.Seattle,
          type: 'RISK',
          title: 'Unanswered negative feedback needs attention',
          summary:
            'Low-rating reviews with billing and response-time concerns remain in triage.',
          evidence: { topics: ['Billing', 'Communication'] },
          recommendedAction: 'Assign an owner and respond within one business day.',
        },
        {
          id: idFor('evergreen:insight:location'),
          organizationId: DEMO_ORGANIZATION_ID,
          type: 'LOCATION_COMPARISON',
          title: 'Compare location response coverage',
          summary:
            'Response coverage varies by location and is reflected in the rolling score.',
          evidence: { locations: Object.keys(locationIds) },
          recommendedAction: 'Review weekly response coverage by location.',
        },
      ],
    });
    const connections = [
      {
        id: idFor('evergreen:connector:google'),
        source: 'GOOGLE' as const,
        label: 'Google Business Profile',
        state: 'CONNECTED' as const,
      },
      {
        id: idFor('evergreen:connector:facebook'),
        source: 'FACEBOOK' as const,
        label: 'Facebook Page',
        state: 'CONNECTED' as const,
      },
      {
        id: idFor('evergreen:connector:yelp'),
        source: 'YELP' as const,
        label: 'Yelp',
        state: 'ERROR' as const,
      },
    ];
    await db.connectorConnection.createMany({
      data: connections.map((connection) => ({
        ...connection,
        organizationId: DEMO_ORGANIZATION_ID,
        capabilities: {
          reviews: true,
          comments: connection.source === 'FACEBOOK',
          publishResponse: connection.source !== 'FACEBOOK',
        },
        config: { demo: true },
        lastSyncedAt: connection.state === 'CONNECTED' ? DEMO_AS_OF : null,
      })),
    });
    await db.connectorSyncRun.createMany({
      data: connections.map((connection, index) => ({
        id: idFor(`evergreen:sync:${connection.id}`),
        organizationId: DEMO_ORGANIZATION_ID,
        connectorConnectionId: connection.id,
        status: index === 2 ? 'FAILED' : 'SUCCEEDED',
        importedCount: index === 0 ? 1492 : index === 1 ? 54 : 310,
        skippedCount: 0,
        error: index === 2 ? 'Demo token requires reconnect.' : null,
        startedAt: daysBeforeDemo(1),
        completedAt: DEMO_AS_OF,
      })),
    });
    const requests = Array.from({ length: 12 }, (_, index) => ({
      id: idFor(`evergreen:request:${index}`),
      organizationId: DEMO_ORGANIZATION_ID,
      locationId: locationIds[(Object.keys(locationIds) as LocationName[])[index % 3]],
      recipientName: `Recent Customer ${index + 1}`,
      recipientContact: `customer${index + 1}@example.test`,
      channel: index % 2 ? ('EMAIL' as const) : ('SMS' as const),
      message:
        'Thank you for choosing Evergreen Home Services. Would you share your experience?',
      consentConfirmedAt: daysBeforeDemo(index + 4),
      status: (['SENT', 'DELIVERED', 'CLICKED', 'REVIEW_RECEIVED'] as const)[index % 4],
      createdById: managerMembershipId,
      createdAt: daysBeforeDemo(index + 4),
    }));
    await db.reviewRequest.createMany({ data: requests });
    await db.reviewRequestStatusEvent.createMany({
      data: requests.flatMap((request) =>
        [
          'SENT',
          ...(request.status !== 'SENT' ? ['DELIVERED'] : []),
          ...(request.status === 'CLICKED' || request.status === 'REVIEW_RECEIVED'
            ? ['CLICKED']
            : []),
          ...(request.status === 'REVIEW_RECEIVED' ? ['REVIEW_RECEIVED'] : []),
        ].map((status, index) => ({
          id: idFor(`evergreen:request-event:${request.id}:${status}`),
          organizationId: DEMO_ORGANIZATION_ID,
          reviewRequestId: request.id,
          status: status as 'SENT' | 'DELIVERED' | 'CLICKED' | 'REVIEW_RECEIVED',
          createdAt: new Date(request.createdAt.getTime() + index * 3_600_000),
        })),
      ),
    });
    await db.notificationPreference.createMany({
      data: [
        {
          id: idFor('evergreen:notifications:owner'),
          organizationId: DEMO_ORGANIZATION_ID,
          membershipId: ownerMembershipId,
          preferences: { criticalAlerts: true, dailyDigest: true },
        },
        {
          id: idFor('evergreen:notifications:responder'),
          organizationId: DEMO_ORGANIZATION_ID,
          membershipId: responderMembershipId,
          preferences: { assignedFeedback: true },
        },
      ],
    });
    await db.auditEvent.createMany({
      data: feedback.slice(0, 80).map((item, index) => ({
        id: idFor(`evergreen:audit:${item.id}`),
        organizationId: DEMO_ORGANIZATION_ID,
        actorUserId: index % 2 ? managerId : DEMO_OWNER_ID,
        action:
          index % 3 === 0
            ? 'feedback.assigned'
            : index % 3 === 1
              ? 'analysis.completed'
              : 'response.published',
        targetType: 'feedback_item',
        targetId: item.id,
        metadata: { seeded: true, externalId: item.externalId },
        requestId: `seed-request-${String(index + 1).padStart(3, '0')}`,
        createdAt: new Date(item.publishedAt.getTime() + 4 * 3_600_000),
      })),
      // Audit events are append-only and never deleted by the seed. Deterministic
      // fixture IDs plus skipDuplicates make a re-seed add zero net new rows even
      // when a parallel test has retained or added its own audit history.
      skipDuplicates: true,
    });
  });
}

async function seedOutsider(prisma: PrismaClient) {
  await prisma.user.upsert({
    where: { email: 'outsider@northstar.test' },
    update: { name: 'Outsider User' },
    create: { id: OUTSIDER_ID, email: 'outsider@northstar.test', name: 'Outsider User' },
  });
  await inTenant(prisma, OUTSIDER_ID, OUTSIDER_ORGANIZATION_ID, async (db) => {
    await db.organization.upsert({
      where: { id: OUTSIDER_ORGANIZATION_ID },
      create: {
        id: OUTSIDER_ORGANIZATION_ID,
        slug: 'northstar-outside',
        name: 'Northstar Plumbing',
        timezone: 'America/Los_Angeles',
      },
      update: {
        slug: 'northstar-outside',
        name: 'Northstar Plumbing',
        timezone: 'America/Los_Angeles',
      },
    });
    const membershipId = idFor('outsider:membership:owner');
    const locationId = idFor('outsider:location');
    await db.membership.upsert({
      where: {
        organizationId_userId: {
          organizationId: OUTSIDER_ORGANIZATION_ID,
          userId: OUTSIDER_ID,
        },
      },
      create: {
        id: membershipId,
        organizationId: OUTSIDER_ORGANIZATION_ID,
        userId: OUTSIDER_ID,
        role: 'OWNER',
        status: 'ACTIVE',
      },
      update: { role: 'OWNER', status: 'ACTIVE' },
    });
    await db.location.upsert({
      where: { id: locationId },
      create: {
        id: locationId,
        organizationId: OUTSIDER_ORGANIZATION_ID,
        name: 'Northstar Seattle',
        timezone: 'America/Los_Angeles',
      },
      update: { name: 'Northstar Seattle', timezone: 'America/Los_Angeles' },
    });
    await db.feedbackItem.upsert({
      where: {
        organizationId_source_externalId: {
          organizationId: OUTSIDER_ORGANIZATION_ID,
          source: 'GOOGLE',
          externalId: 'northstar-private-001',
        },
      },
      create: {
        id: idFor('outsider:feedback'),
        organizationId: OUTSIDER_ORGANIZATION_ID,
        locationId,
        type: 'REVIEW',
        source: 'GOOGLE',
        externalId: 'northstar-private-001',
        authorName: 'Private Customer',
        body: 'This tenant exists only to verify tenant isolation.',
        rating: 5,
        publishedAt: daysBeforeDemo(1),
        status: 'NEW',
        urgency: 'NONE',
      },
      update: {
        body: 'This tenant exists only to verify tenant isolation.',
        rating: 5,
        publishedAt: daysBeforeDemo(1),
        status: 'NEW',
        urgency: 'NONE',
      },
    });
  });
}

async function main() {
  if (!canRunDemoSeed(process.env))
    throw new Error('Demo seed is disabled in production unless ALLOW_DEMO_SEED=true.');
  const databaseUrl = process.env.DATABASE_MIGRATION_URL;
  if (!databaseUrl)
    throw new Error('DATABASE_MIGRATION_URL is required to seed demo fixtures.');
  const pool = new Pool({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    await seedEvergreen(prisma);
    await seedOutsider(prisma);
    console.info(
      'Seeded Evergreen Home Services: 1,492 reviews across Seattle (678), Bellevue (486), and Redmond (328), plus Facebook comments.',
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
