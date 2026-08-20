import { describe, expect, it } from 'vitest';

import { dashboardInboxRoute } from './inbox-route';

describe('dashboardInboxRoute', () => {
  it('uses canonical app-scoped inbox list and detail routes', () => {
    expect(
      dashboardInboxRoute('evergreen home', {
        filters: { from: '2026-07-21', to: '2026-08-20', locationId: 'seattle id' },
      }),
    ).toBe(
      '/app/evergreen%20home/inbox?from=2026-07-21&to=2026-08-20&locationId=seattle+id',
    );
    expect(dashboardInboxRoute('evergreen', { feedbackId: 'review/123' })).toBe(
      '/app/evergreen/inbox/review%2F123',
    );
  });
});
