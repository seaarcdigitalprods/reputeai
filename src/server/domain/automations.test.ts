import { describe, expect, it } from 'vitest';

import { automationIdempotencyKey, evaluateAutomations } from './automations';

const feedback = {
  id: 'feedback-1',
  status: 'NEW' as const,
  rating: 1,
  body: 'Please refund this unsafe repair.',
  publishedAt: new Date('2026-08-16T00:00:00.000Z'),
  publishedResponseAt: null,
  now: new Date('2026-08-19T00:00:00.000Z'),
};
const rules = [
  {
    id: 'second',
    enabled: true,
    order: 2,
    trigger: 'KEYWORD_MATCH' as const,
    triggerVersion: 'v1',
    keyword: 'refund',
    actions: [{ type: 'CREATE_DRAFT' as const }],
  },
  {
    id: 'first',
    enabled: true,
    order: 1,
    trigger: 'LOW_RATING' as const,
    triggerVersion: 'v1',
    actions: [{ type: 'CREATE_ALERT' as const }],
  },
];

describe('automation evaluator', () => {
  it('evaluates enabled matching rules in order with deterministic idempotency keys', () => {
    const result = evaluateAutomations({ rules, feedback });
    expect(result.runs.map((run) => run.ruleId)).toEqual(['first', 'second']);
    expect(result.runs.every((run) => run.status === 'READY')).toBe(true);
    expect(result.runs[0].idempotencyKey).toBe(
      automationIdempotencyKey('first', 'feedback-1', 'v1'),
    );
  });

  it('skips replayed and self-originated rules without a publish action', () => {
    const replay = automationIdempotencyKey('first', 'feedback-1', 'v1');
    const result = evaluateAutomations({
      rules,
      feedback: { ...feedback, originatingRuleId: 'second' },
      completedIdempotencyKeys: [replay],
    });
    expect(result.runs.map((run) => run.status)).toEqual([
      'SKIPPED_IDEMPOTENT',
      'SKIPPED_LOOP',
    ]);
  });

  it('does not match an unanswered-age rule once a response was published', () => {
    const result = evaluateAutomations({
      rules: [
        {
          id: 'unanswered',
          enabled: true,
          order: 1,
          trigger: 'UNANSWERED_AGE',
          triggerVersion: 'v1',
          unansweredAgeHours: 24,
          actions: [{ type: 'CREATE_ALERT' as const }],
        },
      ],
      feedback: {
        ...feedback,
        publishedResponseAt: new Date('2026-08-17T00:00:00.000Z'),
      },
    });
    expect(result.runs).toEqual([]);
  });

  it('matches NEW_FEEDBACK only while feedback remains new', () => {
    const newFeedbackRule = {
      id: 'new-only',
      enabled: true,
      order: 1,
      trigger: 'NEW_FEEDBACK' as const,
      triggerVersion: 'v1',
      actions: [{ type: 'CREATE_ALERT' as const }],
    };
    expect(evaluateAutomations({ rules: [newFeedbackRule], feedback }).runs).toHaveLength(
      1,
    );
    expect(
      evaluateAutomations({
        rules: [newFeedbackRule],
        feedback: { ...feedback, status: 'ASSIGNED' },
      }).runs,
    ).toEqual([]);
  });
});
