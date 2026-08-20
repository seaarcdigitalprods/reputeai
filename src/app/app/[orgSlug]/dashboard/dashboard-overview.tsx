import Link from 'next/link';
import { AlertTriangle, Clock3, MessageSquareText, Star, TrendingUp } from 'lucide-react';

import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { DashboardData } from '@/server/services';

import { RatingVolumeChart, SentimentTrendChart } from './dashboard-charts';
import type { DashboardFilters } from './actions';
import { DashboardFilters as DashboardFiltersControl } from './dashboard-filters';
import { dashboardInboxRoute } from './inbox-route';

const formatNumber = new Intl.NumberFormat('en-US');
const formatDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const labels: Record<string, string> = {
  averageRating: 'Average rating',
  ratingTrend: 'Rating trend',
  negativePercentage: 'Fewer negative reviews',
  responseRate: 'Response rate',
  responseTime: 'Response time',
  volume: 'Review volume',
  sentimentTrend: 'Sentiment trend',
  unansweredNegatives: 'Unanswered negatives',
};

function displayDelta(value: number | null, suffix = '') {
  if (value === null || value === 0) return 'No change';
  return `${value > 0 ? '+' : ''}${value}${suffix} vs previous period`;
}

function metricTone(value: number | null, inverse = false) {
  if (value === null || value === 0) return 'text-muted';
  return (inverse ? value < 0 : value > 0) ? 'text-success' : 'text-danger';
}

function organizationDateKey(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function DashboardOverview({
  data,
  filters,
  organizationName,
  organizationSlug,
}: {
  data: DashboardData;
  filters: DashboardFilters;
  organizationName: string;
  organizationSlug: string;
}) {
  const { kpis, rollingScore } = data;
  const inboxFilters = {
    from: organizationDateKey(data.range.start, data.range.timeZone),
    to: organizationDateKey(data.range.end, data.range.timeZone),
    ...(filters.locationId ? { locationId: filters.locationId } : {}),
  };
  const inboxHref = dashboardInboxRoute(organizationSlug, { filters: inboxFilters });
  const scoreExplanation = rollingScore.topAttribution.length
    ? rollingScore.topAttribution
        .map(
          (item) =>
            `${labels[item.name]} ${item.delta >= 0 ? '+' : ''}${item.delta.toFixed(1)}`,
        )
        .join(' · ')
    : 'A comparison will appear after a prior 90-day window is available.';
  const metrics = [
    {
      label: 'Reputation Score',
      value: rollingScore.score ?? '—',
      context: 'Rolling 90 days',
      delta: rollingScore.scoreDelta,
      icon: TrendingUp,
    },
    {
      label: 'Average Rating',
      value: kpis.averageRating?.toFixed(1) ?? '—',
      context: `Last ${filters.rangeDays} days`,
      delta: kpis.deltas.averageRating,
      icon: Star,
    },
    {
      label: 'Total Reviews',
      value: formatNumber.format(kpis.totalReviews),
      context: 'All-time total',
      delta: null,
      icon: MessageSquareText,
    },
    {
      label: 'Reviews This Month',
      value: formatNumber.format(kpis.reviewsThisMonth),
      context: 'Calendar month to date',
      delta: kpis.reviewsThisMonthDelta,
      icon: TrendingUp,
    },
    {
      label: 'Response Rate',
      value: `${kpis.responseRate}%`,
      context: `Last ${filters.rangeDays} days`,
      delta: kpis.deltas.responseRate,
      icon: MessageSquareText,
    },
    {
      label: 'Average Response Time',
      value:
        kpis.averageResponseHours === null
          ? '—'
          : `${kpis.averageResponseHours.toFixed(1)}h`,
      context: `Last ${filters.rangeDays} days`,
      delta: kpis.deltas.averageResponseHours,
      inverse: true,
      icon: Clock3,
    },
    {
      label: 'Negative Reviews',
      value: formatNumber.format(kpis.negativeReviews),
      context: '1–2 star reviews',
      delta: kpis.deltas.negativeReviews,
      inverse: true,
      icon: AlertTriangle,
    },
    {
      label: 'Unanswered Reviews',
      value: formatNumber.format(kpis.unansweredReviews),
      context: `Last ${filters.rangeDays} days`,
      delta: kpis.deltas.unansweredReviews,
      inverse: true,
      icon: MessageSquareText,
    },
  ];

  return (
    <>
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-start">
        <div>
          <p className="mb-2 inline-flex rounded-full bg-warning-soft px-2 py-1 text-[10px] font-extrabold tracking-[0.1em] text-warning">
            DEMO DATA
          </p>
          <h1 className="text-2xl font-bold tracking-[-0.035em]">Reputation overview</h1>
          <p className="mt-1 text-sm text-muted">
            Here’s how {organizationName} is performing.
          </p>
        </div>
        <DashboardFiltersControl
          organizationSlug={organizationSlug}
          locations={data.locationComparison.map(({ locationId, name }) => ({
            id: locationId,
            name,
          }))}
          value={filters}
        />
      </div>

      {kpis.reviewCount === 0 ? (
        <Card>
          <CardContent className="py-14 text-center">
            <h2 className="font-bold">No reviews in this range</h2>
            <p className="mt-2 text-muted">
              Try another date range or location to see reputation activity.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <section
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
            aria-label="Eight key reputation metrics"
          >
            {metrics.map(({ label, value, context, delta, inverse, icon: Icon }) => (
              <Card key={label} className="min-h-40">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3 text-xs font-medium text-muted">
                    <span>{label}</span>
                    <Icon
                      className="size-5 rounded-md bg-brand-soft p-1 text-brand"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-4 text-3xl font-bold tracking-[-0.04em]">{value}</p>
                  <p
                    className={`mt-2 text-xs font-semibold ${metricTone(delta, inverse)}`}
                  >
                    {label === 'Total Reviews'
                      ? context
                      : displayDelta(delta, label === 'Response Rate' ? '%' : '')}
                  </p>
                  <p className="mt-1 text-[11px] text-faint">{context}</p>
                </CardContent>
              </Card>
            ))}
          </section>

          <section className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,.85fr)]">
            <Card>
              <CardHeader>
                <div>
                  <h2 className="font-bold">Rating and review volume</h2>
                  <p className="mt-1 text-xs text-muted">
                    Daily performance for the selected range
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <RatingVolumeChart data={data.trend} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <h2 className="font-bold">Rolling reputation score</h2>
                  <p className="mt-1 text-xs text-muted">{rollingScore.label}</p>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-5">
                  <div className="grid size-28 place-items-center rounded-full border-[10px] border-brand-soft bg-panel">
                    <div className="text-center">
                      <strong className="block text-3xl">
                        {rollingScore.score ?? '—'}
                      </strong>
                      <span className="text-[10px] text-muted">out of 100</span>
                    </div>
                  </div>
                  <div>
                    <p
                      className={`text-sm font-bold ${metricTone(rollingScore.scoreDelta)}`}
                    >
                      {displayDelta(rollingScore.scoreDelta, ' points')}
                    </p>
                    <p className="mt-2 text-xs leading-5 text-muted">
                      Based on ratings, response performance, review volume, sentiment,
                      and unanswered negative feedback.
                    </p>
                  </div>
                </div>
                <div className="mt-5 border-t pt-4">
                  <p className="text-xs font-semibold">What moved the score</p>
                  <p className="mt-1 text-xs leading-5 text-muted">{scoreExplanation}</p>
                  <p className="mt-2 text-[11px] text-faint">
                    Window: {formatDate.format(rollingScore.window.start)}–
                    {formatDate.format(rollingScore.window.end)}
                  </p>
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <h2 className="font-bold">Sentiment trend</h2>
                  <p className="mt-1 text-xs text-muted">
                    Average AI sentiment from −100 to 100
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <SentimentTrendChart data={data.trend} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <h2 className="font-bold">Platform distribution</h2>
                  <p className="mt-1 text-xs text-muted">Reviews by connected source</p>
                </div>
                <Link
                  href={inboxHref}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  View inbox
                </Link>
              </CardHeader>
              <CardContent>
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Review distribution by platform</caption>
                  <thead className="text-xs text-muted">
                    <tr>
                      <th className="pb-2">Platform</th>
                      <th className="pb-2 text-right">Reviews</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sourceDistribution.map((item) => (
                      <tr key={item.source} className="border-t">
                        <td className="py-3 font-medium">{item.source}</td>
                        <td className="py-3 text-right">
                          {formatNumber.format(item.count)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </section>

          <section className="mt-3 grid gap-3 xl:grid-cols-[1.25fr_.75fr]">
            <Card>
              <CardHeader>
                <div>
                  <h2 className="font-bold">Location comparison</h2>
                  <p className="mt-1 text-xs text-muted">
                    Selected-range reputation performance
                  </p>
                </div>
                <Link
                  href={`/app/${encodeURIComponent(organizationSlug)}/locations`}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  View details
                </Link>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <caption className="sr-only">Location performance comparison</caption>
                  <thead className="text-xs text-muted">
                    <tr>
                      <th className="pb-2">Location</th>
                      <th className="pb-2">Rating</th>
                      <th className="pb-2">Reviews</th>
                      <th className="pb-2">Response</th>
                      <th className="pb-2">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.locationComparison.map((location) => (
                      <tr key={location.locationId} className="border-t">
                        <td className="py-3 font-semibold">{location.name}</td>
                        <td className="py-3">
                          {location.averageRating?.toFixed(1) ?? '—'}
                        </td>
                        <td className="py-3">{location.reviewCount}</td>
                        <td className="py-3">{location.responseRate}%</td>
                        <td className="py-3">{location.score ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <h2 className="font-bold">Urgent alerts</h2>
                  <p className="mt-1 text-xs text-muted">
                    Critical and high-priority issues
                  </p>
                </div>
                <Link
                  href={`/app/${encodeURIComponent(organizationSlug)}/alerts`}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  View all
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.alerts
                  .filter((alert) =>
                    ['CRITICAL', 'HIGH', 'PRIORITY'].includes(alert.severity),
                  )
                  .slice(0, 4)
                  .map((alert) => (
                    <Link
                      key={alert.id}
                      href={
                        alert.feedbackItemId
                          ? dashboardInboxRoute(organizationSlug, {
                              feedbackId: alert.feedbackItemId,
                            })
                          : inboxHref
                      }
                      className="block rounded-lg border border-warning/20 bg-warning-soft p-3 hover:border-warning"
                    >
                      <p className="text-xs font-bold text-warning">
                        {alert.severity.replace('_', ' ')}
                      </p>
                      <p className="mt-1 text-sm font-medium capitalize">
                        {alert.title.replaceAll('.', ' ')}
                      </p>
                    </Link>
                  ))}
                {data.alerts.length === 0 && (
                  <p className="py-5 text-sm text-muted">
                    No urgent alerts in this workspace.
                  </p>
                )}
              </CardContent>
            </Card>
          </section>

          <section className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <h2 className="font-bold">Recent feedback</h2>
                  <p className="mt-1 text-xs text-muted">
                    Newest reviews in the selected range
                  </p>
                </div>
                <Link
                  href={inboxHref}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  View all
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.recentFeedback.slice(0, 4).map((item) => (
                  <Link
                    key={item.id}
                    href={dashboardInboxRoute(organizationSlug, { feedbackId: item.id })}
                    className="block rounded-lg border p-3 hover:border-brand"
                  >
                    <div className="flex justify-between gap-3">
                      <p className="font-semibold">{item.authorName ?? 'Customer'}</p>
                      <span className="text-xs text-warning">
                        {item.rating ? `${item.rating}/5` : item.source}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm text-muted">
                      {item.body ?? 'No written feedback provided.'}
                    </p>
                    <p className="mt-2 text-xs text-faint">
                      {formatDate.format(item.publishedAt)} ·{' '}
                      {item.responded ? 'Responded' : 'Needs response'}
                    </p>
                  </Link>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <h2 className="font-bold">Insights to act on</h2>
                  <p className="mt-1 text-xs text-muted">
                    AI-detected opportunities and strengths
                  </p>
                </div>
                <Link
                  href={`/app/${encodeURIComponent(organizationSlug)}/ai-insights`}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  View all
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.insights.map((insight) => (
                  <article key={insight.id} className="rounded-lg border p-3">
                    <p className="text-xs font-bold text-brand">
                      {insight.type.replaceAll('_', ' ')}
                    </p>
                    <h3 className="mt-1 font-semibold">{insight.title}</h3>
                    <p className="mt-1 text-sm leading-5 text-muted">{insight.summary}</p>
                    <p className="mt-2 text-xs font-medium text-success">
                      {insight.recommendedAction}
                    </p>
                  </article>
                ))}
              </CardContent>
            </Card>
          </section>
        </>
      )}
    </>
  );
}
