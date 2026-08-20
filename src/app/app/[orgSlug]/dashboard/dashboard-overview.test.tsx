import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import type { DashboardData } from '@/server/services';

import { DashboardOverview } from './dashboard-overview';

const data = {
  organization: { name: 'Evergreen Home Services', slug: 'evergreen' },
  kpis: {
    reviewCount: 12,
    averageRating: 4.6,
    totalReviews: 1492,
    reviewsThisMonth: 42,
    reviewsThisMonthDelta: 5,
    responseRate: 92,
    averageResponseHours: 4.2,
    negativeReviews: 2,
    unansweredReviews: 3,
    deltas: {
      averageRating: 0.2,
      reviewCount: 4,
      responseRate: 3,
      averageResponseHours: -1.3,
      negativeReviews: -1,
      unansweredReviews: -2,
    },
    openAlertCount: 1,
  },
  rollingScore: {
    label: 'Reputation Score · Rolling 90 days',
    score: 89,
    scoreDelta: 3,
    window: { start: new Date('2026-05-22'), end: new Date('2026-08-20') },
    topAttribution: [{ name: 'responseRate', delta: 1.8 }],
  },
  range: {
    days: 30,
    start: new Date('2026-07-21T07:00:00.000Z'),
    end: new Date('2026-08-20T12:00:00.000Z'),
    timeZone: 'America/Los_Angeles',
  },
  trend: [
    { date: '2026-08-19', reviewCount: 2, averageRating: 4.5, averageSentiment: 70 },
  ],
  sourceDistribution: [{ source: 'GOOGLE', count: 10 }],
  locationComparison: [
    {
      locationId: 'seattle',
      name: 'Seattle',
      reviewCount: 12,
      averageRating: 4.6,
      responseRate: 92,
      score: 89,
    },
  ],
  alerts: [
    {
      id: 'alert-1',
      severity: 'CRITICAL',
      title: 'rating.one-star',
      feedbackItemId: 'review-1',
    },
  ],
  recentFeedback: [
    {
      id: 'review-1',
      authorName: 'Alex',
      rating: 1,
      body: 'Please help with this issue.',
      publishedAt: new Date('2026-08-19'),
      responded: false,
    },
  ],
  insights: [
    {
      id: 'insight-1',
      type: 'RISK',
      title: 'Response coverage needs attention',
      summary: 'Some reviews need a response.',
      recommendedAction: 'Assign an owner.',
    },
  ],
} as unknown as DashboardData;

describe('DashboardOverview', () => {
  it('renders exactly eight KPI cards and accessible chart table fallbacks', () => {
    render(
      <DashboardOverview
        data={data}
        filters={{ rangeDays: 30 }}
        organizationName="Evergreen Home Services"
        organizationSlug="evergreen"
      />,
    );

    expect(
      screen.getByRole('region', { name: 'Eight key reputation metrics' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Reputation Score')).toBeInTheDocument();
    expect(screen.getByText('Unanswered Reviews')).toBeInTheDocument();
    expect(screen.getAllByText('View chart data')).toHaveLength(2);
    expect(
      screen.getByRole('table', { name: 'Rating and review volume trend data' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View inbox' })).toHaveAttribute(
      'href',
      '/app/evergreen/inbox?from=2026-07-21&to=2026-08-20',
    );
    expect(screen.getByRole('link', { name: 'View details' })).toHaveAttribute(
      'href',
      '/app/evergreen/locations',
    );
    const viewAllLinks = screen.getAllByRole('link', { name: 'View all' });
    expect(viewAllLinks[0]).toHaveAttribute('href', '/app/evergreen/alerts');
    expect(viewAllLinks[2]).toHaveAttribute('href', '/app/evergreen/ai-insights');
    expect(screen.getByText('Alex').closest('a')).toHaveAttribute(
      'href',
      '/app/evergreen/inbox/review-1',
    );
    expect(screen.getByText('rating one-star').closest('a')).toHaveAttribute(
      'href',
      '/app/evergreen/inbox/review-1',
    );
  });
});
