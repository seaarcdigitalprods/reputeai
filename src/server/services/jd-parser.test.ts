import { beforeAll, describe, expect, it } from 'vitest';

import { TestAIProvider } from '@/server/providers/ai/test-provider';
import {
  DEFAULT_SCORING_WEIGHTS,
  jdRequirementsSchema,
  mapRequirements,
  parseJobDescription,
  type MappedRequirement,
  type RequirementCategory,
} from '@/server/services/jd-parser';

const SAMPLE_JD = `Senior Backend Engineer

About the role:
We are seeking a Senior Backend Engineer to join our platform team.

Required qualifications:
- 5+ years of experience building production backend systems
- Strong proficiency in TypeScript and Node.js
- Experience with PostgreSQL and Redis
- Experience designing REST APIs

Preferred qualifications:
- Experience with Kubernetes and Docker
- Familiarity with GraphQL

Education:
- Bachelor's degree in Computer Science or equivalent
- AWS certification is a plus

Domain & leadership:
- Experience in the fintech domain is required.
- This is a senior-level role; prior team leadership experience is required.
`;

/** The structured object the (mocked) AI returns for the sample job description. */
const PARSED_RESPONSE = {
  required_skills: ['TypeScript', 'Node.js', 'PostgreSQL', 'Redis', 'REST APIs'],
  preferred_skills: ['Kubernetes', 'Docker', 'GraphQL'],
  required_experience_years: 5,
  required_experience_areas: [
    'Building production backend systems',
    'Designing REST APIs',
  ],
  preferred_experience: [],
  seniority_level: 'Senior',
  education_requirements: ["Bachelor's degree in Computer Science or equivalent"],
  certification_requirements: ['AWS certification'],
  domain_knowledge: ['Fintech'],
  leadership_requirements: ['Team leadership'],
  preferred_qualifications: [],
};

function sampleProvider(): TestAIProvider {
  return new TestAIProvider([
    { pattern: /Senior Backend Engineer/i, response: { structured: PARSED_RESPONSE } },
  ]);
}

describe('parseJobDescription', () => {
  it('returns the structured requirements extracted by the AI provider', async () => {
    const result = await parseJobDescription(sampleProvider(), SAMPLE_JD);

    expect(result.required_skills).toEqual([
      'TypeScript',
      'Node.js',
      'PostgreSQL',
      'Redis',
      'REST APIs',
    ]);
    expect(result.preferred_skills).toEqual(['Kubernetes', 'Docker', 'GraphQL']);
    expect(result.required_experience_years).toBe(5);
    expect(result.required_experience_areas).toEqual([
      'Building production backend systems',
      'Designing REST APIs',
    ]);
    expect(result.preferred_experience).toEqual([]);
    expect(result.seniority_level).toBe('Senior');
    expect(result.education_requirements).toEqual([
      "Bachelor's degree in Computer Science or equivalent",
    ]);
    expect(result.certification_requirements).toEqual(['AWS certification']);
    expect(result.domain_knowledge).toEqual(['Fintech']);
    expect(result.leadership_requirements).toEqual(['Team leadership']);
    expect(result.preferred_qualifications).toEqual([]);
  });

  it('sends a system prompt and the raw description as the user message', async () => {
    const provider = sampleProvider();
    await parseJobDescription(provider, SAMPLE_JD);

    const lastCall = provider.calls[provider.calls.length - 1];
    expect(lastCall.messages).toHaveLength(2);
    expect(lastCall.messages[0].role).toBe('system');
    expect(lastCall.messages[1]).toEqual({ role: 'user', content: SAMPLE_JD });
  });

  it('applies schema defaults for omitted array fields', async () => {
    const provider = new TestAIProvider([
      {
        pattern: /Junior Developer/i,
        response: {
          structured: {
            required_skills: ['JavaScript'],
            seniority_level: 'Junior',
            // every other field omitted on purpose
          },
        },
      },
    ]);

    const result = await parseJobDescription(provider, 'Junior Developer role');

    expect(result.required_skills).toEqual(['JavaScript']);
    expect(result.preferred_skills).toEqual([]);
    expect(result.required_experience_areas).toEqual([]);
    expect(result.preferred_experience).toEqual([]);
    expect(result.education_requirements).toEqual([]);
    expect(result.certification_requirements).toEqual([]);
    expect(result.domain_knowledge).toEqual([]);
    expect(result.leadership_requirements).toEqual([]);
    expect(result.preferred_qualifications).toEqual([]);
    expect(result.seniority_level).toBe('Junior');
    expect(result.required_experience_years).toBeUndefined();
  });
});

describe('mapRequirements', () => {
  let mapped: MappedRequirement[];

  beforeAll(() => {
    mapped = mapRequirements(jdRequirementsSchema.parse(PARSED_RESPONSE));
  });

  it('produces one record per individual requirement', () => {
    // 5 required skills + 3 preferred skills + 2 experience areas + 1 seniority
    // + 1 leadership + 1 education + 1 certification + 1 domain = 15
    expect(mapped).toHaveLength(15);
  });

  it('marks every record as AI-extracted and non-custom', () => {
    for (const requirement of mapped) {
      expect(requirement.extractedByAI).toBe(true);
      expect(requirement.isCustom).toBe(false);
    }
  });

  it('distributes records across the expected categories', () => {
    const countByCategory = (category: RequirementCategory) =>
      mapped.filter((requirement) => requirement.category === category).length;

    expect(countByCategory('skills')).toBe(8); // 5 required + 3 preferred
    expect(countByCategory('experience')).toBe(2);
    expect(countByCategory('seniority')).toBe(2); // seniority_level + leadership
    expect(countByCategory('education')).toBe(2); // education + certification
    expect(countByCategory('domain')).toBe(1);
    expect(countByCategory('preferred')).toBe(0);
  });

  it('maps required vs preferred skills with the correct priority', () => {
    const skills = mapped.filter((requirement) => requirement.category === 'skills');

    const requiredSkills = skills
      .filter((requirement) => requirement.priority === 'REQUIRED')
      .map((requirement) => requirement.requirementText);
    const preferredSkills = skills
      .filter((requirement) => requirement.priority === 'PREFERRED')
      .map((requirement) => requirement.requirementText);

    expect(requiredSkills).toEqual([
      'TypeScript',
      'Node.js',
      'PostgreSQL',
      'Redis',
      'REST APIs',
    ]);
    expect(preferredSkills).toEqual(['Kubernetes', 'Docker', 'GraphQL']);
  });

  it('routes experience areas to the experience category as REQUIRED', () => {
    const experience = mapped.filter(
      (requirement) => requirement.category === 'experience',
    );

    expect(experience.every((requirement) => requirement.priority === 'REQUIRED')).toBe(true);
    expect(experience.map((requirement) => requirement.requirementText)).toEqual([
      'Building production backend systems',
      'Designing REST APIs',
    ]);
  });

  it('routes seniority level and leadership into the seniority category as REQUIRED', () => {
    const seniority = mapped
      .filter((requirement) => requirement.category === 'seniority')
      .map((requirement) => requirement.requirementText);

    expect(seniority).toEqual(['Team leadership', 'Senior']);
    expect(
      mapped
        .filter((requirement) => requirement.category === 'seniority')
        .every((requirement) => requirement.priority === 'REQUIRED'),
    ).toBe(true);
  });

  it('routes education and certification into the education category as REQUIRED', () => {
    const education = mapped
      .filter((requirement) => requirement.category === 'education')
      .map((requirement) => requirement.requirementText);

    expect(education).toEqual([
      "Bachelor's degree in Computer Science or equivalent",
      'AWS certification',
    ]);
    expect(
      mapped
        .filter((requirement) => requirement.category === 'education')
        .every((requirement) => requirement.priority === 'REQUIRED'),
    ).toBe(true);
  });

  it('routes domain knowledge into the domain category as REQUIRED', () => {
    const domain = mapped.filter((requirement) => requirement.category === 'domain');

    expect(domain).toHaveLength(1);
    expect(domain[0].requirementText).toBe('Fintech');
    expect(domain[0].priority).toBe('REQUIRED');
  });

  it('returns no records when nothing was extracted', () => {
    const empty = jdRequirementsSchema.parse({});
    expect(mapRequirements(empty)).toEqual([]);
  });
});

describe('DEFAULT_SCORING_WEIGHTS', () => {
  it('covers every requirement category', () => {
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
