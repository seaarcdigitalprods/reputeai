'use client';

import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  GitCompare,
  Loader2,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { scoreCandidates } from '@/app/app/[orgSlug]/candidates/actions';

import type { RankingCandidate, RankingData } from '@/server/services/recruiting-queries';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/components/ui/cn';
import {
  candidateStatusBadgeVariant,
  candidateStatusLabel,
  matchLabelBadgeVariant,
  scoreBarColor,
  scorePercent,
} from '@/components/recruiting/format';
import { ResumeUploadDialog } from '@/components/recruiting/resume-upload-dialog';

const MAX_COMPARE = 3;

type SortField = 'score' | 'yoe' | 'experience';

type LocalFilters = {
  minScore: string;
  maxScore: string;
  minYoe: string;
  maxYoe: string;
  skills: string;
};

function emptyFilters(): LocalFilters {
  return { minScore: '', maxScore: '', minYoe: '', maxYoe: '', skills: '' };
}

/** Two-letter initials from a full name, falling back to an em dash. */
function initials(name: string | null): string {
  if (!name) return '—';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '—';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0]! + parts[parts.length - 1][0]!).toUpperCase();
}

function setOrDelete(params: URLSearchParams, key: string, value: string) {
  const trimmed = value.trim();
  if (trimmed === '') params.delete(key);
  else params.set(key, trimmed);
}

export function CandidateRankingTable({
  data,
  orgSlug,
  jobId,
  canScore,
}: {
  data: RankingData;
  orgSlug: string;
  jobId: string;
  canScore: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { notify } = useToast();

  const job = data.job;
  const currentSortBy = searchParams.get('sortBy');
  const currentSortDir = searchParams.get('sortDir') === 'asc' ? 'asc' : 'desc';

  const [filters, setFilters] = useState<LocalFilters>(() => ({
    minScore: searchParams.get('minScore') ?? '',
    maxScore: searchParams.get('maxScore') ?? '',
    minYoe: searchParams.get('minYoe') ?? '',
    maxYoe: searchParams.get('maxYoe') ?? '',
    skills: searchParams.get('skills') ?? '',
  }));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [scoring, setScoring] = useState(false);

  // Debounce filter input into URL search params. Score range and years of
  // experience are filtered server-side; the skills term is applied client-side
  // (Prisma array ops can't do substring search) but is persisted for shareable URLs.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      setOrDelete(params, 'minScore', filters.minScore);
      setOrDelete(params, 'maxScore', filters.maxScore);
      setOrDelete(params, 'minYoe', filters.minYoe);
      setOrDelete(params, 'maxYoe', filters.maxYoe);
      setOrDelete(params, 'skills', filters.skills);
      const next = params.toString();
      if (next !== searchParams.toString()) {
        router.replace(next ? `${pathname}?${next}` : pathname);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [filters, searchParams, pathname, router]);

  const skillsTerm = filters.skills.trim().toLowerCase();
  const candidates = data.candidates;
  const visible = skillsTerm
    ? candidates.filter((c) =>
        c.skills.some((skill) => skill.toLowerCase().includes(skillsTerm)),
      )
    : candidates;

  const hasActiveFilters = Boolean(
    filters.minScore.trim() ||
      filters.maxScore.trim() ||
      filters.minYoe.trim() ||
      filters.maxYoe.trim() ||
      filters.skills.trim(),
  );

  function sortHref(field: SortField): string {
    const params = new URLSearchParams(searchParams.toString());
    const nextDir: 'asc' | 'desc' =
      currentSortBy === field && currentSortDir === 'desc' ? 'asc' : 'desc';
    params.set('sortBy', field);
    params.set('sortDir', nextDir);
    return `${pathname}?${params.toString()}`;
  }

  function clearFilters() {
    setFilters(emptyFilters());
  }

  function toggleSelect(candidateId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(candidateId)) {
        next.delete(candidateId);
        return next;
      }
      if (next.size >= MAX_COMPARE) {
        notify(`You can compare up to ${MAX_COMPARE} candidates`, 'danger');
        return prev;
      }
      next.add(candidateId);
      return next;
    });
  }

  function handleCompare() {
    const ids = [...selected].join(',');
    router.push(`/app/${orgSlug}/candidates/compare?ids=${ids}`);
  }

  async function handleScore() {
    setScoring(true);
    const result = await scoreCandidates(jobId);
    setScoring(false);
    if (result.ok) {
      notify(
        `Scored ${result.data.scored} candidate${result.data.scored === 1 ? '' : 's'}`,
      );
      router.refresh();
    } else {
      notify(result.message, 'danger');
    }
  }

  if (!job) return null;

  const showScoreButton = canScore && data.unscoredCount > 0;
  const candidateHref = (candidateId: string) =>
    `/app/${orgSlug}/candidates/${candidateId}`;

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href={`/app/${orgSlug}/jobs`} className="hover:text-brand">
          Jobs
        </Link>
        <span>/</span>
        <Link href={`/app/${orgSlug}/jobs/${job.id}`} className="hover:text-brand">
          {job.title}
        </Link>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Candidates — {job.title}
          </h1>
          <p className="text-sm text-muted">
            {visible.length} candidate{visible.length === 1 ? '' : 's'}
            {visible.length !== candidates.length
              ? ` of ${candidates.length} filtered`
              : ''}
            {' · ranked by match score'}
            {job.department ? ` · ${job.department}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showScoreButton ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleScore}
              disabled={scoring}
            >
              {scoring ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-3.5" aria-hidden="true" />
              )}
              {scoring
                ? 'Scoring…'
                : `Score Candidates (${data.unscoredCount})`}
            </Button>
          ) : null}
          {selected.size >= 2 ? (
            <Button variant="secondary" size="sm" onClick={handleCompare}>
              <GitCompare className="size-3.5" aria-hidden="true" />
              Compare ({selected.size})
            </Button>
          ) : null}
          <ResumeUploadDialog onUploaded={() => router.refresh()} />
        </div>
      </div>

      {/* Filter bar */}
      <Card>
        <div className="flex flex-wrap items-end gap-4 p-4 px-5">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wide text-faint">
              Score range
            </span>
            <div className="flex items-center gap-1">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                placeholder="Min"
                aria-label="Minimum score"
                value={filters.minScore}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, minScore: e.target.value }))
                }
                className="h-8 w-16 text-xs"
              />
              <span className="text-faint">–</span>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                placeholder="Max"
                aria-label="Maximum score"
                value={filters.maxScore}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, maxScore: e.target.value }))
                }
                className="h-8 w-16 text-xs"
              />
              <span className="text-xs text-faint">%</span>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wide text-faint">
              Skills
            </span>
            <Input
              type="text"
              placeholder="Filter by skill"
              aria-label="Filter by skill"
              value={filters.skills}
              onChange={(e) =>
                setFilters((f) => ({ ...f, skills: e.target.value }))
              }
              className="h-8 w-44 text-xs"
            />
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wide text-faint">
              Years of experience
            </span>
            <div className="flex items-center gap-1">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="Min"
                aria-label="Minimum years"
                value={filters.minYoe}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, minYoe: e.target.value }))
                }
                className="h-8 w-16 text-xs"
              />
              <span className="text-faint">–</span>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="Max"
                aria-label="Maximum years"
                value={filters.maxYoe}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, maxYoe: e.target.value }))
                }
                className="h-8 w-16 text-xs"
              />
              <span className="text-xs text-faint">yrs</span>
            </div>
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto self-end text-xs font-semibold text-brand hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </Card>

      {candidates.length === 0 ? (
        data.unscoredCount > 0 ? (
          <Card>
            <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
              <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
                <Sparkles className="size-5" aria-hidden="true" />
              </span>
              <h2 className="text-base font-bold">
                {data.unscoredCount} candidate
                {data.unscoredCount === 1 ? '' : 's'} ready to score
              </h2>
              <p className="max-w-md leading-6 text-muted">
                Resumes have been uploaded and parsed. Score them against this
                job&apos;s requirements to see rankings.
              </p>
              {canScore ? (
                <Button onClick={handleScore} disabled={scoring}>
                  {scoring ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="size-4" aria-hidden="true" />
                  )}
                  {scoring ? 'Scoring…' : 'Score Candidates'}
                </Button>
              ) : null}
            </div>
          </Card>
        ) : (
          <EmptyState
            title="No candidates uploaded yet"
            description="Upload resumes to get started."
          />
        )
      ) : visible.length === 0 ? (
        <EmptyState
          title="No candidates match your filters"
          description="Try widening the score range, skills, or years of experience."
        />
      ) : (
        <Card>
          <div className="flex items-center justify-between gap-4 border-b px-5 py-3">
            <div className="flex items-center gap-2">
              <h2 className="font-bold">Ranked candidates</h2>
              <Badge variant="neutral">
                {visible.length} result{visible.length === 1 ? '' : 's'}
              </Badge>
            </div>
            {selected.size > 0 ? (
              <p className="text-xs text-muted">
                {selected.size} selected for compare
              </p>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-sm">
              <thead>
                <tr>
                  <th style={{ width: '2.5rem' }} className="bg-background px-4 py-3" />
                  <th className="whitespace-nowrap bg-background px-4 py-3 text-left text-xs font-semibold text-muted">
                    Rank
                  </th>
                  <th className="whitespace-nowrap bg-background px-4 py-3 text-left text-xs font-semibold text-muted">
                    Candidate
                  </th>
                  <SortHeader
                    field="score"
                    label="Match score"
                    sortBy={currentSortBy}
                    sortDir={currentSortDir}
                    href={sortHref('score')}
                  />
                  <th className="whitespace-nowrap bg-background px-4 py-3 text-left text-xs font-semibold text-muted">
                    Current title
                  </th>
                  <SortHeader
                    field="yoe"
                    label="YOE"
                    sortBy={currentSortBy}
                    sortDir={currentSortDir}
                    href={sortHref('yoe')}
                  />
                  <th className="whitespace-nowrap bg-background px-4 py-3 text-left text-xs font-semibold text-muted">
                    Location
                  </th>
                  <th className="whitespace-nowrap bg-background px-4 py-3 text-left text-xs font-semibold text-muted">
                    Top skills
                  </th>
                  <SortHeader
                    field="experience"
                    label="Exp. match"
                    sortBy={currentSortBy}
                    sortDir={currentSortDir}
                    href={sortHref('experience')}
                  />
                  <th className="whitespace-nowrap bg-background px-4 py-3 text-left text-xs font-semibold text-muted">
                    Status
                  </th>
                  <th style={{ width: '5rem' }} className="bg-background px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {visible.map((candidate, index) => (
                  <RankingRow
                    key={candidate.matchId}
                    candidate={candidate}
                    rank={index + 1}
                    href={candidateHref(candidate.candidateId)}
                    selected={selected.has(candidate.candidateId)}
                    onToggle={() => toggleSelect(candidate.candidateId)}
                    onNavigate={(href) => router.push(href)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function SortHeader({
  field,
  label,
  sortBy,
  sortDir,
  href,
}: {
  field: string;
  label: string;
  sortBy: string | null;
  sortDir: 'asc' | 'desc';
  href: string;
}) {
  const active = sortBy === field;
  return (
    <th className="whitespace-nowrap bg-background px-4 py-3 text-left text-xs font-semibold">
      <Link
        href={href}
        className={cn('inline-flex items-center gap-1 hover:text-brand', active && 'text-brand')}
      >
        {label}
        {active ? (
          sortDir === 'desc' ? (
            <ArrowDown className="size-3" aria-hidden="true" />
          ) : (
            <ArrowUp className="size-3" aria-hidden="true" />
          )
        ) : (
          <ChevronsUpDown className="size-3 opacity-35" aria-hidden="true" />
        )}
      </Link>
    </th>
  );
}

function ScoreBar({ value }: { value: number | null }) {
  const pct = value === null || !Number.isFinite(value) ? 0 : Math.round(value);
  return (
    <div>
      <span className="text-[0.8125rem] font-semibold">{scorePercent(value)}</span>
      <div className="mt-1 h-1 w-16 overflow-hidden rounded-full bg-background">
        <div
          className={cn('h-full rounded-full', scoreBarColor(value))}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function RankingRow({
  candidate,
  rank,
  href,
  selected,
  onToggle,
  onNavigate,
}: {
  candidate: RankingCandidate;
  rank: number;
  href: string;
  selected: boolean;
  onToggle: () => void;
  onNavigate: (href: string) => void;
}) {
  const scored = candidate.overallScore !== null;
  return (
    <tr
      onClick={() => onNavigate(href)}
      className="cursor-pointer border-t align-middle transition-colors hover:bg-background"
    >
      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
        <Checkbox
          aria-label={`Select ${candidate.fullName ?? 'candidate'}`}
          checked={selected}
          onChange={onToggle}
        />
      </td>
      <td className="px-4 py-3">
        <span
          className={cn(
            'grid size-6 place-items-center rounded-md text-xs font-bold',
            rank <= 3 ? 'bg-brand-soft text-brand-dark' : 'bg-background text-muted',
          )}
        >
          {rank}
        </span>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand-dark">
            {initials(candidate.fullName)}
          </span>
          <Link
            href={href}
            onClick={(e) => e.stopPropagation()}
            className="block truncate font-semibold text-foreground hover:text-brand"
          >
            {candidate.fullName ?? 'Unnamed candidate'}
          </Link>
        </div>
      </td>
      <td className="px-4 py-3">
        <span className="text-[0.8125rem] font-bold text-foreground">
          {scorePercent(candidate.overallScore)}
        </span>
        <div className="mt-0.5">
          <Badge
            variant={scored ? matchLabelBadgeVariant(candidate.matchLabel) : 'neutral'}
          >
            {scored ? candidate.matchLabel ?? 'Pending' : 'Pending'}
          </Badge>
        </div>
      </td>
      <td className="px-4 py-3">
        {candidate.currentTitle ? (
          <div>
            <p className="font-semibold text-foreground">
              {candidate.currentTitle}
            </p>
            {candidate.currentEmployer ? (
              <p className="text-[0.6875rem] text-faint">
                {candidate.currentEmployer}
              </p>
            ) : null}
          </div>
        ) : (
          <span className="text-muted">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <span className="text-[0.8125rem] font-semibold">
          {candidate.yearsOfExperience === null
            ? '—'
            : `${candidate.yearsOfExperience} yrs`}
        </span>
      </td>
      <td className="px-4 py-3 text-muted">{candidate.location ?? '—'}</td>
      <td className="px-4 py-3">
        {candidate.skills.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {candidate.skills.slice(0, 3).map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center rounded bg-brand-soft px-1.5 py-0.5 text-[0.6875rem] font-semibold text-brand-dark"
              >
                {skill}
              </span>
            ))}
            {candidate.skills.length > 3 ? (
              <span className="inline-flex items-center rounded bg-background px-1.5 py-0.5 text-[0.6875rem] font-semibold text-muted">
                +{candidate.skills.length - 3}
              </span>
            ) : null}
          </div>
        ) : (
          <span className="text-muted">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <ScoreBar value={candidate.experienceScore} />
      </td>
      <td className="px-4 py-3">
        <Badge variant={candidateStatusBadgeVariant(candidate.status)}>
          {candidateStatusLabel(candidate.status)}
        </Badge>
      </td>
      <td className="px-4 py-3">
        <Link
          href={href}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-muted hover:bg-background hover:text-foreground"
        >
          View →
        </Link>
      </td>
    </tr>
  );
}
