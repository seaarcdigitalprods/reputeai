import { z } from 'zod';

import type { AIProvider } from '@/server/providers/ai/types';

/**
 * Structured output schema for a single requirement-vs-candidate evaluation.
 *
 * The AI returns this verdict for one job requirement against one parsed
 * candidate profile. The narrative fields are optional so the model may omit
 * them, but `match_status`, `score`, and `confidence` are always required.
 */
export const requirementEvaluationSchema = z.object({
  match_status: z.enum(['STRONG_MATCH', 'MATCH', 'PARTIAL_MATCH', 'NOT_FOUND']),
  score: z.number().min(0).max(100),
  confidence: z.number().min(0).max(1),
  evidence: z
    .string()
    .optional()
    .describe(
      "Direct quote or specific reference from the resume. MUST be a verbatim excerpt or 'Not found in resume'. Never fabricate.",
    ),
  evidence_source: z
    .string()
    .optional()
    .describe(
      "Where the evidence was found, e.g. 'Senior Software Engineer — Acme Corp — 2019-2022'. Use 'Skills section' if only listed there.",
    ),
  explanation: z
    .string()
    .optional()
    .describe(
      'Why this match status was assigned, in recruiter-friendly language.',
    ),
});

export type RequirementEvaluation = z.infer<typeof requirementEvaluationSchema>;

/** Priority of a requirement within a job, mirroring the `RequirementPriority` enum. */
export type RequirementPriority = 'REQUIRED' | 'PREFERRED' | 'NICE_TO_HAVE';

/** Match verdict values, mirroring the `MatchStatus` database enum. */
export type MatchStatus =
  | 'STRONG_MATCH'
  | 'MATCH'
  | 'PARTIAL_MATCH'
  | 'NOT_FOUND';

/**
 * The candidate profile shape consumed by the evaluator. Mirrors the parsed
 * resume (`ParsedResume`) but uses camelCase domain naming and guarantees the
 * array fields are present (possibly empty).
 */
export type CandidateProfile = {
  fullName?: string;
  currentTitle?: string;
  currentEmployer?: string;
  yearsOfExperience?: number;
  skills: string[];
  experience: Array<{
    company: string;
    title: string;
    startDate?: string;
    endDate?: string;
    responsibilities?: string[];
    technologies?: string[];
    achievements?: string[];
  }>;
  education: Array<{
    institution: string;
    degree?: string;
    field?: string;
  }>;
  certifications: Array<{
    name: string;
    issuer?: string;
    date?: string;
  }>;
  leadershipRoles?: string[];
  projects?: Array<{
    name: string;
    description?: string;
    technologies?: string[];
  }>;
};

export type RequirementEvaluatorParams = {
  requirementText: string;
  requirementCategory: string;
  requirementPriority: RequirementPriority;
  candidateProfile: CandidateProfile;
};

const REQUIREMENT_EVALUATION_SYSTEM_PROMPT = `You are an expert technical recruiter evaluating how well a single candidate satisfies a single job requirement.

Read the candidate's parsed profile and decide whether — and how strongly — they meet this one requirement, then return a structured verdict with evidence.

STRICT RULES (violating any of these is a critical error):

1. ANTI-HALLUCINATION — Never fabricate evidence. Use only information explicitly present in the candidate profile. Never invent quotes, skills, degrees, certifications, or experience. If nothing in the profile supports the requirement, return match_status "NOT_FOUND" and set evidence to "Not found in resume."

2. VERBATIM EVIDENCE FOR STRONG MATCHES — Every "STRONG_MATCH" verdict MUST include a verbatim excerpt from the profile in the evidence field. If you cannot quote specific supporting text, the verdict must not be "STRONG_MATCH"; downgrade to "MATCH" or lower.

3. ANTI-KEYWORD-STUFFING — A skill merely listed in a generic skills list is weaker evidence than a skill demonstrated in work experience, projects, or achievements. When a skill appears only in the skills list, prefer a lower match status and/or lower confidence than when it appears in an experience context. Do not let a bare keyword in a skills list count the same as demonstrated usage.

4. SEMANTIC MATCHING IS BOUNDED — You may use semantic similarity to recognize related or equivalent experience (for example, "GCP" ≈ "cloud platform experience"). However, semantic similarity does NOT override hard, factual requirements. A candidate who is merely "close" still fails a hard requirement for a specific number of years, a specific degree, a specific certification, or a specific location unless that exact requirement is genuinely met.

5. PROTECTED CHARACTERISTICS EXCLUDED — Never use, infer, or comment on protected characteristics as evaluation criteria: race, ethnicity, religion, sex, gender, sexual orientation, disability, pregnancy, genetic information, political affiliation, photo, name, address, or age. Evaluate only job-relevant qualifications.

6. CONFIDENCE REFLECTS CERTAINTY — confidence (0.0 to 1.0) is your certainty that match_status is correct. If you are uncertain, return a lower confidence and do not guess. A clearly absent requirement may be "NOT_FOUND" with high confidence; an inferred or semantic match should carry lower confidence.

7. SCORE ALIGNS WITH STATUS — score (0-100) must be consistent with match_status: "STRONG_MATCH" 85-100, "MATCH" 60-84, "PARTIAL_MATCH" 30-59, "NOT_FOUND" 0-29.

8. EVIDENCE SOURCE — In evidence_source, state where the evidence was found, e.g. "Senior Software Engineer — Acme Corp — 2019-2022", or "Skills section" when the skill appears only in the skills list. For "NOT_FOUND" use "Not found in resume."

Return ONLY the JSON object matching the provided schema. Do not include commentary or markdown.`;

/**
 * Build the user message: the requirement under evaluation followed by a
 * readable rendering of the candidate profile.
 *
 * The candidate's name is intentionally omitted — it is a protected
 * characteristic and must not influence the verdict (see system prompt rule 5).
 */
function buildUserPrompt(params: RequirementEvaluatorParams): string {
  const {
    requirementText,
    requirementCategory,
    requirementPriority,
    candidateProfile: profile,
  } = params;

  const lines: string[] = [
    'REQUIREMENT TO EVALUATE',
    `Text: ${requirementText}`,
    `Category: ${requirementCategory}`,
    `Priority: ${requirementPriority}`,
    '',
    'CANDIDATE PROFILE',
  ];

  if (profile.currentTitle) lines.push(`Current title: ${profile.currentTitle}`);
  if (profile.currentEmployer) {
    lines.push(`Current employer: ${profile.currentEmployer}`);
  }
  if (typeof profile.yearsOfExperience === 'number') {
    lines.push(`Years of experience: ${profile.yearsOfExperience}`);
  }
  if (profile.skills.length > 0) {
    lines.push(`Skills: ${profile.skills.join(', ')}`);
  }

  const experienceText = formatExperience(profile.experience);
  if (experienceText) lines.push('', 'Work experience:', experienceText);

  const educationText = formatEducation(profile.education);
  if (educationText) lines.push('', 'Education:', educationText);

  const certificationText = formatCertifications(profile.certifications);
  if (certificationText) lines.push('', 'Certifications:', certificationText);

  if (profile.leadershipRoles && profile.leadershipRoles.length > 0) {
    lines.push('', `Leadership roles: ${profile.leadershipRoles.join('; ')}`);
  }

  const projectsText = formatProjects(profile.projects);
  if (projectsText) lines.push('', 'Projects:', projectsText);

  return lines.join('\n');
}

function formatExperience(
  experience: CandidateProfile['experience'],
): string {
  if (experience.length === 0) return '';
  return experience
    .map((role) => {
      const dates = [role.startDate, role.endDate].filter(Boolean).join(' - ');
      const heading = `- ${role.title} — ${role.company}${
        dates ? ` (${dates})` : ''
      }`;
      const details: string[] = [];
      if (role.technologies && role.technologies.length > 0) {
        details.push(`  Technologies: ${role.technologies.join(', ')}`);
      }
      if (role.responsibilities && role.responsibilities.length > 0) {
        details.push(`  Responsibilities: ${role.responsibilities.join('; ')}`);
      }
      if (role.achievements && role.achievements.length > 0) {
        details.push(`  Achievements: ${role.achievements.join('; ')}`);
      }
      return [heading, ...details].join('\n');
    })
    .join('\n');
}

function formatEducation(education: CandidateProfile['education']): string {
  if (education.length === 0) return '';
  return education
    .map((educationEntry) => {
      const degreeField = [educationEntry.degree, educationEntry.field]
        .filter(Boolean)
        .join(' in ');
      return `- ${degreeField || 'Degree'} — ${educationEntry.institution}`;
    })
    .join('\n');
}

function formatCertifications(
  certifications: CandidateProfile['certifications'],
): string {
  if (certifications.length === 0) return '';
  return certifications
    .map((certification) => {
      const issuer = certification.issuer ? ` — ${certification.issuer}` : '';
      const date = certification.date ? ` (${certification.date})` : '';
      return `- ${certification.name}${issuer}${date}`;
    })
    .join('\n');
}

function formatProjects(projects: CandidateProfile['projects']): string {
  if (!projects || projects.length === 0) return '';
  return projects
    .map((project) => {
      const projectLines = [`- ${project.name}`];
      if (project.technologies && project.technologies.length > 0) {
        projectLines.push(`  Technologies: ${project.technologies.join(', ')}`);
      }
      if (project.description) {
        projectLines.push(`  Description: ${project.description}`);
      }
      return projectLines.join('\n');
    })
    .join('\n');
}

/**
 * Evaluate a single job requirement against a single candidate's parsed profile
 * using the AI provider, returning a structured match verdict with evidence.
 *
 * The provider is responsible for coercing the model output through the schema;
 * the result is re-validated here so any malformed output surfaces a clear,
 * schema-rooted error (mirroring the JD parser pattern).
 */
export async function evaluateRequirement(
  provider: AIProvider,
  params: RequirementEvaluatorParams,
): Promise<RequirementEvaluation> {
  const result = await provider.completeWithSchema<unknown>({
    messages: [
      { role: 'system', content: REQUIREMENT_EVALUATION_SYSTEM_PROMPT },
      { role: 'user', content: buildUserPrompt(params) },
    ],
    temperature: 0,
    schema: requirementEvaluationSchema as unknown as Record<string, unknown>,
  });

  return requirementEvaluationSchema.parse(result);
}

/**
 * Evaluate every requirement against a single candidate profile, returning a
 * map of requirementId → {@link RequirementEvaluation}. The evaluations are
 * independent of one another, so they run in parallel.
 */
export async function evaluateAllRequirements(
  provider: AIProvider,
  requirements: Array<{
    id: string;
    requirementText: string;
    category: string;
    priority: RequirementPriority;
  }>,
  candidateProfile: CandidateProfile,
): Promise<Map<string, RequirementEvaluation>> {
  const entries = await Promise.all(
    requirements.map(async (requirement) => {
      const evaluation = await evaluateRequirement(provider, {
        requirementText: requirement.requirementText,
        requirementCategory: requirement.category,
        requirementPriority: requirement.priority,
        candidateProfile,
      });
      return [requirement.id, evaluation] as const;
    }),
  );

  return new Map(entries);
}
