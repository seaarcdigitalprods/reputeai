import { describe, expect, it } from 'vitest';

import { TestAIProvider } from '@/server/providers/ai/test-provider';
import type { AICompletionParams } from '@/server/providers/ai/types';
import {
  evaluateAllRequirements,
  evaluateRequirement,
  requirementEvaluationSchema,
  type CandidateProfile,
  type RequirementEvaluation,
} from '@/server/services/requirement-evaluator';

/** Matches the "REQUIREMENT TO EVALUATE" header present in every user prompt. */
const MATCH_ANY = /REQUIREMENT TO EVALUATE/i;

const sampleProfile: CandidateProfile = {
  fullName: 'Jane Developer',
  currentTitle: 'Senior Software Engineer',
  currentEmployer: 'Acme Corp',
  yearsOfExperience: 8,
  skills: ['TypeScript', 'Node.js', 'PostgreSQL', 'Docker'],
  experience: [
    {
      company: 'Acme Corp',
      title: 'Senior Software Engineer',
      startDate: '2020',
      endDate: 'Present',
      technologies: ['TypeScript', 'Node.js', 'Docker'],
      responsibilities: ['Designed REST APIs', 'Led platform team'],
      achievements: ['Reduced latency by 40%'],
    },
  ],
  education: [
    { institution: 'State University', degree: 'B.S.', field: 'Computer Science' },
  ],
  certifications: [
    { name: 'AWS Certified Solutions Architect', issuer: 'Amazon', date: '2021' },
  ],
  leadershipRoles: ['Tech lead for platform team'],
  projects: [
    {
      name: 'Internal Tooling',
      technologies: ['TypeScript'],
      description: 'Built developer tooling platform',
    },
  ],
};

function evaluation(overrides: Partial<RequirementEvaluation>): RequirementEvaluation {
  return {
    match_status: 'MATCH',
    score: 70,
    confidence: 0.8,
    evidence: 'evidence',
    evidence_source: 'Skills section',
    explanation: 'explanation',
    ...overrides,
  };
}

describe('evaluateRequirement', () => {
  it.each([
    ['STRONG_MATCH', 95, 0.95],
    ['MATCH', 70, 0.8],
    ['PARTIAL_MATCH', 45, 0.5],
    ['NOT_FOUND', 10, 0.9],
  ] as const)(
    'returns a %s verdict from the provider response',
    async (matchStatus, score, confidence) => {
      const provider = new TestAIProvider([
        {
          pattern: MATCH_ANY,
          response: {
            structured: evaluation({
              match_status: matchStatus,
              score,
              confidence,
              evidence:
                matchStatus === 'NOT_FOUND' ? 'Not found in resume.' : 'supporting evidence',
              evidence_source:
                matchStatus === 'NOT_FOUND' ? 'Not found in resume.' : 'Skills section',
            }),
          },
        },
      ]);

      const result = await evaluateRequirement(provider, {
        requirementText: 'Experience with Kubernetes',
        requirementCategory: 'skills',
        requirementPriority: 'PREFERRED',
        candidateProfile: sampleProfile,
      });

      expect(result.match_status).toBe(matchStatus);
      expect(result.score).toBe(score);
      expect(result.confidence).toBe(confidence);
    },
  );

  it('re-validates the provider output through the schema', async () => {
    const provider = new TestAIProvider([
      {
        pattern: MATCH_ANY,
        response: {
          structured: evaluation({
            match_status: 'STRONG_MATCH',
            score: 92,
            confidence: 0.9,
            evidence: 'Designed REST APIs',
            evidence_source: 'Senior Software Engineer — Acme Corp — 2020 - Present',
            explanation: 'Direct responsibility match.',
          }),
        },
      },
    ]);

    const result = await evaluateRequirement(provider, {
      requirementText: 'Experience designing REST APIs',
      requirementCategory: 'experience',
      requirementPriority: 'REQUIRED',
      candidateProfile: sampleProfile,
    });

    // parse() would have thrown on schema-invalid output, so reaching here is
    // the validation proof; assert the structured fields round-tripped.
    expect(result).toEqual(
      expect.objectContaining({
        match_status: 'STRONG_MATCH',
        score: 92,
        confidence: 0.9,
        evidence: 'Designed REST APIs',
      }),
    );
  });

  it('throws when the provider returns schema-invalid output', async () => {
    const provider = new TestAIProvider([
      {
        pattern: MATCH_ANY,
        response: { structured: { match_status: 'NOPE', score: 50, confidence: 0.5 } },
      },
    ]);

    await expect(
      evaluateRequirement(provider, {
        requirementText: 'Kubernetes',
        requirementCategory: 'skills',
        requirementPriority: 'REQUIRED',
        candidateProfile: sampleProfile,
      }),
    ).rejects.toThrow();
  });

  it('parses a JSON content string when no structured value is configured', async () => {
    const payload = evaluation({ match_status: 'MATCH', score: 68, confidence: 0.7 });
    const provider = new TestAIProvider([
      { pattern: MATCH_ANY, response: JSON.stringify(payload) },
    ]);

    const result = await evaluateRequirement(provider, {
      requirementText: 'Node.js',
      requirementCategory: 'skills',
      requirementPriority: 'REQUIRED',
      candidateProfile: sampleProfile,
    });

    expect(result.match_status).toBe('MATCH');
    expect(result.score).toBe(68);
  });
});

describe('evaluateRequirement — prompts', () => {
  it('sends a system prompt containing the anti-hallucination and bias constraints', async () => {
    const provider = new TestAIProvider([
      { pattern: MATCH_ANY, response: { structured: evaluation({ match_status: 'NOT_FOUND', score: 0, confidence: 1 }) } },
    ]);

    await evaluateRequirement(provider, {
      requirementText: 'Kubernetes',
      requirementCategory: 'skills',
      requirementPriority: 'REQUIRED',
      candidateProfile: sampleProfile,
    });

    const call = provider.calls[0];
    expect(call.messages).toHaveLength(2);
    const systemContent = call.messages[0].content;
    expect(call.messages[0].role).toBe('system');
    // Anti-hallucination + the exact NOT_FOUND evidence string.
    expect(systemContent).toContain('fabricate');
    expect(systemContent).toContain('Not found in resume.');
    // Anti-keyword-stuffing.
    expect(systemContent).toContain('skills list');
    // Bounded semantic matching + hard requirements.
    expect(systemContent).toContain('semantic');
    expect(systemContent).toContain('years');
    expect(systemContent).toContain('degree');
    expect(systemContent).toContain('certification');
    expect(systemContent).toContain('location');
    // Protected characteristics excluded.
    expect(systemContent).toContain('protected');
    // Verbatim evidence requirement for STRONG_MATCH.
    expect(systemContent).toContain('verbatim');
    // Confidence: do not guess.
    expect(systemContent).toContain('do not guess');
  });

  it('includes the requirement and candidate profile in the user message but omits the candidate name', async () => {
    const provider = new TestAIProvider([
      { pattern: MATCH_ANY, response: { structured: evaluation({ match_status: 'NOT_FOUND', score: 0, confidence: 1 }) } },
    ]);

    await evaluateRequirement(provider, {
      requirementText: 'Kubernetes',
      requirementCategory: 'skills',
      requirementPriority: 'REQUIRED',
      candidateProfile: sampleProfile,
    });

    const userMessage = provider.calls[0].messages[1];
    expect(userMessage.role).toBe('user');
    const content = userMessage.content;
    expect(content).toContain('Text: Kubernetes');
    expect(content).toContain('Category: skills');
    expect(content).toContain('Priority: REQUIRED');
    expect(content).toContain('TypeScript');
    expect(content).toContain('Acme Corp');
    // Name is a protected characteristic and is deliberately withheld.
    expect(content).not.toContain('Jane Developer');
  });

  it('requests deterministic output (temperature 0) and passes the schema', async () => {
    const provider = new TestAIProvider([
      { pattern: MATCH_ANY, response: { structured: evaluation({ match_status: 'NOT_FOUND', score: 0, confidence: 1 }) } },
    ]);

    await evaluateRequirement(provider, {
      requirementText: 'Kubernetes',
      requirementCategory: 'skills',
      requirementPriority: 'REQUIRED',
      candidateProfile: sampleProfile,
    });

    expect(provider.calls[0].temperature).toBe(0);
    // `completeWithSchema` carries the schema alongside the base params; the
    // typed `calls` log only exposes AICompletionParams, so cast to read it.
    expect(
      (provider.calls[0] as AICompletionParams & { schema?: unknown }).schema,
    ).toBeDefined();
  });
});

describe('evaluateRequirement — evidence extraction', () => {
  it('returns verbatim evidence and its source for a STRONG_MATCH', async () => {
    const provider = new TestAIProvider([
      {
        pattern: MATCH_ANY,
        response: {
          structured: evaluation({
            match_status: 'STRONG_MATCH',
            score: 95,
            confidence: 0.95,
            evidence: 'Designed REST APIs',
            evidence_source: 'Senior Software Engineer — Acme Corp — 2020 - Present',
            explanation: 'Candidate designed REST APIs at Acme Corp.',
          }),
        },
      },
    ]);

    const result = await evaluateRequirement(provider, {
      requirementText: 'Experience designing REST APIs',
      requirementCategory: 'experience',
      requirementPriority: 'REQUIRED',
      candidateProfile: sampleProfile,
    });

    expect(result.match_status).toBe('STRONG_MATCH');
    expect(result.evidence).toBe('Designed REST APIs');
    expect(result.evidence_source).toContain('Acme Corp');
  });

  it('returns the "Not found in resume." evidence convention for a NOT_FOUND', async () => {
    const provider = new TestAIProvider([
      {
        pattern: MATCH_ANY,
        response: {
          structured: evaluation({
            match_status: 'NOT_FOUND',
            score: 0,
            confidence: 0.9,
            evidence: 'Not found in resume.',
            evidence_source: 'Not found in resume.',
            explanation: 'No Kubernetes experience found.',
          }),
        },
      },
    ]);

    const result = await evaluateRequirement(provider, {
      requirementText: 'Kubernetes',
      requirementCategory: 'skills',
      requirementPriority: 'PREFERRED',
      candidateProfile: sampleProfile,
    });

    expect(result.match_status).toBe('NOT_FOUND');
    expect(result.evidence).toBe('Not found in resume.');
    expect(result.evidence_source).toBe('Not found in resume.');
  });
});

describe('evaluateAllRequirements', () => {
  it('returns a map keyed by requirement id with one evaluation per requirement', async () => {
    const provider = new TestAIProvider([
      {
        pattern: /Text: TypeScript/i,
        response: {
          structured: evaluation({ match_status: 'STRONG_MATCH', score: 90, confidence: 0.9 }),
        },
      },
      {
        pattern: /Text: Kubernetes/i,
        response: {
          structured: evaluation({ match_status: 'NOT_FOUND', score: 0, confidence: 0.8 }),
        },
      },
    ]);

    const requirements = [
      { id: 'req-1', requirementText: 'TypeScript', category: 'skills', priority: 'REQUIRED' as const },
      { id: 'req-2', requirementText: 'Kubernetes', category: 'skills', priority: 'PREFERRED' as const },
    ];

    const map = await evaluateAllRequirements(provider, requirements, sampleProfile);

    expect(map.size).toBe(2);
    expect(map.get('req-1')?.match_status).toBe('STRONG_MATCH');
    expect(map.get('req-2')?.match_status).toBe('NOT_FOUND');
    // One provider call per requirement.
    expect(provider.calls).toHaveLength(2);
  });

  it('returns an empty map for no requirements without calling the provider', async () => {
    const provider = new TestAIProvider([]);

    const map = await evaluateAllRequirements(provider, [], sampleProfile);

    expect(map.size).toBe(0);
    expect(provider.calls).toHaveLength(0);
  });
});

describe('requirementEvaluationSchema', () => {
  it('validates a complete evaluation', () => {
    expect(() =>
      requirementEvaluationSchema.parse(
        evaluation({ match_status: 'STRONG_MATCH', score: 95, confidence: 0.9 }),
      ),
    ).not.toThrow();
  });

  it('accepts a verdict with only the required fields', () => {
    expect(() =>
      requirementEvaluationSchema.parse({
        match_status: 'NOT_FOUND',
        score: 0,
        confidence: 0,
      }),
    ).not.toThrow();
  });

  it('rejects an invalid match_status', () => {
    expect(() =>
      requirementEvaluationSchema.parse({ match_status: 'NOPE', score: 50, confidence: 0.5 }),
    ).toThrow();
  });

  it('rejects a score out of range', () => {
    expect(() =>
      requirementEvaluationSchema.parse({ match_status: 'MATCH', score: 150, confidence: 0.5 }),
    ).toThrow();
  });

  it('rejects a confidence out of range', () => {
    expect(() =>
      requirementEvaluationSchema.parse({ match_status: 'MATCH', score: 50, confidence: 1.5 }),
    ).toThrow();
  });
});
