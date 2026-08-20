/**
 * Display helpers specific to the candidate detail page.
 *
 * Pure functions only (no React) so they can be imported by both server and
 * client components without crossing the server/client boundary. The literal
 * maps stay in sync with the Prisma enums and the scoring engine's label bands
 * (see `candidate-scoring.ts`). Shared recruiting helpers such as
 * `categoryLabel`, `priorityLabel`, `priorityBadgeVariant`, and `formatDate`
 * remain in `format.ts` and are reused here via import.
 */

import type { BadgeVariant } from '@/components/recruiting/format';

/* -------------------------------------------------------------------------- */
/* Requirement match status (RequirementMatch.matchStatus)                    */
/* -------------------------------------------------------------------------- */

const MATCH_STATUS_LABELS: Record<string, string> = {
  STRONG_MATCH: 'Strong Match',
  MATCH: 'Match',
  PARTIAL_MATCH: 'Partial Match',
  NOT_FOUND: 'Not Found',
};

const MATCH_STATUS_VARIANTS: Record<string, BadgeVariant> = {
  STRONG_MATCH: 'success',
  MATCH: 'brand',
  PARTIAL_MATCH: 'warning',
  NOT_FOUND: 'danger',
};

export function matchStatusLabel(status: string): string {
  return MATCH_STATUS_LABELS[status] ?? status;
}

export function matchStatusVariant(status: string): BadgeVariant {
  return MATCH_STATUS_VARIANTS[status] ?? 'neutral';
}

/* -------------------------------------------------------------------------- */
/* Candidate review status (CandidateJobMatch.status)                         */
/* -------------------------------------------------------------------------- */

const CANDIDATE_STATUS_LABELS: Record<string, string> = {
  NEW: 'New',
  REVIEWED: 'Reviewed',
  SHORTLISTED: 'Shortlisted',
};

const CANDIDATE_STATUS_VARIANTS: Record<string, BadgeVariant> = {
  NEW: 'neutral',
  REVIEWED: 'brand',
  SHORTLISTED: 'success',
};

export function candidateStatusLabel(status: string): string {
  return CANDIDATE_STATUS_LABELS[status] ?? status;
}

export function candidateStatusVariant(status: string): BadgeVariant {
  return CANDIDATE_STATUS_VARIANTS[status] ?? 'neutral';
}

/* -------------------------------------------------------------------------- */
/* Overall match label (CandidateJobMatch.matchLabel)                         */
/* -------------------------------------------------------------------------- */

const MATCH_LABEL_VARIANTS: Record<string, BadgeVariant> = {
  'Strong Match': 'success',
  'Good Match': 'brand',
  'Potential Match': 'warning',
  'Review Required': 'neutral',
};

export function matchLabelVariant(label: string | null | undefined): BadgeVariant {
  if (!label) return 'neutral';
  return MATCH_LABEL_VARIANTS[label] ?? 'neutral';
}

/* -------------------------------------------------------------------------- */
/* Scores & confidence                                                        */
/* -------------------------------------------------------------------------- */

/** Format a 0–100 score as "94%", or "—" when absent. */
export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined) return '—';
  return `${Math.round(score)}%`;
}

/** Tailwind text-color class for a 0–100 score, matching the scoring bands. */
export function scoreTextClass(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'text-muted';
  if (score >= 90) return 'text-success';
  if (score >= 80) return 'text-brand-dark';
  if (score >= 70) return 'text-warning';
  return 'text-muted';
}

/** Map a 0–1 confidence value to a High/Medium/Low label. */
export function confidenceLabel(confidence: number): 'High' | 'Medium' | 'Low' {
  if (confidence >= 0.7) return 'High';
  if (confidence >= 0.4) return 'Medium';
  return 'Low';
}

export function confidenceVariant(confidence: number): BadgeVariant {
  if (confidence >= 0.7) return 'success';
  if (confidence >= 0.4) return 'brand';
  return 'warning';
}

/** Percentage form of a 0–1 confidence value, e.g. 0.92 -> "92%". */
export function confidencePercent(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

/* -------------------------------------------------------------------------- */
/* Dates & durations                                                          */
/* -------------------------------------------------------------------------- */

/** Format an ISO date string as "Aug 2021", or null when absent/invalid. */
export function formatMonthYear(date: string | null | undefined): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

/** Format a start/end range as "Aug 2021 – Present" (open-ended when no end). */
export function formatDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  const startLabel = formatMonthYear(start) ?? '—';
  const endLabel = end ? (formatMonthYear(end) ?? 'Present') : 'Present';
  return `${startLabel} – ${endLabel}`;
}

/** Format a month count as "3 yrs 2 mos", "8 mos", or "5 yrs". */
export function formatDuration(months: number | null | undefined): string | null {
  if (months === null || months === undefined || months <= 0) return null;
  const years = Math.floor(months / 12);
  const remaining = Math.round(months - years * 12);
  if (years === 0) return `${remaining} mo${remaining === 1 ? '' : 's'}`;
  if (remaining === 0) return `${years} yr${years === 1 ? '' : 's'}`;
  return `${years} yr${years === 1 ? '' : 's'} ${remaining} mo${remaining === 1 ? '' : 's'}`;
}

/** Format a decimal years-of-experience value as "9 years". */
export function formatYearsExperience(years: number | null | undefined): string | null {
  if (years === null || years === undefined) return null;
  const rounded = Math.round(years);
  return `${rounded} year${rounded === 1 ? '' : 's'}`;
}

/* -------------------------------------------------------------------------- */
/* Skill source context (CandidateSkill.sourceContext)                        */
/* -------------------------------------------------------------------------- */

export type SkillSourceContext = 'experience' | 'skills_list' | 'project';

const SOURCE_CONTEXT_LABELS: Record<string, string> = {
  experience: 'From experience',
  project: 'From projects',
  skills_list: 'Skills list',
};

export function sourceContextLabel(context: string): string {
  return SOURCE_CONTEXT_LABELS[context] ?? context;
}

/** Whether a skill's source context counts as "demonstrated" (stronger). */
export function isDemonstratedSkill(context: string): boolean {
  return context === 'experience' || context === 'project';
}

/* -------------------------------------------------------------------------- */
/* Parse status (Candidate.parseStatus)                                       */
/* -------------------------------------------------------------------------- */

const PARSE_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  EXTRACTING: 'Extracting',
  PROCESSING: 'Processing',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
};

export function parseStatusLabel(status: string): string {
  return PARSE_STATUS_LABELS[status] ?? status;
}
