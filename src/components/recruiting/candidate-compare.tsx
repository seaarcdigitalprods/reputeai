'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  WEIGHT_CATEGORIES,
  categoryLabel,
  type BadgeVariant,
} from '@/components/recruiting/format';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';

/**
 * Candidate comparison view model.
 *
 * Built by the `compare` page (server component) from {@link CompareData} so the
 * client component only receives the trimmed, serializable fields it needs — no
 * parsed profiles, notes, or documents cross the server/client boundary. The
 * `statuses` arrays are kept in the same order as `candidates` so the component
 * can zip them without lookups.
 */

export type CompareCategoryScore = {
  category: string;
  score: number | null;
};

export type CompareRequirementStatus = {
  candidateId: string;
  /** `STRONG_MATCH` | `MATCH` | `PARTIAL_MATCH` | `NOT_FOUND`, or null when the candidate was never scored against the shared job. */
  matchStatus: string | null;
  score: number | null;
};

export type CompareRequirementRow = {
  requirementId: string;
  requirementText: string;
  category: string;
  priority: string;
  /** One entry per candidate, in `CompareView.candidates` order. */
  statuses: CompareRequirementStatus[];
};

export type CompareCandidate = {
  id: string;
  fullName: string;
  currentTitle: string | null;
  currentEmployer: string | null;
  yearsOfExperience: number | null;
  location: string | null;
  skills: string[];
  overallScore: number | null;
  matchLabel: string | null;
  status: string;
  categoryScores: CompareCategoryScore[];
  experience: Array<{ company: string; title: string }>;
  keyEmployers: string[];
  experienceSummary: string;
  detailHref: string;
};

export type CompareView = {
  candidates: CompareCandidate[];
  sharedJob: { id: string; title: string; department: string | null } | null;
  requirements: CompareRequirementRow[];
  backHref: string;
};

const MATCH_STATUS_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  STRONG_MATCH: { label: 'Strong Match', variant: 'success' },
  MATCH: { label: 'Match', variant: 'brand' },
  PARTIAL_MATCH: { label: 'Partial', variant: 'warning' },
  NOT_FOUND: { label: 'Not Found', variant: 'danger' },
};

const OVERALL_LABEL_VARIANT: Record<string, BadgeVariant> = {
  'Strong Match': 'success',
  'Good Match': 'brand',
  'Potential Match': 'warning',
  'Review Required': 'neutral',
};

const CANDIDATE_STATUS_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  NEW: { label: 'New', variant: 'neutral' },
  REVIEWED: { label: 'Reviewed', variant: 'warning' },
  SHORTLISTED: { label: 'Shortlisted', variant: 'success' },
};

function matchStatusBadge(status: string | null): { label: string; variant: BadgeVariant } {
  if (!status) return { label: 'Not scored', variant: 'neutral' };
  return MATCH_STATUS_BADGE[status] ?? { label: status, variant: 'neutral' };
}

function overallLabelVariant(label: string | null): BadgeVariant | undefined {
  if (!label) return undefined;
  return OVERALL_LABEL_VARIANT[label];
}

function candidateStatusBadge(status: string): { label: string; variant: BadgeVariant } {
  return CANDIDATE_STATUS_BADGE[status] ?? { label: status, variant: 'neutral' };
}

/** Tailwind fill color for a mini score bar, aligned with match-status bands. */
function scoreBarClass(score: number): string {
  if (score >= 80) return 'bg-success';
  if (score >= 60) return 'bg-brand';
  if (score >= 30) return 'bg-warning';
  return 'bg-danger';
}

/** Responsive column grid: stacks on narrow screens, side-by-side on wider ones. */
function compareColumns(count: number): string {
  return count <= 2
    ? 'grid gap-4 sm:grid-cols-2'
    : 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';
}

function categoryScoreOf(
  candidate: CompareCandidate,
  category: string,
): number | null {
  return candidate.categoryScores.find((entry) => entry.category === category)?.score ?? null;
}

function Tag({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'brand' | 'neutral';
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium',
        tone === 'brand' ? 'bg-brand-soft text-brand-dark' : 'bg-background text-muted',
      )}
    >
      {children}
    </span>
  );
}

function ScoreBar({ score }: { score: number }) {
  const width = Math.min(Math.max(score, 0), 100);
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-background"
      aria-hidden="true"
    >
      <div
        className={cn('h-full rounded-full', scoreBarClass(score))}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

function CandidateHeaderCard({ candidate }: { candidate: CompareCandidate }) {
  const status = candidateStatusBadge(candidate.status);
  const labelVariant = overallLabelVariant(candidate.matchLabel);
  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              href={candidate.detailHref}
              className="block truncate text-base font-bold leading-tight transition-colors hover:text-brand"
            >
              {candidate.fullName}
            </Link>
            <p className="mt-0.5 truncate text-xs text-muted">
              {candidate.currentTitle ?? 'Current title not listed'}
            </p>
          </div>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium text-muted">Overall score</p>
            <p className="mt-1 text-4xl font-bold leading-none tabular-nums">
              {candidate.overallScore == null ? '—' : candidate.overallScore}
            </p>
          </div>
          {labelVariant ? (
            <Badge variant={labelVariant}>{candidate.matchLabel}</Badge>
          ) : (
            <Badge variant="neutral">Not scored</Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-4 border-b p-4 px-5">
        <div>
          <h2 className="font-bold">{title}</h2>
          {description ? <p className="mt-1 text-xs text-muted">{description}</p> : null}
        </div>
      </div>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function CandidateCompare({ view }: { view: CompareView }) {
  const { candidates, sharedJob, requirements, backHref } = view;
  const columns = compareColumns(candidates.length);

  // Skills overlap: shared across every candidate, plus skills unique to each.
  const skillSets = candidates.map((candidate) => new Set(candidate.skills));
  const commonSkills =
    candidates.length > 0
      ? [...skillSets[0]].filter((skill) => skillSets.every((set) => set.has(skill)))
      : [];
  const uniqueSkills = candidates.map((candidate, index) =>
    candidate.skills.filter(
      (skill) => !skillSets.some((set, other) => other !== index && set.has(skill)),
    ),
  );

  // Highest non-null score per category, used to highlight the row leader.
  const categoryBest = new Map<string, number>();
  for (const candidate of candidates) {
    for (const { category, score } of candidate.categoryScores) {
      if (score == null) continue;
      const previous = categoryBest.get(category);
      if (previous == null || score > previous) categoryBest.set(category, score);
    }
  }

  const requirementGroups = WEIGHT_CATEGORIES.filter((category) =>
    requirements.some((row) => row.category === category),
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-brand"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to ranking
        </Link>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">Compare candidates</h1>
        <p className="mt-1 text-sm text-muted">
          {sharedJob
            ? `Side-by-side fit for ${sharedJob.title}${sharedJob.department ? ` · ${sharedJob.department}` : ''}`
            : 'Side-by-side candidate profile comparison'}
        </p>
      </div>

      <section aria-label="Candidate summaries" className={columns}>
        {candidates.map((candidate) => (
          <CandidateHeaderCard key={candidate.id} candidate={candidate} />
        ))}
      </section>

      <SectionCard
        title="Category scores"
        description="Weighted breakdown by category · highlighted cells lead the row"
      >
        <div className={columns}>
          {candidates.map((candidate) => (
            <div key={candidate.id} className="space-y-3">
              {WEIGHT_CATEGORIES.map((category) => {
                const score = categoryScoreOf(candidate, category);
                const isBest = score != null && score === categoryBest.get(category);
                return (
                  <div
                    key={category}
                    className={cn('rounded-md px-2.5 py-2', isBest && 'bg-brand-soft')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-muted">
                        {categoryLabel(category)}
                      </span>
                      <span className="text-sm font-bold tabular-nums">
                        {score == null ? '—' : score}
                      </span>
                    </div>
                    {score != null ? (
                      <div className="mt-1.5">
                        <ScoreBar score={score} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="Requirements comparison"
        description={
          sharedJob
            ? `Match status per requirement for ${sharedJob.title}`
            : 'Match status per requirement'
        }
      >
        {requirements.length === 0 ? (
          <p className="text-sm text-muted">
            No requirement-level matches to compare. These candidates need to be scored against
            the same job for a side-by-side requirement breakdown.
          </p>
        ) : (
          <div className="space-y-5">
            {requirementGroups.map((category) => (
              <div key={category}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                  {categoryLabel(category)}
                </h3>
                <ul className="space-y-2">
                  {requirements
                    .filter((row) => row.category === category)
                    .map((row) => (
                      <li key={row.requirementId} className="rounded-md border p-3">
                        <p className="text-sm font-medium leading-snug">
                          {row.requirementText}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                          {row.statuses.map((status, index) => {
                            const badge = matchStatusBadge(status.matchStatus);
                            const candidate = candidates[index];
                            return (
                              <span
                                key={candidate.id}
                                className="inline-flex items-center gap-1.5"
                              >
                                <span className="max-w-[8rem] truncate text-xs text-muted">
                                  {candidate.fullName}
                                </span>
                                <Badge variant={badge.variant}>{badge.label}</Badge>
                              </span>
                            );
                          })}
                        </div>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Missing requirements"
        description="Requirements marked Not Found, per candidate"
      >
        <div className={columns}>
          {candidates.map((candidate, index) => {
            const missing = requirements
              .filter((row) => row.statuses[index]?.matchStatus === 'NOT_FOUND')
              .map((row) => row.requirementText);
            return (
              <div key={candidate.id} className="space-y-2">
                <p className="text-sm font-semibold">{candidate.fullName}</p>
                {missing.length === 0 ? (
                  <p className="text-xs text-muted">No gaps identified.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {missing.map((text, itemIndex) => (
                      <li
                        key={itemIndex}
                        className="flex gap-2 text-xs leading-5 text-foreground"
                      >
                        <span
                          className="mt-[0.4rem] size-1.5 shrink-0 rounded-full bg-danger"
                          aria-hidden="true"
                        />
                        <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard
        title="Skills overlap"
        description="Skills shared by every candidate and those unique to each"
      >
        <div className="space-y-5">
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
              Shared by all candidates
            </h3>
            {commonSkills.length === 0 ? (
              <p className="text-xs text-muted">No skills shared across all candidates.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {commonSkills.map((skill) => (
                  <Tag key={skill} tone="brand">
                    {skill}
                  </Tag>
                ))}
              </div>
            )}
          </div>
          <div className={columns}>
            {candidates.map((candidate, index) => (
              <div key={candidate.id} className="space-y-2">
                <p className="text-sm font-semibold">
                  {candidate.fullName}
                  <span className="font-normal text-muted"> · unique</span>
                </p>
                {uniqueSkills[index].length === 0 ? (
                  <p className="text-xs text-muted">No unique skills.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {uniqueSkills[index].map((skill) => (
                      <Tag key={skill}>{skill}</Tag>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Experience summary"
        description="Years of experience, current role, and key employers"
      >
        <div className={columns}>
          {candidates.map((candidate) => (
            <div key={candidate.id} className="space-y-3">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums">
                  {candidate.yearsOfExperience == null ? '—' : candidate.yearsOfExperience}
                </span>
                <span className="text-xs text-muted">years experience</span>
              </div>
              <div>
                <p className="text-xs text-muted">Current role</p>
                <p className="text-sm font-semibold">
                  {candidate.currentTitle ?? '—'}
                </p>
                {candidate.currentEmployer ? (
                  <p className="text-xs text-muted">{candidate.currentEmployer}</p>
                ) : null}
              </div>
              {candidate.keyEmployers.length > 0 ? (
                <div>
                  <p className="text-xs text-muted">Key employers</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {candidate.keyEmployers.map((employer) => (
                      <Tag key={employer}>{employer}</Tag>
                    ))}
                  </div>
                </div>
              ) : null}
              {candidate.experienceSummary ? (
                <p className="text-xs leading-5 text-muted">{candidate.experienceSummary}</p>
              ) : null}
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
