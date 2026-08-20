import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SCORING_WEIGHTS,
  generateCandidateSummary,
  scoreCandidate,
  type CandidateScoreResult,
  type RequirementPriority,
  type RequirementScore,
} from '@/server/domain/candidate-scoring';

/** The six known requirement categories, in canonical order. */
const CATEGORY_ORDER: readonly string[] = [
  'skills',
  'experience',
  'seniority',
  'domain',
  'education',
  'preferred',
];

/** Build a {@link RequirementScore} with sensible defaults, overridden as needed. */
function makeScore(overrides: Partial<RequirementScore>): RequirementScore {
  return {
    requirementId: 'req-1',
    requirementText: 'Sample requirement',
    category: 'skills',
    priority: 'REQUIRED',
    matchStatus: 'STRONG_MATCH',
    score: 100,
    confidence: 0.9,
    evidence: 'evidence',
    evidenceSource: 'Skills section',
    explanation: 'explanation',
    ...overrides,
  };
}

/** Build a requirement metadata object. */
function makeRequirement(
  id: string,
  category: string,
  priority: RequirementPriority = 'REQUIRED',
  requirementText = 'Sample requirement',
) {
  return { id, category, requirementText, priority };
}

describe('scoreCandidate — known match patterns', () => {
  it('maps an exact skill STRONG_MATCH to a high category score', () => {
    const requirements = [makeRequirement('req-1', 'skills', 'REQUIRED')];
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', matchStatus: 'STRONG_MATCH', score: 95 })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    const skills = result.categories[0];
    expect(skills.category).toBe('skills');
    expect(skills.score).toBe(95);
    expect(skills.requirements[0].matchStatus).toBe('STRONG_MATCH');
    expect(skills.requirements[0].score).toBe(95);
    // Only skills is weighted (0.35); other categories contribute 0.
    expect(result.overall).toBe(Math.round(95 * 0.35));
  });
});

describe('scoreCandidate — weight customization', () => {
  const requirements = [
    makeRequirement('req-1', 'skills', 'REQUIRED'),
    makeRequirement('req-2', 'experience', 'REQUIRED'),
  ];

  function evaluations(): Map<string, RequirementScore> {
    return new Map([
      ['req-1', makeScore({ requirementId: 'req-1', category: 'skills', score: 100 })],
      ['req-2', makeScore({ requirementId: 'req-2', category: 'experience', score: 100 })],
    ]);
  }

  it('uses the default weights when none are provided', () => {
    const result = scoreCandidate(requirements, evaluations());

    // skills 100 × 0.35 + experience 100 × 0.30 = 65
    expect(result.overall).toBe(65);
  });

  it('applies custom weights, changing the overall score', () => {
    const result = scoreCandidate(requirements, evaluations(), {
      skills: 0.5,
      experience: 0.5,
    });

    // skills 100 × 0.5 + experience 100 × 0.5 = 100
    expect(result.overall).toBe(100);
  });
});

describe('scoreCandidate — empty input', () => {
  it('returns overall 0 and "Review Required" for no requirements', () => {
    const result = scoreCandidate([], new Map());

    expect(result.overall).toBe(0);
    expect(result.label).toBe('Review Required');
    expect(result.categories).toEqual([]);
    expect(result.areasToClarify).toEqual([]);
  });
});

describe('scoreCandidate — all NOT_FOUND', () => {
  it('calculates a very low score and flags every requirement as a gap', () => {
    const requirements = [
      makeRequirement('req-1', 'skills', 'REQUIRED', 'TypeScript'),
      makeRequirement('req-2', 'experience', 'REQUIRED', '5+ years backend'),
    ];
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', matchStatus: 'NOT_FOUND', score: 0, confidence: 0.9, evidence: '' })],
      ['req-2', makeScore({ requirementId: 'req-2', category: 'experience', matchStatus: 'NOT_FOUND', score: 0, confidence: 0.9, evidence: '' })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    expect(result.overall).toBe(0);
    expect(result.label).toBe('Review Required');
    for (const category of result.categories) {
      expect(category.score).toBe(0);
      for (const requirement of category.requirements) {
        expect(requirement.matchStatus).toBe('NOT_FOUND');
      }
    }
    expect(result.areasToClarify).toHaveLength(2);
  });
});

describe('scoreCandidate — mixed priorities', () => {
  it('weights a REQUIRED requirement more than a PREFERRED one within a category', () => {
    const requirements = [
      makeRequirement('req-a', 'skills', 'REQUIRED'),
      makeRequirement('req-b', 'skills', 'PREFERRED'),
    ];

    // High score on the REQUIRED requirement, zero on the PREFERRED one.
    const requiredHigh = new Map([
      ['req-a', makeScore({ requirementId: 'req-a', score: 100 })],
      ['req-b', makeScore({ requirementId: 'req-b', priority: 'PREFERRED', score: 0 })],
    ]);
    const resultRequiredHigh = scoreCandidate(requirements, requiredHigh);
    // (100×1 + 0×0.5) / (100×1 + 100×0.5) × 100 = 100/150 × 100 ≈ 66.67
    expect(resultRequiredHigh.categories[0].score).toBeCloseTo((200 / 3), 5);
    expect(resultRequiredHigh.categories[0].maxPossible).toBe(150);

    // Same scores but the high one is PREFERRED and the zero one is REQUIRED.
    const preferredHigh = new Map([
      ['req-a', makeScore({ requirementId: 'req-a', score: 0 })],
      ['req-b', makeScore({ requirementId: 'req-b', priority: 'PREFERRED', score: 100 })],
    ]);
    const resultPreferredHigh = scoreCandidate(requirements, preferredHigh);
    // (0×1 + 100×0.5) / 150 × 100 = 50/150 × 100 ≈ 33.33
    expect(resultPreferredHigh.categories[0].score).toBeCloseTo((100 / 3), 5);

    // REQUIRED weighting pulls the category score higher when the high score is REQUIRED.
    expect(resultRequiredHigh.categories[0].score).toBeGreaterThan(
      resultPreferredHigh.categories[0].score,
    );
  });
});

describe('scoreCandidate — category score formula', () => {
  it('averages two REQUIRED scores evenly', () => {
    const requirements = [
      makeRequirement('req-1', 'skills', 'REQUIRED'),
      makeRequirement('req-2', 'skills', 'REQUIRED'),
    ];
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', score: 80 })],
      ['req-2', makeScore({ requirementId: 'req-2', score: 60 })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    // (80 + 60) / 200 × 100 = 70
    expect(result.categories[0].score).toBe(70);
    expect(result.categories[0].maxPossible).toBe(200);
  });

  it('applies priority weighting to the numerator and denominator', () => {
    const requirements = [
      makeRequirement('req-1', 'experience', 'REQUIRED'),
      makeRequirement('req-2', 'experience', 'PREFERRED'),
    ];
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', category: 'experience', score: 80 })],
      ['req-2', makeScore({ requirementId: 'req-2', category: 'experience', priority: 'PREFERRED', score: 60 })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    // (80×1 + 60×0.5) / (100×1 + 100×0.5) × 100 = 110/150 × 100 ≈ 73.33
    expect(result.categories[0].score).toBeCloseTo(73.33, 1);
    expect(result.categories[0].maxPossible).toBe(150);
  });
});

describe('scoreCandidate — edge cases', () => {
  it('omits categories that have no requirements', () => {
    const requirements = [makeRequirement('req-1', 'skills', 'REQUIRED')];
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', score: 80 })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    expect(result.categories.map((category) => category.category)).toEqual([
      'skills',
    ]);
    // experience/seniority/etc. default to 0 and keep overall = skills × 0.35.
    expect(result.overall).toBe(Math.round(80 * 0.35));
  });

  it('produces a max overall of 100 when every category is fully matched', () => {
    const requirements = CATEGORY_ORDER.map((category, index) =>
      makeRequirement(`req-${index}`, category, 'REQUIRED'),
    );
    const evaluations = new Map(
      requirements.map((requirement) => [
        requirement.id,
        makeScore({ requirementId: requirement.id, category: requirement.category, score: 100 }),
      ]),
    );

    const result = scoreCandidate(requirements, evaluations);

    expect(result.overall).toBe(100);
    expect(result.label).toBe('Strong Match');
    for (const category of result.categories) {
      expect(category.score).toBe(100);
      expect(category.maxPossible).toBe(100);
    }
  });

  it('keeps category scores within the 0-100 bounds for mixed scores', () => {
    const requirements = [
      makeRequirement('req-1', 'skills', 'REQUIRED'),
      makeRequirement('req-2', 'skills', 'REQUIRED'),
    ];
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', score: 0 })],
      ['req-2', makeScore({ requirementId: 'req-2', score: 100 })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    expect(result.categories[0].score).toBeGreaterThanOrEqual(0);
    expect(result.categories[0].score).toBeLessThanOrEqual(100);
    expect(result.overall).toBeGreaterThanOrEqual(0);
    expect(result.overall).toBeLessThanOrEqual(100);
  });

  it('treats a requirement without an evaluation as NOT_FOUND with a zero score', () => {
    const requirements = [
      makeRequirement('req-1', 'skills', 'REQUIRED', 'TypeScript'),
      makeRequirement('req-2', 'skills', 'REQUIRED', 'Kubernetes'),
    ];
    // Only req-1 is evaluated; req-2 is missing from the map.
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', score: 100 })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    const skills = result.categories[0];
    expect(skills.requirements).toHaveLength(2);
    const missing = skills.requirements.find(
      (requirement) => requirement.requirementId === 'req-2',
    );
    expect(missing?.matchStatus).toBe('NOT_FOUND');
    expect(missing?.score).toBe(0);
    // (100 + 0) / 200 × 100 = 50
    expect(skills.score).toBe(50);
  });
});

describe('scoreCandidate — label thresholds', () => {
  // One REQUIRED requirement per category, each scoring `score`. Because every
  // category score equals `score` and the weights sum to 1.0, overall == score.
  function scoreAt(score: number): CandidateScoreResult {
    const requirements = CATEGORY_ORDER.map((category, index) =>
      makeRequirement(`req-${index}`, category, 'REQUIRED'),
    );
    const evaluations = new Map(
      requirements.map((requirement) => [
        requirement.id,
        makeScore({ requirementId: requirement.id, category: requirement.category, score }),
      ]),
    );
    return scoreCandidate(requirements, evaluations);
  }

  it.each([
    [90, 'Strong Match'],
    [89, 'Good Match'],
    [80, 'Good Match'],
    [79, 'Potential Match'],
    [70, 'Potential Match'],
    [69, 'Review Required'],
  ] as const)('labels an overall of %i as "%s"', (score, expectedLabel) => {
    expect(scoreAt(score).label).toBe(expectedLabel);
  });
});

describe('scoreCandidate — areas to clarify', () => {
  it('surfaces NOT_FOUND and low-confidence PARTIAL_MATCH requirements only', () => {
    const requirements = [
      makeRequirement('req-1', 'skills', 'REQUIRED', 'TypeScript'),
      makeRequirement('req-2', 'skills', 'REQUIRED', 'Kubernetes'),
      makeRequirement('req-3', 'skills', 'REQUIRED', 'GraphQL'),
      makeRequirement('req-4', 'experience', 'REQUIRED', '5+ years backend'),
      makeRequirement('req-5', 'experience', 'REQUIRED', 'Team leadership'),
    ];
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', matchStatus: 'NOT_FOUND', score: 0, confidence: 0.9, evidence: '' })],
      ['req-2', makeScore({ requirementId: 'req-2', matchStatus: 'PARTIAL_MATCH', score: 40, confidence: 0.4 })],
      ['req-3', makeScore({ requirementId: 'req-3', matchStatus: 'PARTIAL_MATCH', score: 45, confidence: 0.8 })],
      ['req-4', makeScore({ requirementId: 'req-4', category: 'experience', matchStatus: 'MATCH', score: 70, confidence: 0.8 })],
      ['req-5', makeScore({ requirementId: 'req-5', category: 'experience', matchStatus: 'STRONG_MATCH', score: 95, confidence: 0.9 })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    expect(result.areasToClarify).toHaveLength(2);
    expect(result.areasToClarify.some((area) => area.includes('TypeScript'))).toBe(true);
    expect(result.areasToClarify.some((area) => area.includes('Kubernetes'))).toBe(true);
    // High-confidence partial, plain MATCH, and STRONG_MATCH are not gaps.
    expect(result.areasToClarify.some((area) => area.includes('GraphQL'))).toBe(false);
    expect(result.areasToClarify.some((area) => area.includes('backend'))).toBe(false);
    expect(result.areasToClarify.some((area) => area.includes('leadership'))).toBe(false);
  });
});

describe('scoreCandidate — summary', () => {
  it('generates a recruiter-facing summary without evaluative language', () => {
    const requirements = [makeRequirement('req-1', 'skills', 'REQUIRED')];
    const evaluations = new Map([
      ['req-1', makeScore({ requirementId: 'req-1', score: 90 })],
    ]);

    const result = scoreCandidate(requirements, evaluations);

    expect(result.summary).toContain('Review Required');
    expect(result.summary).toContain('overall');
    expect(result.summary).not.toContain('perfect candidate');
    expect(result.summary).not.toContain('best fit');
  });
});

describe('generateCandidateSummary', () => {
  it('describes the top qualification area and flagged gaps', () => {
    const result: CandidateScoreResult = {
      overall: 72,
      categories: [
        { category: 'skills', score: 90, maxPossible: 100, requirements: [] },
        { category: 'experience', score: 40, maxPossible: 100, requirements: [] },
      ],
      label: 'Potential Match',
      summary: '',
      areasToClarify: ['Experience: "5+ years backend" — not found in resume.'],
    };

    const summary = generateCandidateSummary(result);

    expect(summary).toContain('Potential Match');
    expect(summary).toContain('72/100');
    expect(summary).toContain('Skills');
    expect(summary).toContain('Areas to clarify');
  });

  it('notes no gaps when areasToClarify is empty', () => {
    const result: CandidateScoreResult = {
      overall: 95,
      categories: [
        { category: 'skills', score: 95, maxPossible: 100, requirements: [] },
      ],
      label: 'Strong Match',
      summary: '',
      areasToClarify: [],
    };

    expect(generateCandidateSummary(result)).toContain(
      'No significant qualification gaps flagged.',
    );
  });

  it('handles a result with no categories', () => {
    const result: CandidateScoreResult = {
      overall: 0,
      categories: [],
      label: 'Review Required',
      summary: '',
      areasToClarify: [],
    };

    const summary = generateCandidateSummary(result);

    expect(summary).toContain('Review Required');
    expect(summary).toContain('No requirement evaluations available');
  });
});

describe('DEFAULT_SCORING_WEIGHTS', () => {
  it('covers the six known categories', () => {
    expect(Object.keys(DEFAULT_SCORING_WEIGHTS).sort()).toEqual(
      ['skills', 'experience', 'seniority', 'domain', 'education', 'preferred'].sort(),
    );
  });

  it('sums to 1.0', () => {
    const total = Object.values(DEFAULT_SCORING_WEIGHTS).reduce(
      (sum, weight) => sum + weight,
      0,
    );
    expect(total).toBeCloseTo(1, 10);
  });
});
