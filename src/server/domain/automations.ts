import { createHash } from 'node:crypto';
import { z } from 'zod';

export const AutomationTriggerSchema = z.enum([
  'NEW_FEEDBACK',
  'LOW_RATING',
  'KEYWORD_MATCH',
  'UNANSWERED_AGE',
]);
export const AutomationActionSchema = z
  .object({
    type: z.enum(['CREATE_ALERT', 'ASSIGN_MEMBER', 'SET_STATUS', 'CREATE_DRAFT']),
    value: z.string().min(1).optional(),
  })
  .superRefine((action, context) => {
    if (['ASSIGN_MEMBER', 'SET_STATUS'].includes(action.type) && !action.value)
      context.addIssue({
        code: 'custom',
        message: `${action.type} requires a value`,
        path: ['value'],
      });
  });
export const AutomationRuleSchema = z
  .object({
    id: z.string().min(1),
    enabled: z.boolean(),
    order: z.number().int().nonnegative(),
    trigger: AutomationTriggerSchema,
    triggerVersion: z.string().min(1),
    keyword: z.string().min(1).optional(),
    unansweredAgeHours: z.number().int().positive().optional(),
    actions: z.array(AutomationActionSchema).min(1),
  })
  .superRefine((rule, context) => {
    if (rule.trigger === 'KEYWORD_MATCH' && !rule.keyword)
      context.addIssue({
        code: 'custom',
        message: 'KEYWORD_MATCH requires keyword',
        path: ['keyword'],
      });
    if (rule.trigger === 'UNANSWERED_AGE' && !rule.unansweredAgeHours)
      context.addIssue({
        code: 'custom',
        message: 'UNANSWERED_AGE requires unansweredAgeHours',
        path: ['unansweredAgeHours'],
      });
  });
export const AutomationFeedbackSchema = z.object({
  id: z.string().min(1),
  status: z.enum([
    'NEW',
    'ASSIGNED',
    'DRAFTING',
    'AWAITING_APPROVAL',
    'RESPONDED',
    'ESCALATED',
    'RESOLVED',
  ]),
  rating: z.number().int().min(1).max(5).nullable(),
  body: z.string(),
  publishedAt: z.coerce.date(),
  publishedResponseAt: z.coerce.date().nullable(),
  now: z.coerce.date(),
  originatingRuleId: z.string().nullable().optional(),
});
export const AutomationRunSchema = z.object({
  ruleId: z.string(),
  feedbackId: z.string(),
  idempotencyKey: z.string(),
  status: z.enum(['READY', 'SKIPPED_IDEMPOTENT', 'SKIPPED_LOOP']),
  actions: z.array(AutomationActionSchema),
  reason: z.string().nullable(),
});
export const AutomationEvaluationInputSchema = z.object({
  rules: z.array(AutomationRuleSchema),
  feedback: AutomationFeedbackSchema,
  completedIdempotencyKeys: z.array(z.string()).default([]),
});
export const AutomationEvaluationResultSchema = z.object({
  runs: z.array(AutomationRunSchema),
});

const normalize = (value: string) => value.normalize('NFC').toLocaleLowerCase('en-US');
const wordBoundary = (phrase: string) =>
  new RegExp(
    `(?:^|[^\\p{L}\\p{N}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`,
    'iu',
  );

export function automationIdempotencyKey(
  ruleId: string,
  feedbackId: string,
  triggerVersion: string,
) {
  return createHash('sha256')
    .update(`${ruleId}\0${feedbackId}\0${triggerVersion}`)
    .digest('hex');
}

function matches(
  rule: z.infer<typeof AutomationRuleSchema>,
  feedback: z.infer<typeof AutomationFeedbackSchema>,
) {
  if (rule.trigger === 'NEW_FEEDBACK') return feedback.status === 'NEW';
  if (rule.trigger === 'LOW_RATING')
    return feedback.rating !== null && feedback.rating <= 2;
  if (rule.trigger === 'KEYWORD_MATCH')
    return wordBoundary(normalize(rule.keyword!)).test(normalize(feedback.body));
  return (
    !feedback.publishedResponseAt &&
    (feedback.now.getTime() - feedback.publishedAt.getTime()) / 3_600_000 >=
      rule.unansweredAgeHours!
  );
}

/** Evaluates ordered rules without side effects. Callers persist READY runs/actions atomically. */
export function evaluateAutomations(
  rawInput: z.input<typeof AutomationEvaluationInputSchema>,
) {
  const input = AutomationEvaluationInputSchema.parse(rawInput);
  const completed = new Set(input.completedIdempotencyKeys);
  const runs = input.rules
    .filter((rule) => rule.enabled)
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
    .filter((rule) => matches(rule, input.feedback))
    .map((rule) => {
      const idempotencyKey = automationIdempotencyKey(
        rule.id,
        input.feedback.id,
        rule.triggerVersion,
      );
      if (input.feedback.originatingRuleId === rule.id)
        return {
          ruleId: rule.id,
          feedbackId: input.feedback.id,
          idempotencyKey,
          status: 'SKIPPED_LOOP' as const,
          actions: [],
          reason: 'Rule cannot trigger itself',
        };
      if (completed.has(idempotencyKey))
        return {
          ruleId: rule.id,
          feedbackId: input.feedback.id,
          idempotencyKey,
          status: 'SKIPPED_IDEMPOTENT' as const,
          actions: [],
          reason: 'Run already completed',
        };
      return {
        ruleId: rule.id,
        feedbackId: input.feedback.id,
        idempotencyKey,
        status: 'READY' as const,
        actions: rule.actions,
        reason: null,
      };
    });
  return AutomationEvaluationResultSchema.parse({ runs });
}
