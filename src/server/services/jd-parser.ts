import { z } from 'zod';

import type { RequirementPriority } from '@/generated/prisma/client';
import type { AIProvider } from '@/server/providers/ai/types';

/**
 * Structured output schema for parsed job-description requirements. Array
 * fields default to empty so partial AI output still yields a complete object.
 */
export const jdRequirementsSchema = z.object({
  required_skills: z.array(z.string()).default([]),
  preferred_skills: z.array(z.string()).default([]),
  required_experience_years: z.number().optional(),
  required_experience_areas: z.array(z.string()).default([]),
  preferred_experience: z.array(z.string()).default([]),
  seniority_level: z.string().optional(),
  education_requirements: z.array(z.string()).default([]),
  certification_requirements: z.array(z.string()).default([]),
  domain_knowledge: z.array(z.string()).default([]),
  leadership_requirements: z.array(z.string()).default([]),
  preferred_qualifications: z.array(z.string()).default([]),
});

export type JDRequirements = z.infer<typeof jdRequirementsSchema>;

/** Requirement categories shared with the scoring engine and `JobRequirement`. */
export type RequirementCategory =
  | 'skills'
  | 'experience'
  | 'seniority'
  | 'domain'
  | 'education'
  | 'preferred';

/**
 * A single AI-extracted requirement, shaped to map onto a `JobRequirement`
 * database record.
 */
export type MappedRequirement = {
  category: RequirementCategory;
  requirementText: string;
  priority: RequirementPriority;
  extractedByAI: true;
  isCustom: false;
};

/**
 * Default per-category scoring weights. The overall candidate score is a
 * weighted sum of category scores, so these must total 1.0.
 */
export const DEFAULT_SCORING_WEIGHTS = {
  skills: 0.35,
  experience: 0.3,
  seniority: 0.15,
  domain: 0.1,
  education: 0.05,
  preferred: 0.05,
} as const satisfies Record<RequirementCategory, number>;

const JD_SYSTEM_PROMPT = `You are a hiring expert. Extract structured requirements from the job description provided by the user.

Follow these rules:
1. Extract specific, concrete requirements — not vague descriptions. For example, prefer "TypeScript" over "modern programming languages".
2. List each requirement as a separate item in the appropriate array. Never combine multiple requirements into a single string.
3. Distinguish clearly between required and preferred qualifications. Only mark something as preferred when the job description explicitly says so (e.g. "preferred", "nice to have", "a plus").
4. Normalize skill names where possible, using common canonical forms (e.g. "Node.js", "PostgreSQL", "AWS", "Kubernetes").
5. Only extract requirements that are actually stated in the job description. Never invent requirements.
6. If a category does not apply, return an empty array for it.

Return the result as a JSON object matching the provided schema.`;

/**
 * Send a raw job description to the AI provider and return the structured
 * requirements it extracts.
 *
 * The provider returns its best-effort parsed object; this function re-validates
 * it through {@link jdRequirementsSchema} so defaults are applied and any
 * malformed output surfaces a clear, schema-rooted error.
 */
export async function parseJobDescription(
  aiProvider: AIProvider,
  rawDescription: string,
): Promise<JDRequirements> {
  const result = await aiProvider.completeWithSchema<unknown>({
    messages: [
      { role: 'system', content: JD_SYSTEM_PROMPT },
      { role: 'user', content: rawDescription },
    ],
    // The provider types schema loosely as Record<string, unknown>; the
    // concrete value is a Zod schema used to parse/validate the model output.
    schema: jdRequirementsSchema as unknown as Record<string, unknown>,
  });

  return jdRequirementsSchema.parse(result);
}

const REQUIRED: RequirementPriority = 'REQUIRED';
const PREFERRED: RequirementPriority = 'PREFERRED';

/**
 * Convert parsed {@link JDRequirements} into flat {@link MappedRequirement}
 * records ready to persist as `JobRequirement` rows.
 *
 * Category / priority mapping:
 * - required_skills            → skills,      REQUIRED
 * - preferred_skills           → skills,      PREFERRED
 * - required_experience_areas  → experience,  REQUIRED
 * - preferred_experience       → experience,  PREFERRED
 * - seniority_level            → seniority,   REQUIRED
 * - education_requirements     → education,   REQUIRED
 * - certification_requirements → education,   REQUIRED
 * - domain_knowledge           → domain,      REQUIRED
 * - leadership_requirements    → seniority,   REQUIRED
 * - preferred_qualifications   → preferred,   PREFERRED
 */
export function mapRequirements(parsed: JDRequirements): MappedRequirement[] {
  const requirements: MappedRequirement[] = [];

  const fromArray = (
    items: string[],
    category: RequirementCategory,
    priority: RequirementPriority,
  ): void => {
    for (const item of items) {
      requirements.push({
        category,
        requirementText: item,
        priority,
        extractedByAI: true,
        isCustom: false,
      });
    }
  };

  fromArray(parsed.required_skills, 'skills', REQUIRED);
  fromArray(parsed.preferred_skills, 'skills', PREFERRED);
  fromArray(parsed.required_experience_areas, 'experience', REQUIRED);
  fromArray(parsed.preferred_experience, 'experience', PREFERRED);
  fromArray(parsed.education_requirements, 'education', REQUIRED);
  fromArray(parsed.certification_requirements, 'education', REQUIRED);
  fromArray(parsed.domain_knowledge, 'domain', REQUIRED);
  fromArray(parsed.leadership_requirements, 'seniority', REQUIRED);
  fromArray(parsed.preferred_qualifications, 'preferred', PREFERRED);

  if (parsed.seniority_level) {
    requirements.push({
      category: 'seniority',
      requirementText: parsed.seniority_level,
      priority: REQUIRED,
      extractedByAI: true,
      isCustom: false,
    });
  }

  return requirements;
}
