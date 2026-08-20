/**
 * Shared display helpers for recruiting UI components.
 *
 * Pure functions only (no React) so they can be imported by both server and
 * client components without crossing the server/client boundary. Keep the
 * literal maps in sync with the Prisma enums and the string statuses persisted
 * by the server actions.
 */

export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'brand';

/** Ordered weight categories, matching the scoring engine + `updateWeights`. */
export const WEIGHT_CATEGORIES = [
  'skills',
  'experience',
  'seniority',
  'domain',
  'education',
  'preferred',
] as const;

export type WeightCategory = (typeof WEIGHT_CATEGORIES)[number];

/** Requirement categories accepted by `addRequirement`. */
export const REQUIREMENT_CATEGORIES = [
  'skills',
  'experience',
  'seniority',
  'domain',
  'education',
  'preferred',
] as const;

export type RequirementCategory = (typeof REQUIREMENT_CATEGORIES)[number];

/** Sensible default weights summing to 1.00 when a job has none stored. */
export const DEFAULT_WEIGHTS: Record<WeightCategory, number> = {
  skills: 0.35,
  experience: 0.3,
  seniority: 0.15,
  domain: 0.1,
  education: 0.05,
  preferred: 0.05,
};

const JOB_STATUS_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  DRAFT: { label: 'Draft', variant: 'neutral' },
  ACTIVE: { label: 'Active', variant: 'success' },
  CLOSED: { label: 'Closed', variant: 'neutral' },
};

export function jobStatusLabel(status: string): string {
  return JOB_STATUS_BADGE[status]?.label ?? status;
}

export function jobStatusBadgeVariant(status: string): BadgeVariant {
  return JOB_STATUS_BADGE[status]?.variant ?? 'neutral';
}

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACT: 'Contract',
  INTERNSHIP: 'Internship',
  TEMPORARY: 'Temporary',
};

export function employmentTypeLabel(type: string | null | undefined): string | null {
  if (!type) return null;
  return EMPLOYMENT_TYPE_LABELS[type] ?? type;
}

const WORK_LOCATION_LABELS: Record<string, string> = {
  REMOTE: 'Remote',
  HYBRID: 'Hybrid',
  ONSITE: 'Onsite',
};

export function workLocationLabel(loc: string | null | undefined): string | null {
  if (!loc) return null;
  return WORK_LOCATION_LABELS[loc] ?? loc;
}

const CATEGORY_LABELS: Record<string, string> = {
  skills: 'Skills',
  experience: 'Experience',
  seniority: 'Seniority',
  domain: 'Domain',
  education: 'Education',
  preferred: 'Preferred',
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

const PRIORITY_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  REQUIRED: { label: 'Required', variant: 'brand' },
  PREFERRED: { label: 'Preferred', variant: 'neutral' },
  NICE_TO_HAVE: { label: 'Nice to Have', variant: 'warning' },
};

export function priorityLabel(priority: string): string {
  return PRIORITY_BADGE[priority]?.label ?? priority;
}

export function priorityBadgeVariant(priority: string): BadgeVariant {
  return PRIORITY_BADGE[priority]?.variant ?? 'neutral';
}

const MATCH_LABEL_BADGE: Record<string, BadgeVariant> = {
  'Strong Match': 'success',
  'Good Match': 'brand',
  'Potential Match': 'warning',
  'Review Required': 'neutral',
};

/** Badge color for a stored candidate match label (see `matchLabel` in scoring). */
export function matchLabelBadgeVariant(label: string | null | undefined): BadgeVariant {
  if (!label) return 'neutral';
  return MATCH_LABEL_BADGE[label] ?? 'neutral';
}

const CANDIDATE_STATUS_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  NEW: { label: 'New', variant: 'neutral' },
  REVIEWED: { label: 'Reviewed', variant: 'brand' },
  SHORTLISTED: { label: 'Shortlisted', variant: 'success' },
};

export function candidateStatusLabel(status: string): string {
  return CANDIDATE_STATUS_BADGE[status]?.label ?? status;
}

export function candidateStatusBadgeVariant(status: string): BadgeVariant {
  return CANDIDATE_STATUS_BADGE[status]?.variant ?? 'neutral';
}

/** Round a 0–100 score to an integer percent string ("94%"); null → "—". */
export function scorePercent(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return '—';
  return `${Math.round(score)}%`;
}

/** Bar color for a 0–100 score, matching the match-label tiers. */
export function scoreBarColor(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return 'bg-line';
  if (score >= 90) return 'bg-success';
  if (score >= 80) return 'bg-brand';
  if (score >= 70) return 'bg-warning';
  return 'bg-danger';
}

/** Format a date as "Aug 18, 2026". Tolerates Date or ISO string. */
export function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Coerce a job's stored `categoryWeights` JSON into a typed weights object,
 * falling back to {@link DEFAULT_WEIGHTS} for missing/invalid entries. Values
 * outside [0, 1] are ignored so a corrupt row never breaks the editor.
 */
export function parseWeights(stored: unknown): Record<WeightCategory, number> {
  const result = { ...DEFAULT_WEIGHTS };
  if (!stored || typeof stored !== 'object') return result;
  const raw = stored as Record<string, unknown>;
  for (const key of WEIGHT_CATEGORIES) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1) {
      result[key] = value;
    }
  }
  return result;
}

/** Sum of all weight values (should be 1.00 when valid). */
export function sumWeights(weights: Record<WeightCategory, number>): number {
  return WEIGHT_CATEGORIES.reduce((acc, key) => acc + weights[key], 0);
}
