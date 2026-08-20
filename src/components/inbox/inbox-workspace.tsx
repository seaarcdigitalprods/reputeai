'use client';

import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';

import { bulkSetStatusAction } from '@/app/app/[orgSlug]/inbox/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import {
  enumLabel,
  sentiments,
  shortDate,
  sources,
  stars,
  statuses,
  toneFor,
  urgencies,
} from './feedback-utils';

type Row = {
  id: string;
  authorName: string | null;
  body: string | null;
  rating: number | null;
  source: string;
  type: string;
  status: string;
  urgency: string;
  version: number;
  publishedAt: string | Date;
  locationId: string | null;
  assigneeMembershipId: string | null;
  analysis: { sentimentScore: number; sentimentLevel: string; topics: string[] } | null;
  publishedResponse: { id: string } | null;
};
type Option = { id: string; name: string };
type Membership = { id: string; role: string };

type Props = {
  orgSlug: string;
  page: number;
  pageCount: number;
  total: number;
  items: Row[];
  locations: Option[];
  memberships: Membership[];
  canMutate: boolean;
};

function SelectFilter({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: readonly string[] | Option[];
  value: string;
  onChange: (name: string, value: string) => void;
}) {
  return (
    <label className="grid gap-1 text-xs font-semibold text-muted">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(name, event.target.value)}
        className="min-h-9 rounded-lg border bg-panel px-2 text-sm font-normal text-foreground"
      >
        <option value="">All</option>
        {options.map((option) => {
          const value = typeof option === 'string' ? option : option.id;
          return (
            <option key={value} value={value}>
              {typeof option === 'string' ? enumLabel(option) : option.name}
            </option>
          );
        })}
      </select>
    </label>
  );
}

export function InboxWorkspace({
  orgSlug,
  page,
  pageCount,
  total,
  items,
  locations,
  memberships,
  canMutate,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { notify } = useToast();
  const [selected, setSelected] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const selectedRows = useMemo(
    () => items.filter((item) => selected.includes(item.id)),
    [items, selected],
  );
  const update = (name: string, value: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete('page');
    router.push(`/app/${orgSlug}/inbox?${next.toString()}`);
  };
  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    update('search', search.trim());
  };
  const bulkStatus = (status: string) =>
    startTransition(async () => {
      const result = await bulkSetStatusAction({
        orgSlug,
        items: selectedRows.map((row) => ({
          feedbackId: row.id,
          expectedVersion: row.version,
        })),
        status: status as (typeof statuses)[number],
      });
      if (!result.ok) notify(result.message, 'danger');
      else {
        notify(result.message);
        setSelected([]);
        router.refresh();
      }
    });
  const query = (updates: Record<string, string>) => {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    router.push(`/app/${orgSlug}/inbox?${next.toString()}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">
            Unified feedback
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Inbox</h1>
          <p className="mt-1 text-sm text-muted">
            Reviews and social comments in one response workflow.
          </p>
        </div>
        <div className="rounded-lg border bg-panel px-3 py-2 text-sm text-muted">
          <strong className="text-foreground">{total.toLocaleString()}</strong> matching
          items
        </div>
      </div>
      <Card className="p-4">
        <form
          onSubmit={submitSearch}
          className="flex flex-col gap-3 lg:flex-row lg:items-end"
        >
          <label className="relative flex-1">
            <span className="sr-only">Search feedback</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search customer, review text, or topic…"
              className="pl-9"
            />
          </label>
          <Button type="submit" variant="secondary">
            <Filter className="size-4" />
            Search
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push(`/app/${orgSlug}/inbox`)}
          >
            Clear filters
          </Button>
        </form>
        <details className="mt-4 border-t pt-4" open>
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
            <SlidersHorizontal className="size-4" />
            Filters
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            <SelectFilter
              label="Source"
              name="source"
              options={sources}
              value={searchParams.get('source') ?? ''}
              onChange={update}
            />
            <SelectFilter
              label="Type"
              name="type"
              options={['REVIEW', 'SOCIAL_COMMENT']}
              value={searchParams.get('type') ?? ''}
              onChange={update}
            />
            <SelectFilter
              label="Rating"
              name="rating"
              options={['1', '2', '3', '4', '5']}
              value={searchParams.get('rating') ?? ''}
              onChange={update}
            />
            <SelectFilter
              label="Location"
              name="locationId"
              options={locations}
              value={searchParams.get('locationId') ?? ''}
              onChange={update}
            />
            <SelectFilter
              label="Sentiment"
              name="sentiment"
              options={sentiments}
              value={searchParams.get('sentiment') ?? ''}
              onChange={update}
            />
            <SelectFilter
              label="Status"
              name="status"
              options={statuses}
              value={searchParams.get('status') ?? ''}
              onChange={update}
            />
            <SelectFilter
              label="Assignee"
              name="assigneeMembershipId"
              options={memberships.map((member) => ({
                id: member.id,
                name: enumLabel(member.role),
              }))}
              value={searchParams.get('assigneeMembershipId') ?? ''}
              onChange={update}
            />
            <SelectFilter
              label="Urgency"
              name="urgency"
              options={urgencies}
              value={searchParams.get('urgency') ?? ''}
              onChange={update}
            />
            <SelectFilter
              label="Responded"
              name="responded"
              options={['true', 'false']}
              value={searchParams.get('responded') ?? ''}
              onChange={update}
            />
            <label className="grid gap-1 text-xs font-semibold text-muted">
              From
              <input
                aria-label="From date"
                type="date"
                value={searchParams.get('from') ?? ''}
                onChange={(event) => update('from', event.target.value)}
                className="min-h-9 rounded-lg border bg-panel px-2 text-sm font-normal text-foreground"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-muted">
              To
              <input
                aria-label="To date"
                type="date"
                value={searchParams.get('to') ?? ''}
                onChange={(event) => update('to', event.target.value)}
                className="min-h-9 rounded-lg border bg-panel px-2 text-sm font-normal text-foreground"
              />
            </label>
          </div>
        </details>
      </Card>
      {canMutate && selected.length > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-brand/20 bg-brand-soft p-3">
          <span className="font-semibold text-brand-dark">
            {selected.length} selected
          </span>
          <label className="flex items-center gap-2 text-sm">
            Set status{' '}
            <select
              aria-label="Bulk status"
              defaultValue=""
              onChange={(event) => event.target.value && bulkStatus(event.target.value)}
              disabled={isPending}
              className="rounded border bg-panel p-1"
            >
              <option value="" disabled>
                Choose status
              </option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {enumLabel(status)}
                </option>
              ))}
            </select>
          </label>
          <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
            Clear
          </Button>
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState
          title="No feedback matches these filters"
          description="Try removing a filter or search for a different customer or topic."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left">
              <thead className="border-b bg-background text-xs uppercase tracking-wide text-muted">
                <tr>
                  {canMutate && (
                    <th className="w-10 px-4 py-3">
                      <input
                        aria-label="Select all feedback"
                        type="checkbox"
                        checked={selected.length === items.length}
                        onChange={(event) =>
                          setSelected(
                            event.target.checked ? items.map((item) => item.id) : [],
                          )
                        }
                      />
                    </th>
                  )}
                  <th className="px-3 py-3">Feedback</th>
                  <th className="px-3 py-3">Source</th>
                  <th className="px-3 py-3">Signal</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b last:border-0 hover:bg-background"
                  >
                    {canMutate && (
                      <td className="px-4 py-4">
                        <input
                          aria-label={`Select ${item.authorName ?? 'feedback'}`}
                          type="checkbox"
                          checked={selected.includes(item.id)}
                          onChange={(event) =>
                            setSelected((current) =>
                              event.target.checked
                                ? [...current, item.id]
                                : current.filter((id) => id !== item.id),
                            )
                          }
                        />
                      </td>
                    )}
                    <td className="max-w-xl px-3 py-4">
                      <Link href={`/app/${orgSlug}/inbox/${item.id}`} className="block">
                        <p className="font-semibold hover:text-brand">
                          {item.authorName ?? 'Unknown customer'}{' '}
                          <span className="ml-2 font-normal text-warning">
                            {stars(item.rating)}
                          </span>
                        </p>
                        <p className="mt-1 line-clamp-2 text-sm text-muted">
                          {item.body ?? 'No written feedback.'}
                        </p>
                      </Link>
                    </td>
                    <td className="px-3 py-4">
                      <p className="font-medium">{enumLabel(item.source)}</p>
                      <p className="text-xs text-muted">{enumLabel(item.type)}</p>
                    </td>
                    <td className="px-3 py-4">
                      {item.analysis ? (
                        <>
                          <Badge variant={toneFor(item.analysis.sentimentLevel)}>
                            {enumLabel(item.analysis.sentimentLevel)}
                          </Badge>
                          <p className="mt-1 text-xs text-muted">
                            {item.analysis.sentimentScore > 0 ? '+' : ''}
                            {item.analysis.sentimentScore} sentiment
                          </p>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-4">
                      <Badge variant={toneFor(item.status)}>
                        {enumLabel(item.status)}
                      </Badge>
                      {item.urgency !== 'NONE' && (
                        <p className="mt-1 text-xs font-semibold text-danger">
                          {enumLabel(item.urgency)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-sm text-muted">
                      {shortDate(item.publishedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="divide-y md:hidden">
            {items.map((item) => (
              <Link
                key={item.id}
                href={`/app/${orgSlug}/inbox/${item.id}`}
                className="block p-4 hover:bg-background"
              >
                <div className="flex justify-between gap-3">
                  <p className="font-semibold">{item.authorName ?? 'Unknown customer'}</p>
                  <span className="text-xs text-warning">{stars(item.rating)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-muted">
                  {item.body ?? 'No written feedback.'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge variant={toneFor(item.status)}>{enumLabel(item.status)}</Badge>
                  {item.analysis && (
                    <Badge variant={toneFor(item.analysis.sentimentLevel)}>
                      {item.analysis.sentimentScore > 0 ? '+' : ''}
                      {item.analysis.sentimentScore}
                    </Badge>
                  )}
                  <span className="text-xs text-muted">
                    {enumLabel(item.source)} · {shortDate(item.publishedAt)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}
      {pageCount > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted">
            Page {page} of {pageCount}
          </p>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => query({ page: String(page - 1) })}
            >
              <ChevronLeft className="size-4" />
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= pageCount}
              onClick={() => query({ page: String(page + 1) })}
            >
              Next
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
