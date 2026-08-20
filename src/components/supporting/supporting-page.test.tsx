import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SupportingPage } from '@/components/supporting/supporting-page';

vi.mock('@/app/app/[orgSlug]/actions', () => ({
  advanceReviewRequest: vi.fn(),
  connectDemoIntegration: vi.fn(),
  createReviewRequest: vi.fn(),
  inviteTeamMember: vi.fn(),
  moveAutomation: vi.fn(),
  runAutomationManually: vi.fn(),
  saveAutomation: vi.fn(),
  saveSettings: vi.fn(),
  syncDemoIntegration: vi.fn(),
  toggleAutomation: vi.fn(),
  updateAlertStatus: vi.fn(),
  updateMemberRole: vi.fn(),
}));

describe('SupportingPage', () => {
  it('explains the safe local review request workflow', () => {
    render(
      <SupportingPage
        kind="requests"
        orgSlug="evergreen"
        canWrite
        data={{ items: [], locations: [] }}
      />,
    );
    expect(screen.getByText(/does not send an email or SMS/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create request/i })).toBeInTheDocument();
  });

  it('labels unavailable integrations as coming soon', () => {
    render(
      <SupportingPage
        kind="integrations"
        orgSlug="evergreen"
        canWrite={false}
        data={{ items: [], latestRuns: [] }}
      />,
    );
    expect(screen.getAllByText(/coming soon/i)).toHaveLength(2);
    expect(screen.getByText(/never authorize an external account/i)).toBeInTheDocument();
  });

  it('renders numeric location comparison ratings instead of a placeholder', () => {
    render(
      <SupportingPage
        kind="locations"
        orgSlug="evergreen"
        canWrite={false}
        data={{
          comparison: [
            {
              locationId: 'bellevue',
              name: 'Bellevue',
              reviewCount: 486,
              averageRating: 3.99,
              responseRate: 72,
              score: 81,
            },
            {
              locationId: 'redmond',
              name: 'Redmond',
              reviewCount: 328,
              averageRating: 3.96,
              responseRate: 70,
              score: 79,
            },
            {
              locationId: 'seattle',
              name: 'Seattle',
              reviewCount: 678,
              averageRating: 3.99,
              responseRate: 74,
              score: 82,
            },
          ],
        }}
      />,
    );

    expect(screen.getAllByText('3.99')).toHaveLength(2);
    expect(screen.getByText('3.96')).toBeInTheDocument();
  });
});
