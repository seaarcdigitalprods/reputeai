import { z } from 'zod';

import { SentimentLevelSchema } from './reputation-ai';

export const AlertSeveritySchema = z.enum([
  'CRITICAL',
  'HIGH',
  'PRIORITY',
  'REVIEW_NEEDED',
  'INFO',
]);
export type AlertSeverity = z.infer<typeof AlertSeveritySchema>;
const severityRank: Record<AlertSeverity, number> = {
  INFO: 0,
  REVIEW_NEEDED: 1,
  PRIORITY: 2,
  HIGH: 3,
  CRITICAL: 4,
};

export const AlertEvaluationInputSchema = z.object({
  feedbackId: z.string().min(1),
  type: z.enum(['REVIEW', 'SOCIAL_COMMENT']),
  rating: z.number().int().min(1).max(5).nullable(),
  sentimentLevel: SentimentLevelSchema,
  body: z.string().max(10_000),
  publishedAt: z.coerce.date(),
  publishedResponseAt: z.coerce.date().nullable(),
  now: z.coerce.date(),
});
export const AlertCandidateSchema = z.object({
  feedbackId: z.string(),
  ruleId: z.string(),
  ruleVersion: z.literal('default-v1'),
  dedupeKey: z.string(),
  severity: AlertSeveritySchema,
  evidence: z.string().max(180),
});
export const ExistingAlertSchema = AlertCandidateSchema.extend({
  id: z.string(),
  history: z.array(
    z.object({ from: AlertSeveritySchema, to: AlertSeveritySchema, at: z.coerce.date() }),
  ),
});
export const AlertMergeResultSchema = z.object({
  created: z.array(AlertCandidateSchema),
  escalated: z.array(ExistingAlertSchema),
  unchanged: z.array(ExistingAlertSchema),
});

const normalize = (value: string) => value.normalize('NFC').toLocaleLowerCase('en-US');
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ]!,
  );
const phrasePattern = (phrase: string) =>
  new RegExp(
    `(?:^|[^\\p{L}\\p{N}])(${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}\\p{N}])`,
    'iu',
  );
const matchPhrase = (body: string, phrases: readonly string[]) =>
  phrases.find((phrase) => phrasePattern(phrase).test(body));
const snippet = (body: string, phrase: string) => {
  const index = normalize(body).indexOf(normalize(phrase));
  return escape(
    body
      .slice(Math.max(0, index - 30), Math.min(body.length, index + phrase.length + 70))
      .trim(),
  );
};

export const DEFAULT_ALERT_DICTIONARY_VERSION = 'default-v1' as const;
export const safetyPhrases = [
  'gas leak',
  'smell gas',
  'carbon monoxide',
  'fire',
  'sparks',
  'electrical hazard',
  'unsafe',
  'injury',
  'injured',
] as const;
export const legalPhrases = [
  'lawyer',
  'attorney',
  'lawsuit',
  'sue',
  'fraud',
  'scam',
  'discrimination',
  'harassment',
] as const;
export const refundPhrases = [
  'refund',
  'money back',
  'reimburse',
  'reimbursement',
  'chargeback',
] as const;

/** Evaluates defaults only; it never persists and therefore is safe for a GET stale overlay. */
export function evaluateDefaultAlerts(
  rawInput: z.input<typeof AlertEvaluationInputSchema>,
) {
  const input = AlertEvaluationInputSchema.parse(rawInput);
  const candidates: z.infer<typeof AlertCandidateSchema>[] = [];
  const add = (
    ruleId: string,
    severity: AlertSeverity,
    evidence: string,
    dedupeSuffix = ruleId,
  ) =>
    candidates.push({
      feedbackId: input.feedbackId,
      ruleId,
      ruleVersion: 'default-v1',
      dedupeKey: `${input.feedbackId}:${dedupeSuffix}`,
      severity,
      evidence,
    });
  if (input.type === 'REVIEW' && input.rating === 1)
    add('rating.one-star', 'CRITICAL', '1-star review');
  if (input.type === 'REVIEW' && input.rating === 2)
    add('rating.two-star', 'HIGH', '2-star review');
  if (input.sentimentLevel === 'VERY_NEGATIVE')
    add('sentiment.very-negative', 'PRIORITY', 'Very negative sentiment');
  const text = normalize(input.body);
  const safety = matchPhrase(text, safetyPhrases);
  const legal = matchPhrase(text, legalPhrases);
  const refund = matchPhrase(text, refundPhrases);
  if (safety)
    add(
      `keyword.safety.${safety.replaceAll(' ', '-')}`,
      'CRITICAL',
      snippet(input.body, safety),
    );
  if (legal)
    add(
      `keyword.legal.${legal.replaceAll(' ', '-')}`,
      'HIGH',
      snippet(input.body, legal),
    );
  if (refund)
    add(
      `keyword.refund.${refund.replaceAll(' ', '-')}`,
      'REVIEW_NEEDED',
      snippet(input.body, refund),
    );
  const ageHours = (input.now.getTime() - input.publishedAt.getTime()) / 3_600_000;
  if (
    input.type === 'REVIEW' &&
    input.rating !== null &&
    input.rating <= 2 &&
    !input.publishedResponseAt &&
    ageHours >= 24
  )
    add(
      'unanswered-negative',
      ageHours >= 72 ? 'CRITICAL' : 'HIGH',
      `Unanswered ${Math.floor(ageHours)} hours`,
      'unanswered-negative',
    );
  return z.array(AlertCandidateSchema).parse(candidates);
}

/** Applies only deterministic dedupe/escalation decisions; repository code owns persistence. */
export function mergeAlertCandidates(
  rawExisting: z.input<typeof ExistingAlertSchema>[],
  rawCandidates: z.input<typeof AlertCandidateSchema>[],
  now: Date,
) {
  const existing = z.array(ExistingAlertSchema).parse(rawExisting);
  const candidates = z.array(AlertCandidateSchema).parse(rawCandidates);
  const byDedupe = new Map(existing.map((alert) => [alert.dedupeKey, alert]));
  const created: z.infer<typeof AlertCandidateSchema>[] = [];
  const escalated: z.infer<typeof ExistingAlertSchema>[] = [];
  const unchanged: z.infer<typeof ExistingAlertSchema>[] = [];
  for (const candidate of candidates) {
    const prior = byDedupe.get(candidate.dedupeKey);
    if (!prior) {
      created.push(candidate);
      continue;
    }
    if (severityRank[candidate.severity] > severityRank[prior.severity])
      escalated.push({
        ...prior,
        severity: candidate.severity,
        history: [
          ...prior.history,
          { from: prior.severity, to: candidate.severity, at: now },
        ],
      });
    else unchanged.push(prior);
  }
  return AlertMergeResultSchema.parse({ created, escalated, unchanged });
}
