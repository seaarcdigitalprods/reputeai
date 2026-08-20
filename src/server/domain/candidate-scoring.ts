/**
 * Pure candidate-scoring engine.
 *
 * No AI calls live here. This module takes AI-evaluated requirement matches
 * (produced by the requirement evaluator) together with a job's requirement
 * list, then calculates weighted category and overall scores plus a
 * recruiter-facing label and summary. All logic is deterministic and
 * unit-testable.
 */

export type ScoringWeights = {
  skills: number;
  experience: number;
  seniority: number;
  domain: number;
  education: number;
  preferred: number;
};

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  skills: 0.35,
  experience: 0.3,
  seniority: 0.15,
  domain: 0.1,
  education: 0.05,
  preferred: 0.05,
};

/** Priority of a requirement within a job, mirroring the `RequirementPriority` enum. */
export type RequirementPriority = 'REQUIRED' | 'PREFERRED' | 'NICE_TO_HAVE';

/** Match verdict values, mirroring the `MatchStatus` database enum. */
export type MatchStatus =
  | 'STRONG_MATCH'
  | 'MATCH'
  | 'PARTIAL_MATCH'
  | 'NOT_FOUND';

export type RequirementScore = {
  requirementId: string;
  requirementText: string;
  category: string;
  priority: RequirementPriority;
  matchStatus: MatchStatus;
  /** 0-100 for this individual requirement. */
  score: number;
  /** 0-1 certainty reported by the evaluator. */
  confidence: number;
  evidence: string;
  evidenceSource: string;
  explanation: string;
};

export type CategoryScore = {
  category: string;
  /** Normalized 0-100 weighted score for the category. */
  score: number;
  /** Weighted maximum achievable for the category: Σ(100 × priority_weight). */
  maxPossible: number;
  requirements: RequirementScore[];
};

export type CandidateScoreResult = {
  /** 0-100, rounded to the nearest integer. */
  overall: number;
  categories: CategoryScore[];
  label: 'Strong Match' | 'Good Match' | 'Potential Match' | 'Review Required';
  summary: string;
  areasToClarify: string[];
};

/**
 * Within-category priority weights. A REQUIRED requirement contributes fully,
 * PREFERRED half, and NICE_TO_HAVE a quarter — to both the weighted score sum
 * and the weighted maximum used to normalize the category score.
 */
const PRIORITY_WEIGHTS: Record<RequirementPriority, number> = {
  REQUIRED: 1.0,
  PREFERRED: 0.5,
  NICE_TO_HAVE: 0.25,
};

/** Canonical display/weighting order for the six known requirement categories. */
const CATEGORY_ORDER: readonly string[] = [
  'skills',
  'experience',
  'seniority',
  'domain',
  'education',
  'preferred',
];

/**
 * A PARTIAL_MATCH below this confidence is treated as an uncertain gap and
 * surfaced in `areasToClarify` alongside NOT_FOUND requirements.
 */
const LOW_CONFIDENCE_THRESHOLD = 0.6;

/**
 * Score a candidate from AI-evaluated requirement matches.
 *
 * `requirements` is the authoritative list of job requirements (id, category,
 * priority, text). `requirementEvaluations` maps requirementId → the AI's match
 * verdict for that requirement. Any requirement without an evaluation is
 * treated as NOT_FOUND with a zero score.
 *
 * Category score (0-100, normalized):
 *   Σ(eval.score × priority_weight) / Σ(100 × priority_weight) × 100
 *
 * Overall (0-100, rounded):
 *   Σ(category_score × category_weight) over the six known categories
 */
export function scoreCandidate(
  requirements: Array<{
    id: string;
    category: string;
    requirementText: string;
    priority: RequirementPriority;
  }>,
  requirementEvaluations: Map<string, RequirementScore>,
  weights?: Partial<ScoringWeights>,
): CandidateScoreResult {
  const effectiveWeights: ScoringWeights = {
    ...DEFAULT_SCORING_WEIGHTS,
    ...weights,
  };

  // Group requirements by category. `requirements` is the source of truth for
  // grouping metadata; the evaluation supplies the match verdict.
  const byCategory = new Map<string, RequirementScore[]>();
  for (const requirement of requirements) {
    const evaluation = requirementEvaluations.get(requirement.id);
    const requirementScore: RequirementScore = evaluation
      ? {
          ...evaluation,
          category: requirement.category,
          requirementText: requirement.requirementText,
          priority: requirement.priority,
        }
      : notFoundScore(requirement);

    const existing = byCategory.get(requirement.category);
    if (existing) {
      existing.push(requirementScore);
    } else {
      byCategory.set(requirement.category, [requirementScore]);
    }
  }

  // Emit categories in canonical order first, then any unknown categories.
  const orderedCategories = [
    ...CATEGORY_ORDER.filter((category) => byCategory.has(category)),
    ...[...byCategory.keys()].filter(
      (category) => !CATEGORY_ORDER.includes(category),
    ),
  ];

  const categories: CategoryScore[] = [];
  const categoryScoreByName = new Map<string, number>();
  for (const category of orderedCategories) {
    const scores = byCategory.get(category);
    if (!scores) continue;
    const { score, maxPossible } = computeCategoryScore(scores);
    categories.push({ category, score, maxPossible, requirements: scores });
    categoryScoreByName.set(category, score);
  }

  const overall = clamp(
    Math.round(
      (categoryScoreByName.get('skills') ?? 0) * effectiveWeights.skills +
        (categoryScoreByName.get('experience') ?? 0) *
          effectiveWeights.experience +
        (categoryScoreByName.get('seniority') ?? 0) *
          effectiveWeights.seniority +
        (categoryScoreByName.get('domain') ?? 0) * effectiveWeights.domain +
        (categoryScoreByName.get('education') ?? 0) *
          effectiveWeights.education +
        (categoryScoreByName.get('preferred') ?? 0) *
          effectiveWeights.preferred,
    ),
    0,
    100,
  );

  const label = matchLabel(overall);
  const areasToClarify = collectAreasToClarify(categories);
  const summary = generateCandidateSummary({
    overall,
    categories,
    label,
    summary: '',
    areasToClarify,
  });

  return { overall, categories, label, summary, areasToClarify };
}

function notFoundScore(requirement: {
  id: string;
  category: string;
  requirementText: string;
  priority: RequirementPriority;
}): RequirementScore {
  return {
    requirementId: requirement.id,
    requirementText: requirement.requirementText,
    category: requirement.category,
    priority: requirement.priority,
    matchStatus: 'NOT_FOUND',
    score: 0,
    confidence: 0,
    evidence: '',
    evidenceSource: '',
    explanation: '',
  };
}

function computeCategoryScore(scores: RequirementScore[]): {
  score: number;
  maxPossible: number;
} {
  let weightedSum = 0;
  let weightedMax = 0;
  for (const requirementScore of scores) {
    const weight = PRIORITY_WEIGHTS[requirementScore.priority] ?? 0.25;
    weightedSum += requirementScore.score * weight;
    weightedMax += 100 * weight;
  }
  if (weightedMax === 0) {
    return { score: 0, maxPossible: 0 };
  }
  return { score: (weightedSum / weightedMax) * 100, maxPossible: weightedMax };
}

function matchLabel(overall: number): CandidateScoreResult['label'] {
  if (overall >= 90) return 'Strong Match';
  if (overall >= 80) return 'Good Match';
  if (overall >= 70) return 'Potential Match';
  return 'Review Required';
}

function collectAreasToClarify(categories: CategoryScore[]): string[] {
  const areas: string[] = [];
  for (const category of categories) {
    for (const requirement of category.requirements) {
      if (requirement.matchStatus === 'NOT_FOUND') {
        areas.push(
          `${categoryLabel(category.category)}: "${requirement.requirementText}" — not found in resume.`,
        );
      } else if (
        requirement.matchStatus === 'PARTIAL_MATCH' &&
        requirement.confidence < LOW_CONFIDENCE_THRESHOLD
      ) {
        areas.push(
          `${categoryLabel(category.category)}: "${requirement.requirementText}" — partial match with low confidence.`,
        );
      }
    }
  }
  return areas;
}

function categoryLabel(category: string): string {
  return category.charAt(0).toUpperCase() + category.slice(1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatScore(score: number): number {
  return Math.round(score);
}

/**
 * Generate a recruiter-friendly narrative summary from a scoring result.
 *
 * Focuses on qualification alignment (category scores, label, gaps) rather than
 * personality, and avoids evaluative language such as "perfect candidate" or
 * "best fit". Safe to call on a stored {@link CandidateScoreResult}.
 */
export function generateCandidateSummary(result: CandidateScoreResult): string {
  const { overall, label, categories, areasToClarify } = result;

  if (categories.length === 0) {
    return `${label} (overall ${overall}/100). No requirement evaluations available to summarize.`;
  }

  const ranked = [...categories].sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const topLine = `Top qualification area: ${categoryLabel(
    top.category,
  )} at ${formatScore(top.score)}/100.`;
  const gapsLine =
    areasToClarify.length > 0
      ? `Areas to clarify: ${areasToClarify.join(' ')}`
      : 'No significant qualification gaps flagged.';

  return `${label} (overall ${overall}/100). ${topLine} ${gapsLine}`;
}
