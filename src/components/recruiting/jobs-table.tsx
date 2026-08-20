'use client';

import { Eye, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import type { JobsPageData } from '@/server/services/recruiting-queries';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  employmentTypeLabel,
  formatDate,
  jobStatusBadgeVariant,
  jobStatusLabel,
  workLocationLabel,
} from '@/components/recruiting/format';

const STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'CLOSED', label: 'Closed' },
] as const;

export function JobsTable({
  data,
  orgSlug,
  canWrite = true,
}: {
  data: JobsPageData;
  orgSlug: string;
  canWrite?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentStatus = searchParams.get('status') ?? '';

  const { jobs, total, page, pageSize } = data;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function navigate(status: string, nextPage?: number) {
    const params = new URLSearchParams(searchParams.toString());
    if (status) params.set('status', status);
    else params.delete('status');
    if (nextPage && nextPage > 1) params.set('page', String(nextPage));
    else params.delete('page');
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Jobs</h1>
          <p className="mt-1 text-sm text-muted">
            Manage your job postings and review ranked candidates.
          </p>
        </div>
        {canWrite ? (
          <Button asChild>
            <Link href={`/app/${orgSlug}/jobs/create`}>
              <Plus className="size-4" aria-hidden="true" />
              Create Job
            </Link>
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((filter) => {
          const active = currentStatus === filter.value;
          return (
            <button
              key={filter.value || 'all'}
              type="button"
              onClick={() => navigate(filter.value, 1)}
              className={
                active
                  ? 'inline-flex items-center rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-semibold text-foreground shadow-sm'
                  : 'inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-background hover:text-foreground'
              }
              aria-pressed={active}
            >
              {filter.label}
            </button>
          );
        })}
      </div>

      {jobs.length === 0 ? (
        <EmptyState
          title="No jobs yet"
          description="Create your first job posting to start parsing requirements and ranking candidates."
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {['Job Title', 'Department', 'Location', 'Type', 'Candidates', 'Status', 'Created', ''].map(
                    (heading) => (
                      <th
                        key={heading}
                        className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-xs font-semibold text-muted"
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => {
                  const detailHref = `/app/${orgSlug}/jobs/${job.id}`;
                  const typeLabel = employmentTypeLabel(job.employmentType);
                  const locationLabel = workLocationLabel(job.workLocation);
                  const locationText = [locationLabel, job.location]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <tr key={job.id} className="border-t transition-colors hover:bg-background">
                      <td className="px-5 py-3.5 font-semibold text-foreground">
                        <Link href={detailHref} className="hover:text-brand">
                          {job.title}
                        </Link>
                      </td>
                      <td className="px-5 py-3.5 text-muted">{job.department ?? '—'}</td>
                      <td className="px-5 py-3.5 text-muted">{locationText || '—'}</td>
                      <td className="px-5 py-3.5 text-muted">{typeLabel ?? '—'}</td>
                      <td className="px-5 py-3.5 font-semibold">{job.candidateCount}</td>
                      <td className="px-5 py-3.5">
                        <Badge variant={jobStatusBadgeVariant(job.status)}>
                          {jobStatusLabel(job.status)}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-muted">{formatDate(job.createdAt)}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1">
                          <Button asChild variant="ghost" size="sm" aria-label={`View ${job.title}`}>
                            <Link href={detailHref}>
                              <Eye className="size-3.5" aria-hidden="true" />
                              <span className="sr-only">View</span>
                            </Link>
                          </Button>
                          <Button asChild variant="ghost" size="sm" aria-label={`Edit ${job.title}`}>
                            <Link href={detailHref}>
                              <Pencil className="size-3.5" aria-hidden="true" />
                              <span className="sr-only">Edit</span>
                            </Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t px-5 py-3">
              <p className="text-xs text-muted">
                Page {page} of {totalPages} · {total} job{total === 1 ? '' : 's'}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => navigate(currentStatus, page - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => navigate(currentStatus, page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      )}
    </div>
  );
}
