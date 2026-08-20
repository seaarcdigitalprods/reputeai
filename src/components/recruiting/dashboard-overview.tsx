'use client';

import { Briefcase, Clock, Plus, Star, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentType } from 'react';

import type { DashboardData } from '@/server/services/recruiting-queries';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  formatDate,
  jobStatusBadgeVariant,
  jobStatusLabel,
} from '@/components/recruiting/format';

type KpiCardProps = {
  label: string;
  value: number;
  context: string;
  icon: ComponentType<{ className?: string }>;
};

function KpiCard({ label, value, context, icon: Icon }: KpiCardProps) {
  return (
    <Card className="min-h-[9.5rem]">
      <CardContent className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-3">
          <span className="text-xs font-medium text-muted">{label}</span>
          <span className="grid size-5 place-items-center rounded bg-brand-soft text-brand">
            <Icon className="size-3.5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-4 text-3xl font-bold leading-none tracking-tight">{value}</p>
        <p className="mt-2 text-[11px] text-faint">{context}</p>
      </CardContent>
    </Card>
  );
}

const JOB_DETAIL_PREFIX = '/jobs/';

export function DashboardOverview({
  data,
  orgSlug,
  canWrite = true,
}: {
  data: DashboardData;
  orgSlug: string;
  canWrite?: boolean;
}) {
  const router = useRouter();
  const { kpis, recentJobs } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Jobs overview</h1>
          <p className="mt-1 text-sm text-muted">
            Track active roles and your candidate pipeline at a glance.
          </p>
        </div>
        {canWrite ? (
          <Button asChild>
            <Link href={`/app/${orgSlug}/jobs/create`}>
              <Plus className="size-4" aria-hidden="true" />
              Create New Job
            </Link>
          </Button>
        ) : null}
      </div>

      <section
        aria-label="Key recruiting metrics"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label="Active Jobs"
          value={kpis.activeJobs}
          context="Roles currently accepting candidates"
          icon={Briefcase}
        />
        <KpiCard
          label="Candidates Analyzed"
          value={kpis.candidatesAnalyzed}
          context="Resumes parsed and scored"
          icon={Users}
        />
        <KpiCard
          label="Strong Matches"
          value={kpis.strongMatches}
          context="Candidates scoring 90 or higher"
          icon={Star}
        />
        <KpiCard
          label="Awaiting Review"
          value={kpis.awaitingReview}
          context="Unreviewed matched candidates"
          icon={Clock}
        />
      </section>

      {recentJobs.length === 0 ? (
        <EmptyState
          title="No jobs yet"
          description="Create your first job posting to start parsing requirements and ranking candidates."
        />
      ) : (
        <section>
          <Card>
            <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
              <div>
                <h2 className="font-bold">Recent Jobs</h2>
                <p className="mt-1 text-xs text-muted">Your most recently created roles</p>
              </div>
              {canWrite ? (
                <Button asChild variant="primary" size="sm">
                  <Link href={`/app/${orgSlug}/jobs/create`}>+ New Job</Link>
                </Button>
              ) : null}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-xs font-semibold text-muted">
                      Job Title
                    </th>
                    <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-xs font-semibold text-muted">
                      Department
                    </th>
                    <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-xs font-semibold text-muted">
                      Candidates
                    </th>
                    <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-xs font-semibold text-muted">
                      Top Match
                    </th>
                    <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-xs font-semibold text-muted">
                      Status
                    </th>
                    <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-xs font-semibold text-muted">
                      Created
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recentJobs.map((job) => (
                    <tr
                      key={job.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => router.push(`/app/${orgSlug}${JOB_DETAIL_PREFIX}${job.id}`)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          router.push(`/app/${orgSlug}${JOB_DETAIL_PREFIX}${job.id}`);
                        }
                      }}
                      className="cursor-pointer border-t transition-colors hover:bg-background"
                    >
                      <td className="px-5 py-3.5 font-semibold text-foreground">{job.title}</td>
                      <td className="px-5 py-3.5 text-muted">{job.department ?? '—'}</td>
                      <td className="px-5 py-3.5 font-semibold">{job.candidateCount}</td>
                      <td className="px-5 py-3.5">
                        {job.topMatch === null ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <span className="font-semibold">{job.topMatch}</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={jobStatusBadgeVariant(job.status)}>
                          {jobStatusLabel(job.status)}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-muted">{formatDate(job.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>
      )}
    </div>
  );
}
