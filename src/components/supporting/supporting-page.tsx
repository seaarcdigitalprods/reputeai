'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';

import {
  advanceReviewRequest,
  connectDemoIntegration,
  createReviewRequest,
  inviteTeamMember,
  moveAutomation,
  runAutomationManually,
  saveAutomation,
  saveSettings,
  syncDemoIntegration,
  toggleAutomation,
  updateAlertStatus,
  updateMemberRole,
} from '@/app/app/[orgSlug]/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';

type Row = Record<string, unknown>;
type Props = {
  kind:
    | 'insights'
    | 'alerts'
    | 'locations'
    | 'location'
    | 'automations'
    | 'requests'
    | 'reports'
    | 'integrations'
    | 'team'
    | 'settings';
  orgSlug: string;
  data: Record<string, unknown>;
  canWrite: boolean;
};
const rows = (value: unknown) => (Array.isArray(value) ? (value as Row[]) : []);
const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '—';
const count = (value: unknown) => (typeof value === 'number' ? value : 0);
const date = (value: unknown) =>
  value
    ? new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(new Date(value as string | number | Date))
    : '—';
const badge = (value: unknown) => {
  const label = text(value).replaceAll('_', ' ');
  const variant = /CRITICAL|HIGH|ERROR|DISMISSED/.test(label)
    ? 'danger'
    : /CONNECTED|SUCCEEDED|REVIEW RECEIVED|POSITIVE/.test(label)
      ? 'success'
      : /OPEN|PRIORITY|CLICKED/.test(label)
        ? 'warning'
        : 'neutral';
  return <Badge variant={variant}>{label}</Badge>;
};

function PageHeading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-muted">{description}</p>
      </div>
      {children}
    </div>
  );
}

function ActionButton({
  label,
  action,
}: {
  label: string;
  action: () => Promise<unknown>;
}) {
  const [pending, startTransition] = useTransition();
  const { notify } = useToast();
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            const result = await action();
            const message =
              typeof result === 'object' &&
              result &&
              'message' in result &&
              typeof result.message === 'string'
                ? result.message
                : `${label} complete.`;
            notify(message);
          } catch (error) {
            notify(
              error instanceof Error ? error.message : 'Unable to complete that action.',
              'danger',
            );
          }
        })
      }
    >
      {pending ? 'Working…' : label}
    </Button>
  );
}

function Insights({ data }: Pick<Props, 'data'>) {
  return (
    <>
      <PageHeading
        title="AI Insights"
        description="Signals grounded in your tenant’s review and response data."
      />
      <div className="grid gap-4 md:grid-cols-3">
        {rows(data.cards).map((card) => (
          <Card key={text(card.id)}>
            <CardHeader>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-brand">
                  {text(card.type).replaceAll('_', ' ')}
                </p>
                <h2 className="mt-2 font-bold">{text(card.title)}</h2>
              </div>
            </CardHeader>
            <CardContent>
              <p className="leading-6 text-muted">{text(card.summary)}</p>
              <p className="mt-4 text-sm font-semibold text-brand">
                Recommended: {text(card.recommendedAction)}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Metric
          title="Emerging issues"
          items={rows(data.emergingIssues).map(
            (item) => `${text(item.topic)} · ${count(item.count)} mentions`,
          )}
        />
        <Metric
          title="Employee praise"
          items={rows(data.employeePraise).map(
            (item) => `${text(item.name)} · ${count(item.count)} mentions`,
          )}
        />
        <Card>
          <CardContent>
            <p className="text-sm font-semibold">Needs attention</p>
            <p className="mt-3 text-3xl font-bold">{count(data.urgentReviews)}</p>
            <p className="mt-1 text-muted">
              Open low-rating reviews in the last 14 days.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Metric({ title, items }: { title: string; items: string[] }) {
  return (
    <Card>
      <CardContent>
        <h2 className="font-bold">{title}</h2>
        {items.length ? (
          <ul className="mt-3 space-y-2 text-sm text-muted">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted">Not enough analyzed feedback yet.</p>
        )}
      </CardContent>
    </Card>
  );
}

function Alerts({
  data,
  orgSlug,
  canWrite,
}: Pick<Props, 'data' | 'orgSlug' | 'canWrite'>) {
  const [severity, setSeverity] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [reason, setReason] = useState('');
  const items = rows(data.items).filter(
    (item) =>
      (severity === 'ALL' || text(item.severity) === severity) &&
      (status === 'ALL' || text(item.status) === status) &&
      `${text(item.title)} ${text((item.feedback as Row | null)?.body)}`
        .toLowerCase()
        .includes(reason.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title="Alerts"
        description="Review operational signals and the exact rules that created them."
      />
      {!canWrite ? (
        <p className="mb-4 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          You have view-only alert access.
        </p>
      ) : null}
      <div className="mb-4 flex flex-wrap gap-2">
        <select
          aria-label="Filter alert severity"
          value={severity}
          onChange={(event) => setSeverity(event.target.value)}
          className="rounded-lg border bg-panel px-3 py-2"
        >
          <option>ALL</option>
          <option>CRITICAL</option>
          <option>HIGH</option>
          <option>PRIORITY</option>
          <option>REVIEW_NEEDED</option>
          <option>INFO</option>
        </select>
        <select
          aria-label="Filter alert status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-lg border bg-panel px-3 py-2"
        >
          <option>ALL</option>
          <option>OPEN</option>
          <option>READ</option>
          <option>DISMISSED</option>
          <option>RESOLVED</option>
        </select>
        <Input
          aria-label="Filter alert reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Filter reason"
          className="w-48"
        />
      </div>
      <Card>
        <CardContent className="divide-y p-0">
          {items.length ? (
            items.map((item) => (
              <div
                key={text(item.id)}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex gap-2">
                    {badge(item.severity)}
                    {badge(item.status)}
                  </div>
                  <p className="mt-2 font-semibold">{text(item.title)}</p>
                  <p className="mt-1 truncate text-sm text-muted">
                    {text((item.feedback as Row | null)?.body) || text(item.evidence)}
                  </p>
                </div>
                {canWrite && text(item.status) === 'OPEN' ? (
                  <div className="flex gap-2">
                    <ActionButton
                      label="Mark read"
                      action={() =>
                        updateAlertStatus({ orgSlug, id: text(item.id), status: 'READ' })
                      }
                    />
                    <ActionButton
                      label="Dismiss"
                      action={() =>
                        updateAlertStatus({
                          orgSlug,
                          id: text(item.id),
                          status: 'DISMISSED',
                        })
                      }
                    />
                  </div>
                ) : null}
              </div>
            ))
          ) : (
            <EmptyState
              title="No matching alerts"
              description="Change a filter or wait for new feedback signals."
            />
          )}
        </CardContent>
      </Card>
      <section className="mt-6">
        <h2 className="mb-3 text-lg font-bold">Alert rule settings</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {rows(data.rules).map((rule) => (
            <Card key={text(rule.id)}>
              <CardContent>
                <div className="flex justify-between gap-2">
                  <h3 className="font-semibold">{text(rule.name)}</h3>
                  {badge(rule.severity)}
                </div>
                <p className="mt-2 text-sm text-muted">
                  Version {text(rule.ruleVersion)} ·{' '}
                  {rule.enabled ? 'Enabled' : 'Disabled'}
                </p>
                <code className="mt-3 block overflow-auto rounded bg-background p-2 text-xs text-muted">
                  {JSON.stringify(rule.definition)}
                </code>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </>
  );
}

function Locations({ data, orgSlug }: Pick<Props, 'data' | 'orgSlug'>) {
  const comparison = rows(data.comparison);
  return (
    <>
      <PageHeading
        title="Locations"
        description="Compare reputation coverage by active location."
      />
      <Card>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-left">
            <thead className="bg-background text-xs uppercase text-muted">
              <tr>
                <th className="p-4">Location</th>
                <th>Reviews</th>
                <th>Rating</th>
                <th>Response rate</th>
                <th>Score</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {comparison.map((item) => (
                <tr key={text(item.locationId)} className="border-t">
                  <td className="p-4 font-semibold">{text(item.name)}</td>
                  <td>{count(item.reviewCount)}</td>
                  <td>{text(item.averageRating)}</td>
                  <td>{count(item.responseRate)}%</td>
                  <td>{text(item.score)}</td>
                  <td className="pr-4 text-right">
                    <Link
                      className="font-semibold text-brand"
                      href={`/app/${orgSlug}/locations/${text(item.locationId)}`}
                    >
                      View details
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </>
  );
}

function Location({ data, orgSlug }: Pick<Props, 'data' | 'orgSlug'>) {
  const location = data.location as Row;
  return (
    <>
      <PageHeading
        title={text(location.name)}
        description={`${text(location.addressLine1)}, ${text(location.city)} · ${text(location.timezone)}`}
      >
        <Button asChild variant="secondary">
          <Link href={`/app/${orgSlug}/locations`}>All locations</Link>
        </Button>
      </PageHeading>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent>
            <p className="text-muted">Recent average rating</p>
            <p className="mt-2 text-3xl font-bold">{text(data.averageRating)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-muted">Review requests</p>
            <p className="mt-2 text-3xl font-bold">{count(data.requestCount)}</p>
          </CardContent>
        </Card>
        <Metric
          title="Recent themes"
          items={rows(data.themes).map(
            (item) => `${text(item.name)} · ${count(item.count)}`,
          )}
        />
      </div>
      <Card className="mt-5">
        <CardHeader>
          <h2 className="font-bold">Recent reviews</h2>
        </CardHeader>
        <CardContent className="space-y-3">
          {rows(data.reviews).map((review) => (
            <div key={text(review.id)} className="border-b pb-3 last:border-0">
              <div className="flex justify-between">
                {badge(`${text(review.rating)} stars`)}
                <span className="text-xs text-muted">{date(review.publishedAt)}</span>
              </div>
              <p className="mt-2 text-muted">{text(review.body)}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function Automations({
  data,
  orgSlug,
  canWrite,
}: Pick<Props, 'data' | 'orgSlug' | 'canWrite'>) {
  const [show, setShow] = useState(false);
  return (
    <>
      <PageHeading
        title="Automations"
        description="Rules run in order. Manual runs are previews and never publish responses."
      >
        {canWrite ? (
          <Button onClick={() => setShow(!show)}>
            {show ? 'Cancel' : 'New automation'}
          </Button>
        ) : null}
      </PageHeading>
      {show ? <AutomationForm orgSlug={orgSlug} /> : null}
      <div className="space-y-3">
        {rows(data.rules).map((rule, index) => (
          <Card key={text(rule.id)}>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex min-w-8 items-center text-muted">#{index + 1}</div>
              <div className="min-w-0 flex-1">
                <div className="flex gap-2">
                  <h2 className="font-bold">{text(rule.name)}</h2>
                  {badge(rule.enabled ? 'Enabled' : 'Paused')}
                </div>
                <p className="mt-1 text-sm text-muted">
                  When {text(rule.trigger).replaceAll('_', ' ')} →{' '}
                  {rows(rule.actions).map(text).join(', ').replaceAll('_', ' ')}
                </p>
              </div>
              {canWrite ? (
                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    label={rule.enabled ? 'Pause' : 'Enable'}
                    action={() =>
                      toggleAutomation({
                        orgSlug,
                        id: text(rule.id),
                        enabled: !rule.enabled,
                      })
                    }
                  />
                  <ActionButton
                    label="Run preview"
                    action={() => runAutomationManually({ orgSlug, id: text(rule.id) })}
                  />
                  <ActionButton
                    label="↑"
                    action={() =>
                      moveAutomation({ orgSlug, id: text(rule.id), direction: 'up' })
                    }
                  />
                  <ActionButton
                    label="↓"
                    action={() =>
                      moveAutomation({ orgSlug, id: text(rule.id), direction: 'down' })
                    }
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="mt-5">
        <CardHeader>
          <h2 className="font-bold">Recent automation results</h2>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {rows(data.recentRuns).length ? (
            rows(data.recentRuns).map((run) => (
              <p key={text(run.id)} className="border-b pb-2 last:border-0">
                {badge(run.status)}{' '}
                <span className="ml-2 text-muted">
                  {date(run.createdAt)} ·{' '}
                  {text((run.result as Row | null)?.mode) === 'manual'
                    ? 'Manual execution'
                    : 'Rule execution'}{' '}
                  · no response published
                  {text(run.error) !== '—' ? ` · ${text(run.error)}` : ''}
                </span>
              </p>
            ))
          ) : (
            <p className="text-muted">No automation runs yet.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
function AutomationForm({ orgSlug }: { orgSlug: string }) {
  const { notify } = useToast();
  const [pending, start] = useTransition();
  return (
    <form
      className="mb-5 grid gap-3 rounded-lg border bg-panel p-4 md:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        start(async () => {
          try {
            await saveAutomation({
              orgSlug,
              name: form.get('name'),
              trigger: form.get('trigger'),
              action: form.get('action'),
              keyword: form.get('keyword') || undefined,
            });
            notify('Automation saved.');
            event.currentTarget.reset();
          } catch (error) {
            notify(
              error instanceof Error ? error.message : 'Unable to save automation.',
              'danger',
            );
          }
        });
      }}
    >
      <Input required name="name" placeholder="Rule name" />
      <select name="trigger" className="rounded-lg border bg-panel px-3">
        <option value="LOW_RATING">Low rating</option>
        <option value="NEW_FEEDBACK">New feedback</option>
        <option value="KEYWORD_MATCH">Keyword match</option>
        <option value="UNANSWERED_AGE">Unanswered age</option>
      </select>
      <select name="action" className="rounded-lg border bg-panel px-3">
        <option value="CREATE_ALERT">Create alert</option>
        <option value="CREATE_DRAFT">Create draft</option>
        <option value="ASSIGN_MEMBER">Assign member</option>
        <option value="SET_STATUS">Set status</option>
      </select>
      <Input name="keyword" placeholder="Optional keyword" />
      <Button disabled={pending} type="submit">
        {pending ? 'Saving…' : 'Save rule'}
      </Button>
    </form>
  );
}

function Requests({
  data,
  orgSlug,
  canWrite,
}: Pick<Props, 'data' | 'orgSlug' | 'canWrite'>) {
  const [filter, setFilter] = useState('ALL');
  const [show, setShow] = useState(false);
  const items = rows(data.items).filter(
    (item) => filter === 'ALL' || text(item.status) === filter,
  );
  return (
    <>
      <PageHeading
        title="Review Requests"
        description="Local demo workflow only. Creating a request does not send an email or SMS."
      >
        {canWrite ? (
          <Button onClick={() => setShow(!show)}>
            {show ? 'Cancel' : 'Create request'}
          </Button>
        ) : null}
      </PageHeading>
      {show ? <RequestForm data={data} orgSlug={orgSlug} /> : null}
      <select
        aria-label="Filter request status"
        className="mb-4 rounded-lg border bg-panel px-3 py-2"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      >
        <option>ALL</option>
        <option>SENT</option>
        <option>DELIVERED</option>
        <option>CLICKED</option>
        <option>REVIEW_RECEIVED</option>
      </select>
      <Card>
        <CardContent className="divide-y p-0">
          {items.map((item) => (
            <div
              key={text(item.id)}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{text(item.recipientName)}</p>
                <p className="text-sm text-muted">
                  {text(item.channel)} · {date(item.createdAt)}
                </p>
              </div>
              {badge(item.status)}
              {canWrite && text(item.status) !== 'REVIEW_RECEIVED' ? (
                <ActionButton
                  label="Advance demo state"
                  action={() => advanceReviewRequest({ orgSlug, id: text(item.id) })}
                />
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
function RequestForm({
  data,
  orgSlug,
}: {
  data: Record<string, unknown>;
  orgSlug: string;
}) {
  const { notify } = useToast();
  const [pending, start] = useTransition();
  return (
    <form
      className="mb-5 grid gap-3 rounded-lg border bg-panel p-4 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        start(async () => {
          try {
            await createReviewRequest({
              orgSlug,
              recipientName: form.get('recipientName'),
              recipientContact: form.get('recipientContact'),
              channel: form.get('channel'),
              locationId: form.get('locationId') || undefined,
              message: form.get('message'),
              consent: form.get('consent') === 'on',
            });
            notify('Demo request recorded; nothing was sent.');
            event.currentTarget.reset();
          } catch (error) {
            notify(
              error instanceof Error ? error.message : 'Unable to create request.',
              'danger',
            );
          }
        });
      }}
    >
      <Input required name="recipientName" placeholder="Customer name" />
      <Input required name="recipientContact" placeholder="Email or phone" />
      <select name="channel" className="rounded-lg border bg-panel px-3">
        <option value="EMAIL">Email</option>
        <option value="SMS">SMS</option>
      </select>
      <select name="locationId" className="rounded-lg border bg-panel px-3">
        <option value="">No location</option>
        {rows(data.locations).map((location) => (
          <option key={text(location.id)} value={text(location.id)}>
            {text(location.name)}
          </option>
        ))}
      </select>
      <Input
        required
        name="message"
        defaultValue="Thank you for choosing us. Would you share your experience?"
      />
      <label className="flex items-center gap-2 text-sm">
        <input required name="consent" type="checkbox" /> Customer consent confirmed
      </label>
      <Button disabled={pending} type="submit">
        {pending ? 'Saving…' : 'Record demo request'}
      </Button>
    </form>
  );
}

function Reports({ data, orgSlug }: Pick<Props, 'data' | 'orgSlug'>) {
  return (
    <>
      <PageHeading
        title="Reports"
        description="Compare review performance for the selected time range."
      />
      <form className="mb-5 flex flex-wrap gap-3" action={`/app/${orgSlug}/reports`}>
        <select
          name="days"
          defaultValue={String(count(data.days))}
          className="rounded-lg border bg-panel px-3 py-2"
        >
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="180">Last 180 days</option>
        </select>
        <select name="locationId" className="rounded-lg border bg-panel px-3 py-2">
          <option value="">All locations</option>
          {rows(data.locations).map((location) => (
            <option key={text(location.id)} value={text(location.id)}>
              {text(location.name)}
            </option>
          ))}
        </select>
        <Button type="submit" variant="secondary">
          Apply filters
        </Button>
        <Button asChild>
          <Link href={`/app/${orgSlug}/reports/export?days=${count(data.days)}`}>
            Export safe CSV
          </Link>
        </Button>
      </form>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardContent>
            <p className="text-muted">Reviews in range</p>
            <p className="mt-2 text-3xl font-bold">{count(data.totalReviews)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-muted">Average rating</p>
            <p className="mt-2 text-3xl font-bold">{text(data.averageRating)}</p>
          </CardContent>
        </Card>
      </div>
      <Card className="mt-5">
        <CardContent className="overflow-auto p-0">
          <table className="w-full min-w-[520px]">
            <thead className="bg-background text-left text-xs uppercase text-muted">
              <tr>
                <th className="p-4">Location</th>
                <th>Reviews</th>
                <th>Rating</th>
                <th>Answered</th>
              </tr>
            </thead>
            <tbody>
              {rows(data.comparison).map((item) => (
                <tr key={text(item.locationId)} className="border-t">
                  <td className="p-4 font-semibold">{text(item.name)}</td>
                  <td>{count(item.reviews)}</td>
                  <td>{text(item.averageRating)}</td>
                  <td>{count(item.answered)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <p className="mt-3 text-xs text-muted">
        CSV includes only location-level aggregated metrics; customer names, contacts, and
        review text are excluded.
      </p>
    </>
  );
}

function Integrations({
  data,
  orgSlug,
  canWrite,
}: Pick<Props, 'data' | 'orgSlug' | 'canWrite'>) {
  const existing = rows(data.items);
  const catalog = [
    { source: 'GOOGLE', label: 'Google Business Profile' },
    { source: 'FACEBOOK', label: 'Facebook Page' },
    { source: 'YELP', label: 'Yelp' },
    { source: 'INSTAGRAM', label: 'Instagram' },
    { source: 'TRUSTPILOT', label: 'Trustpilot' },
  ];
  return (
    <>
      <PageHeading
        title="Integrations"
        description="Demo connectors are local only and never authorize an external account."
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {catalog.map((entry) => {
          const item = existing.find(
            (connector) => text(connector.source) === entry.source,
          );
          const connected = text(item?.state) === 'CONNECTED';
          const soon = ['INSTAGRAM', 'TRUSTPILOT'].includes(entry.source);
          return (
            <Card key={entry.source}>
              <CardContent>
                <div className="flex justify-between gap-2">
                  <h2 className="font-bold">{entry.label}</h2>
                  {badge(soon ? 'Coming soon' : (item?.state ?? 'Disconnected'))}
                </div>
                <p className="mt-3 min-h-10 text-sm text-muted">
                  {soon
                    ? 'This connector is not available in the MVP.'
                    : connected
                      ? 'Demo connection. No production credentials are stored.'
                      : 'Connect a local demo card to test the workflow.'}
                </p>
                {canWrite && !soon ? (
                  <div className="mt-4 flex gap-2">
                    {connected ? (
                      <ActionButton
                        label="Manual sync"
                        action={() =>
                          syncDemoIntegration({ orgSlug, id: text(item?.id) })
                        }
                      />
                    ) : (
                      <ActionButton
                        label="Connect demo"
                        action={() =>
                          connectDemoIntegration({ orgSlug, source: entry.source })
                        }
                      />
                    )}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <Card className="mt-5">
        <CardHeader>
          <h2 className="font-bold">Sync history</h2>
        </CardHeader>
        <CardContent>
          {rows(data.latestRuns).length ? (
            rows(data.latestRuns).map((run) => (
              <p key={text(run.id)} className="border-b py-2 text-sm">
                {badge(run.status)}{' '}
                <span className="ml-2 text-muted">
                  {date(run.startedAt)} · {count(run.importedCount)} imported ·{' '}
                  {count(run.skippedCount)} skipped
                  {text(run.error) !== '—' ? ` · ${text(run.error)}` : ''}
                </span>
              </p>
            ))
          ) : (
            <p className="text-muted">No demo syncs yet.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function Team({ data, orgSlug, canWrite }: Pick<Props, 'data' | 'orgSlug' | 'canWrite'>) {
  const [show, setShow] = useState(false);
  const roleLabel = (role: unknown) => {
    const value = text(role);
    if (value === 'RESPONDER') return 'Team Member';
    if (value === 'VIEWER') return 'Read Only';
    return value
      .split('_')
      .map((word) => word[0] + word.slice(1).toLowerCase())
      .join(' ');
  };
  return (
    <>
      <PageHeading
        title="Team"
        description={`${count(data.ownerCount)} active owner${count(data.ownerCount) === 1 ? '' : 's'}. The last owner cannot be demoted.`}
      >
        {canWrite ? (
          <Button onClick={() => setShow(!show)}>
            {show ? 'Cancel' : 'Invite member'}
          </Button>
        ) : null}
      </PageHeading>
      <p className="mb-4 text-sm text-muted">
        {canWrite
          ? 'Team access: you can invite people and manage roles.'
          : 'Read Only access: you can view the directory but cannot change it.'}
      </p>
      {show ? <InviteForm orgSlug={orgSlug} /> : null}
      <Card>
        <CardContent className="divide-y p-0">
          {rows(data.members).map((member) => (
            <div
              key={text(member.id)}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {text((member.user as Row)?.name) || text((member.user as Row)?.email)}
                </p>
                <p className="text-sm text-muted">
                  {text((member.user as Row)?.email)} · {roleLabel(member.role)}
                </p>
              </div>
              {canWrite ? (
                <select
                  aria-label={`Role for ${text((member.user as Row)?.email)}`}
                  defaultValue={text(member.role)}
                  className="rounded-lg border bg-panel px-3 py-2"
                  onChange={(event) => {
                    void updateMemberRole({
                      orgSlug,
                      id: text(member.id),
                      role: event.target.value,
                    }).catch(() => window.location.reload());
                  }}
                >
                  <option value="OWNER">Owner</option>
                  <option value="ADMIN">Admin</option>
                  <option value="MANAGER">Manager</option>
                  <option value="RESPONDER">Team Member</option>
                  <option value="VIEWER">Read Only</option>
                </select>
              ) : (
                badge(roleLabel(member.role))
              )}
            </div>
          ))}
        </CardContent>
      </Card>
      <h2 className="mb-3 mt-6 text-lg font-bold">Pending invitations</h2>
      {rows(data.invitations).length ? (
        <Card>
          <CardContent>
            {rows(data.invitations).map((invite) => (
              <p key={text(invite.id)} className="border-b py-2 text-sm">
                {text(invite.email)} · {badge(roleLabel(invite.role))} · expires{' '}
                {date(invite.expiresAt)}
              </p>
            ))}
          </CardContent>
        </Card>
      ) : (
        <p className="text-muted">No pending invitations.</p>
      )}
      <p className="mt-4 text-sm text-muted">
        Assignments are intentionally visible at the workspace level; location-scoped
        assignment is not enabled in this MVP.
      </p>
    </>
  );
}
function InviteForm({ orgSlug }: { orgSlug: string }) {
  const { notify } = useToast();
  const [pending, start] = useTransition();
  return (
    <form
      className="mb-5 flex flex-wrap gap-3 rounded-lg border bg-panel p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        start(async () => {
          try {
            await inviteTeamMember({
              orgSlug,
              email: form.get('email'),
              role: form.get('role'),
            });
            notify('Invitation created.');
            event.currentTarget.reset();
          } catch (error) {
            notify(
              error instanceof Error ? error.message : 'Unable to invite member.',
              'danger',
            );
          }
        });
      }}
    >
      <Input required name="email" type="email" placeholder="teammate@example.com" />
      <select name="role" className="rounded-lg border bg-panel px-3">
        <option value="RESPONDER">Team Member</option>
        <option value="MANAGER">Manager</option>
        <option value="ADMIN">Admin</option>
        <option value="VIEWER">Read Only</option>
      </select>
      <Button disabled={pending} type="submit">
        Invite
      </Button>
    </form>
  );
}

function Settings({
  data,
  orgSlug,
  canWrite,
}: Pick<Props, 'data' | 'orgSlug' | 'canWrite'>) {
  const org = data.organization as Row;
  const settings = (data.settings as Row | null) ?? {};
  const { notify } = useToast();
  const [pending, start] = useTransition();
  return (
    <>
      <PageHeading
        title="Settings"
        description="Business profile, AI voice, alerts, and workspace governance."
      />
      {canWrite ? (
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            start(async () => {
              try {
                await saveSettings({
                  orgSlug,
                  name: form.get('name'),
                  timezone: form.get('timezone'),
                  website: form.get('website'),
                  serviceCategory: form.get('serviceCategory'),
                  brandVoice: form.get('brandVoice'),
                  responseGuidelines: form.get('responseGuidelines'),
                  wordsToUse: form.get('wordsToUse'),
                  wordsToAvoid: form.get('wordsToAvoid'),
                  defaultSignOff: form.get('defaultSignOff'),
                  requireResponseApproval: form.get('requireResponseApproval') === 'on',
                });
                notify('Settings saved.');
              } catch (error) {
                notify(
                  error instanceof Error ? error.message : 'Unable to save settings.',
                  'danger',
                );
              }
            });
          }}
        >
          <Card>
            <CardHeader>
              <h2 className="font-bold">Business profile</h2>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              <Input
                name="name"
                defaultValue={text(org.name)}
                aria-label="Business name"
              />
              <Input
                name="timezone"
                defaultValue={text(org.timezone)}
                aria-label="Timezone"
              />
              <Input
                name="website"
                defaultValue={
                  text(settings.website) === '—' ? '' : text(settings.website)
                }
                placeholder="Website"
              />
              <Input
                name="serviceCategory"
                defaultValue={
                  text(settings.serviceCategory) === '—'
                    ? ''
                    : text(settings.serviceCategory)
                }
                placeholder="Service category"
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <h2 className="font-bold">AI voice and response controls</h2>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Input
                name="brandVoice"
                defaultValue={
                  text(settings.brandVoice) === '—' ? '' : text(settings.brandVoice)
                }
                placeholder="Brand voice"
              />
              <textarea
                name="responseGuidelines"
                defaultValue={
                  text(settings.responseGuidelines) === '—'
                    ? ''
                    : text(settings.responseGuidelines)
                }
                className="min-h-24 rounded-lg border bg-panel p-3"
                placeholder="Response guidelines"
              />
              <Input
                name="wordsToUse"
                defaultValue={rows(settings.wordsToUse).map(text).join(', ')}
                placeholder="Words to use, comma separated"
              />
              <Input
                name="wordsToAvoid"
                defaultValue={rows(settings.wordsToAvoid).map(text).join(', ')}
                placeholder="Words to avoid, comma separated"
              />
              <Input
                name="defaultSignOff"
                defaultValue={
                  text(settings.defaultSignOff) === '—'
                    ? ''
                    : text(settings.defaultSignOff)
                }
                placeholder="Default sign-off"
              />
              <label className="flex items-center gap-2">
                <input
                  name="requireResponseApproval"
                  type="checkbox"
                  defaultChecked={Boolean(settings.requireResponseApproval)}
                />{' '}
                Require approval before a response can publish
              </label>
            </CardContent>
          </Card>
          <Button disabled={pending} type="submit">
            {pending ? 'Saving…' : 'Save settings'}
          </Button>
        </form>
      ) : (
        <EmptyState
          title="Settings are read-only"
          description="Ask an owner or administrator to make workspace changes."
        />
      )}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <CardContent>
            <h2 className="font-bold">Workspace overview</h2>
            <p className="mt-2 text-muted">
              {count(data.memberCount)} active team members ·{' '}
              {
                rows(data.connectors).filter((item) => text(item.state) === 'CONNECTED')
                  .length
              }{' '}
              connected demos
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <h2 className="font-bold">Recent audit log</h2>
            {rows(data.audits).map((audit) => (
              <p key={text(audit.id)} className="mt-2 text-sm text-muted">
                {text(audit.action)} · {date(audit.createdAt)}
              </p>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export function SupportingPage(props: Props) {
  switch (props.kind) {
    case 'insights':
      return <Insights data={props.data} />;
    case 'alerts':
      return <Alerts {...props} />;
    case 'locations':
      return <Locations {...props} />;
    case 'location':
      return <Location {...props} />;
    case 'automations':
      return <Automations {...props} />;
    case 'requests':
      return <Requests {...props} />;
    case 'reports':
      return <Reports {...props} />;
    case 'integrations':
      return <Integrations {...props} />;
    case 'team':
      return <Team {...props} />;
    case 'settings':
      return <Settings {...props} />;
  }
}
