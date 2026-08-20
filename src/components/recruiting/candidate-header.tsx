'use client';

import { Check, GitCompare, MapPin, Star } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { updateCandidateStatus } from '@/app/app/[orgSlug]/candidates/actions';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { formatDate } from '@/components/recruiting/format';
import {
  candidateStatusLabel,
  candidateStatusVariant,
  formatScore,
  formatYearsExperience,
  matchLabelVariant,
  scoreTextClass,
} from '@/components/recruiting/candidate-format';
import type { CandidateDetailMatch } from '@/server/services/recruiting-queries';

type CandidateHeaderCandidate = {
  id: string;
  fullName: string | null;
  currentTitle: string | null;
  currentEmployer: string | null;
  location: string | null;
  email: string | null;
  yearsOfExperience: number | null;
  createdAt: Date;
};

type CandidateHeaderProps = {
  candidate: CandidateHeaderCandidate;
  match: CandidateDetailMatch | null;
  orgSlug: string;
  canWrite: boolean;
};

/** Initials for the avatar bubble, falling back to "?" for unnamed candidates. */
function initials(name: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Conic-gradient score ring with the percentage centered inside. */
function ScoreRing({ score }: { score: number | null }) {
  const pct = score === null ? 0 : Math.round(score);
  const degrees = (pct / 100) * 360;
  const color =
    pct >= 90
      ? 'var(--success)'
      : pct >= 80
        ? 'var(--brand)'
        : pct >= 70
          ? 'var(--warning)'
          : 'var(--muted)';
  return (
    <div
      className="grid size-16 shrink-0 place-items-center rounded-full"
      style={{
        background: `conic-gradient(${color} ${degrees}deg, var(--background) ${degrees}deg)`,
      }}
      aria-hidden="true"
    >
      <div
        className="grid size-12 place-items-center rounded-full bg-panel text-sm font-bold"
        style={{ color }}
      >
        {score === null ? '—' : `${pct}%`}
      </div>
    </div>
  );
}

/**
 * Prominent hero card at the top of the candidate detail page: identity, current
 * role, location, the overall match score with its label, a years-of-experience
 * summary, and quick review/shortlist/compare actions.
 */
export function CandidateHeader({
  candidate,
  match,
  orgSlug,
  canWrite,
}: CandidateHeaderProps) {
  const { notify } = useToast();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const status = match?.status ?? 'NEW';
  const overallScore = match?.overallScore ?? null;
  const matchLabel = match?.matchLabel ?? null;
  const yearsLabel = formatYearsExperience(candidate.yearsOfExperience);

  function runStatusUpdate(next: 'REVIEWED' | 'SHORTLISTED', successMessage: string) {
    startTransition(async () => {
      const result = await updateCandidateStatus(candidate.id, next);
      if (!result.ok) {
        notify(result.message, 'danger');
        return;
      }
      notify(successMessage);
    });
  }

  function handleCompare() {
    router.push(`/app/${orgSlug}/candidates/compare?ids=${candidate.id}`);
  }

  const headlineParts = [
    candidate.currentTitle,
    candidate.currentEmployer ? `at ${candidate.currentEmployer}` : null,
  ].filter(Boolean) as string[];
  const headline = headlineParts.join(' ');

  return (
    <Card>
      <CardContent>
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-soft text-lg font-bold text-brand-dark">
              {initials(candidate.fullName)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">
                  {candidate.fullName ?? 'Unnamed candidate'}
                </h1>
                <Badge variant={candidateStatusVariant(status)}>
                  {candidateStatusLabel(status)}
                </Badge>
              </div>
              {headline ? (
                <p className="mt-1 text-sm text-muted">{headline}</p>
              ) : null}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                {candidate.location ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    {candidate.location}
                  </span>
                ) : null}
                {candidate.email ? <span>{candidate.email}</span> : null}
              </div>
              <p className="mt-1 text-xs text-faint">
                {match ? (
                  <>
                    Matched for{' '}
                    <Link
                      href={`/app/${orgSlug}/jobs/${match.jobId}`}
                      className="font-semibold text-brand hover:underline"
                    >
                      {match.job.title}
                    </Link>
                  </>
                ) : (
                  'No job match yet'
                )}{' '}
                · Added {formatDate(candidate.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <ScoreRing score={overallScore} />
            <div>
              <p className={`text-3xl font-bold leading-none ${scoreTextClass(overallScore)}`}>
                {formatScore(overallScore)}
              </p>
              {matchLabel ? (
                <Badge variant={matchLabelVariant(matchLabel)} className="mt-1.5">
                  {matchLabel}
                </Badge>
              ) : null}
              {yearsLabel ? (
                <p className="mt-1.5 text-xs text-faint">{yearsLabel} of experience</p>
              ) : null}
            </div>
          </div>
        </div>

        {canWrite ? (
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => runStatusUpdate('REVIEWED', 'Marked as reviewed')}
              disabled={isPending || status === 'REVIEWED'}
            >
              <Check className="size-4" aria-hidden="true" />
              {status === 'REVIEWED' ? 'Reviewed' : 'Mark Reviewed'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => runStatusUpdate('SHORTLISTED', 'Added to shortlist')}
              disabled={isPending || status === 'SHORTLISTED'}
            >
              <Star className="size-4" aria-hidden="true" />
              {status === 'SHORTLISTED' ? 'Shortlisted' : 'Add to Shortlist'}
            </Button>
            <Button size="sm" variant="secondary" onClick={handleCompare} disabled={isPending}>
              <GitCompare className="size-4" aria-hidden="true" />
              Compare
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
