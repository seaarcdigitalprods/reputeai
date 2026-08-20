export const DEFAULT_ALERT_RULE_VERSION = 'default-v1';

type AlertSeverity = 'CRITICAL' | 'HIGH' | 'PRIORITY' | 'REVIEW_NEEDED';

type DefaultAlertRule = Readonly<{
  name: string;
  severity: AlertSeverity;
  definition: Record<string, string | number | readonly string[]>;
}>;

/** Stable onboarding defaults. Names are the canonical rule identities. */
export const DEFAULT_ALERT_RULES: readonly DefaultAlertRule[] = [
  {
    name: 'Default v1: 1-star feedback',
    severity: 'CRITICAL',
    definition: { trigger: 'rating_equals', rating: 1 },
  },
  {
    name: 'Default v1: 2-star feedback',
    severity: 'HIGH',
    definition: { trigger: 'rating_equals', rating: 2 },
  },
  {
    name: 'Default v1: very negative feedback',
    severity: 'PRIORITY',
    definition: { trigger: 'sentiment_equals', sentiment: 'VERY_NEGATIVE' },
  },
  {
    name: 'Default v1: unanswered negative feedback',
    severity: 'HIGH',
    definition: {
      trigger: 'unanswered_negative_age_hours',
      initialHours: 24,
      initialSeverity: 'HIGH',
      escalationHours: 72,
      escalationSeverity: 'CRITICAL',
    },
  },
  {
    name: 'Default v1: safety keywords',
    severity: 'CRITICAL',
    definition: {
      trigger: 'keyword_match',
      dictionary: 'safety-v1',
      keywords: [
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
    },
  },
  {
    name: 'Default v1: legal and reputation keywords',
    severity: 'HIGH',
    definition: {
      trigger: 'keyword_match',
      dictionary: 'legal-reputation-v1',
      keywords: [
        'lawyer',
        'attorney',
        'lawsuit',
        'sue',
        'fraud',
        'scam',
        'discrimination',
        'harassment',
      ],
    },
  },
  {
    name: 'Default v1: refund requests',
    severity: 'REVIEW_NEEDED',
    definition: {
      trigger: 'keyword_match',
      dictionary: 'refund-v1',
      keywords: ['refund'],
    },
  },
];

export function hasCanonicalDefaultAlertRules(
  rules: ReadonlyArray<{
    name: string;
    severity: string;
    ruleVersion: string;
    enabled: boolean;
  }>,
): boolean {
  return DEFAULT_ALERT_RULES.every((expected) =>
    rules.some(
      (rule) =>
        rule.name === expected.name &&
        rule.severity === expected.severity &&
        rule.ruleVersion === DEFAULT_ALERT_RULE_VERSION &&
        rule.enabled,
    ),
  );
}
