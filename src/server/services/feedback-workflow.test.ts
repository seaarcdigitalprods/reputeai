import { describe, expect, it } from 'vitest';

import { feedbackStatusTransitions } from '@/server/services/feedback-workflow';

describe('feedback workflow transitions', () => {
  it('preserves terminal states and only permits legal escalation paths', () => {
    expect(feedbackStatusTransitions.RESOLVED).toEqual([]);
    expect(feedbackStatusTransitions.RESPONDED).toEqual(['RESOLVED', 'ESCALATED']);
    expect(feedbackStatusTransitions.ESCALATED).toContain('ASSIGNED');
  });
});
