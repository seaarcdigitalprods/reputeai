import { createHash } from 'node:crypto';
import { z } from 'zod';

export const sentimentLevels = [
  'VERY_NEGATIVE',
  'NEGATIVE',
  'NEUTRAL',
  'POSITIVE',
  'VERY_POSITIVE',
] as const;
export const SentimentLevelSchema = z.enum(sentimentLevels);
export const ManualReviewFlagSchema = z.enum([
  'LOW_RATING',
  'SAFETY_EMERGENCY',
  'LEGAL_THREAT',
  'DISCRIMINATION_HARASSMENT',
  'PERSONAL_DATA',
  'COMPENSATION_REFUND',
  'THREAT_PROFANITY',
]);
export const ResponseVariantSchema = z.enum(['PROFESSIONAL', 'FRIENDLY', 'SHORT']);
export const ResponseTransformSchema = z.enum([
  'SHORTEN',
  'FRIENDLIER',
  'PROFESSIONAL',
  'ADD_EMPATHY',
]);

export const FeedbackAnalysisInputSchema = z.object({
  id: z.string().min(1),
  body: z.string().min(1).max(10_000),
  rating: z.number().int().min(1).max(5).nullable(),
  employeeNames: z.array(z.string().min(1)).default([]),
});
export const AnalysisResultSchema = z.object({
  version: z.literal('rules-v1'),
  stableHash: z.string().length(64),
  sentimentScore: z.number().int().min(-100).max(100),
  sentimentLevel: SentimentLevelSchema,
  topics: z.array(z.string()),
  employeePraise: z.array(z.object({ employeeName: z.string(), evidence: z.string() })),
  safetyFlags: z.array(ManualReviewFlagSchema),
  evidence: z.array(z.object({ ruleId: z.string(), evidence: z.string() })),
});
export type FeedbackAnalysisInput = z.input<typeof FeedbackAnalysisInputSchema>;
export type AnalysisResult = z.output<typeof AnalysisResultSchema>;

export const ResponseInputSchema = z.object({
  reviewerName: z.string().min(1).max(100).optional(),
  reviewBody: z.string().min(1).max(10_000),
  rating: z.number().int().min(1).max(5).nullable(),
  brandName: z.string().min(1).max(100),
  signOff: z.string().max(120).optional(),
  safetyFlags: z.array(ManualReviewFlagSchema).default([]),
});
export const ResponseVariantsSchema = z.object({
  version: z.literal('rules-v1'),
  variants: z
    .array(
      z.object({
        variant: ResponseVariantSchema,
        text: z.string().min(1),
        safetyFlags: z.array(ManualReviewFlagSchema),
      }),
    )
    .length(3),
});
export const TransformInputSchema = z.object({
  text: z.string().min(1).max(1_500),
  transform: ResponseTransformSchema,
});
export const TransformedResponseSchema = z.object({
  text: z.string().min(1),
  transform: ResponseTransformSchema,
  createsNewRevision: z.literal(true),
});
export const PublishGateInputSchema = z.object({
  safetyFlags: z.array(ManualReviewFlagSchema),
  acknowledged: z.boolean(),
  explicitHumanAction: z.boolean(),
});
export const PublishGateResultSchema = z.object({
  allowed: z.boolean(),
  requiresAcknowledgement: z.boolean(),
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
const boundary = (phrase: string) =>
  new RegExp(
    `(?:^|[^\\p{L}\\p{N}])(${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}\\p{N}])`,
    'iu',
  );
const hasPhrase = (text: string, phrase: string) => boundary(phrase).test(text);
const evidenceFor = (body: string, phrase: string) => {
  const index = normalize(body).indexOf(normalize(phrase));
  return index < 0
    ? ''
    : escape(
        body
          .slice(
            Math.max(0, index - 35),
            Math.min(body.length, index + phrase.length + 65),
          )
          .trim(),
      );
};

const safetyDictionary = {
  SAFETY_EMERGENCY: [
    'gas leak',
    'smell gas',
    'carbon monoxide',
    'fire',
    'sparks',
    'electrical hazard',
    'unsafe',
    'injury',
    'injured',
  ],
  LEGAL_THREAT: ['lawyer', 'attorney', 'lawsuit', 'sue'],
  DISCRIMINATION_HARASSMENT: ['discrimination', 'harassment'],
  COMPENSATION_REFUND: [
    'refund',
    'money back',
    'reimburse',
    'reimbursement',
    'chargeback',
  ],
  THREAT_PROFANITY: ['threat', 'kill', 'damn', 'hell'],
} as const;
const topicDictionary: Record<string, string[]> = {
  'Heating repair': ['heat', 'heating', 'furnace'],
  Scheduling: ['schedule', 'appointment', 'late'],
  Communication: ['call', 'reach', 'response'],
  Billing: ['bill', 'charge', 'price'],
  'Service quality': ['technician', 'service', 'repair'],
};
const positiveWords = [
  'great',
  'excellent',
  'thank',
  'kind',
  'helpful',
  'professional',
  'recommend',
  'amazing',
  'wonderful',
];
const negativeWords = [
  'bad',
  'terrible',
  'worst',
  'broken',
  'failed',
  'late',
  'stressful',
  'disappointed',
  'unreachable',
];

export function sentimentLevelFor(score: number): z.infer<typeof SentimentLevelSchema> {
  if (!Number.isInteger(score) || score < -100 || score > 100)
    throw new RangeError('sentiment score must be an integer from -100 to 100');
  if (score <= -60) return 'VERY_NEGATIVE';
  if (score <= -20) return 'NEGATIVE';
  if (score <= 19) return 'NEUTRAL';
  if (score <= 59) return 'POSITIVE';
  return 'VERY_POSITIVE';
}

function safetySignals(body: string, rating: number | null) {
  const normalized = normalize(body);
  const signals: Array<{
    flag: z.infer<typeof ManualReviewFlagSchema>;
    ruleId: string;
    evidence: string;
  }> = [];
  if (rating !== null && rating <= 2)
    signals.push({
      flag: 'LOW_RATING',
      ruleId: 'rating.low',
      evidence: `Rating: ${rating} star${rating === 1 ? '' : 's'}`,
    });
  for (const [flag, phrases] of Object.entries(safetyDictionary) as Array<
    [z.infer<typeof ManualReviewFlagSchema>, readonly string[]]
  >) {
    const phrase = phrases.find((candidate) => hasPhrase(normalized, candidate));
    if (phrase)
      signals.push({
        flag,
        ruleId: `safety.${flag.toLowerCase()}.${phrase.replaceAll(' ', '-')}`,
        evidence: evidenceFor(body, phrase),
      });
  }
  if (
    /\b[\w.+-]+@[\w.-]+\.[\p{L}]{2,}\b/iu.test(body) ||
    /(?:\+?\d[\d .()-]{7,}\d)/u.test(body)
  )
    signals.push({
      flag: 'PERSONAL_DATA',
      ruleId: 'safety.personal-data',
      evidence: 'Potential personal contact information detected',
    });
  return signals;
}

export class ReputationAI {
  static analyzeFeedback(rawInput: FeedbackAnalysisInput): AnalysisResult {
    const input = FeedbackAnalysisInputSchema.parse(rawInput);
    const text = normalize(input.body);
    const ratingBase = input.rating === null ? 0 : (input.rating - 3) * 40;
    const lexical =
      (positiveWords.filter((word) => hasPhrase(text, word)).length -
        negativeWords.filter((word) => hasPhrase(text, word)).length) *
      12;
    const sentimentScore = Math.round(
      Math.min(100, Math.max(-100, ratingBase + lexical)),
    );
    const topics = Object.entries(topicDictionary)
      .filter(([, phrases]) => phrases.some((phrase) => hasPhrase(text, phrase)))
      .map(([topic]) => topic);
    const employeePraise =
      sentimentScore >= 20
        ? input.employeeNames
            .filter((name) => hasPhrase(text, normalize(name)))
            .map((employeeName) => ({
              employeeName,
              evidence: evidenceFor(input.body, employeeName),
            }))
        : [];
    const safety = safetySignals(input.body, input.rating);
    return AnalysisResultSchema.parse({
      version: 'rules-v1',
      stableHash: createHash('sha256')
        .update(`${input.id}\0${normalize(input.body)}\0${input.rating ?? ''}`)
        .digest('hex'),
      sentimentScore,
      sentimentLevel: sentimentLevelFor(sentimentScore),
      topics,
      employeePraise,
      safetyFlags: [...new Set(safety.map((signal) => signal.flag))],
      evidence: safety.map(({ ruleId, evidence }) => ({ ruleId, evidence })),
    });
  }

  static generateResponseVariants(rawInput: z.input<typeof ResponseInputSchema>) {
    const input = ResponseInputSchema.parse(rawInput);
    const name = input.reviewerName ? `${input.reviewerName}, ` : '';
    const negative = input.rating !== null && input.rating <= 3;
    const gratitude = negative
      ? 'We are sorry your experience fell short of expectations.'
      : 'Thank you for taking the time to share your feedback.';
    const signOff = input.signOff ? ` ${input.signOff}` : ` — ${input.brandName}`;
    const texts = {
      PROFESSIONAL: `${name}${gratitude} We appreciate the opportunity to learn from your feedback.${signOff}`,
      FRIENDLY: `${name}${gratitude} We truly appreciate you letting ${input.brandName} know.${signOff}`,
      SHORT: `${name}${gratitude} Thank you for your feedback.${signOff}`,
    } as const;
    return ResponseVariantsSchema.parse({
      version: 'rules-v1',
      variants: (Object.keys(texts) as Array<keyof typeof texts>).map((variant) => ({
        variant,
        text: texts[variant],
        safetyFlags: input.safetyFlags,
      })),
    });
  }

  static transformResponse(rawInput: z.input<typeof TransformInputSchema>) {
    const input = TransformInputSchema.parse(rawInput);
    let text = input.text.trim();
    if (input.transform === 'SHORTEN')
      text = text
        .split(/(?<=[.!?])\s+/u)
        .slice(0, 2)
        .join(' ');
    if (input.transform === 'FRIENDLIER') text = `Thank you for sharing this. ${text}`;
    if (input.transform === 'PROFESSIONAL')
      text = text.replace(/Thanks/giu, 'Thank you').replace(/sorry/giu, 'apologize');
    if (input.transform === 'ADD_EMPATHY')
      text = `We understand how frustrating this can be. ${text}`;
    return TransformedResponseSchema.parse({
      text,
      transform: input.transform,
      createsNewRevision: true,
    });
  }

  static canPublish(rawInput: z.input<typeof PublishGateInputSchema>) {
    const input = PublishGateInputSchema.parse(rawInput);
    return PublishGateResultSchema.parse({
      allowed:
        input.explicitHumanAction && (!input.safetyFlags.length || input.acknowledged),
      requiresAcknowledgement: input.safetyFlags.length > 0 && !input.acknowledged,
    });
  }
}
