import { describe, expect, it } from 'vitest';

import { evaluateDefaultAlerts, mergeAlertCandidates } from './alerts';

const now = new Date('2026-08-19T12:00:00.000Z');
const base = {
  feedbackId: 'feedback-1',
  type: 'REVIEW' as const,
  rating: 2,
  sentimentLevel: 'VERY_NEGATIVE' as const,
  body: 'I need a refund because I smell gas.',
  publishedAt: new Date('2026-08-16T11:00:00.000Z'),
  publishedResponseAt: null,
  now,
};

describe('default alert rules', () => {
  it('creates exact rating, very-negative, safety, refund and aged-negative candidates', () => {
    const alerts = evaluateDefaultAlerts(base);
    expect(alerts.map((alert) => [alert.ruleId, alert.severity])).toEqual(
      expect.arrayContaining([
        ['rating.two-star', 'HIGH'],
        ['sentiment.very-negative', 'PRIORITY'],
        ['keyword.safety.smell-gas', 'CRITICAL'],
        ['keyword.refund.refund', 'REVIEW_NEEDED'],
        ['unanswered-negative', 'CRITICAL'],
      ]),
    );
  });

  it('uses Unicode-aware phrase boundaries rather than substring matches', () => {
    const alerts = evaluateDefaultAlerts({
      ...base,
      rating: 3,
      sentimentLevel: 'NEUTRAL',
      body: 'The firewood is fine and the scamper game is harmless.',
      publishedAt: now,
    });
    expect(alerts.map((alert) => alert.ruleId)).not.toEqual(
      expect.arrayContaining(['keyword.safety.fire', 'keyword.legal.scam']),
    );
  });

  it('deduplicates unanswered negatives and escalates at 72 hours', () => {
    const at24 = evaluateDefaultAlerts({
      ...base,
      now: new Date('2026-08-17T12:00:00.000Z'),
    }).find((alert) => alert.ruleId === 'unanswered-negative')!;
    const existing = [{ ...at24, id: 'alert-1', history: [] }];
    const at72 = evaluateDefaultAlerts(base).find(
      (alert) => alert.ruleId === 'unanswered-negative',
    )!;
    const merged = mergeAlertCandidates(existing, [at72], now);
    expect(merged.created).toEqual([]);
    expect(merged.escalated).toHaveLength(1);
    expect(merged.escalated[0]).toMatchObject({
      severity: 'CRITICAL',
      history: [{ from: 'HIGH', to: 'CRITICAL' }],
    });
  });
});
