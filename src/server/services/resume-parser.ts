import { z } from 'zod';

import { normalizeSkills } from '@/server/domain/skill-normalizer';
import type {
  AICompletionResult,
  AIMessage,
  AIProvider,
} from '@/server/providers/ai/types';
import { extractResumeText } from './resume-text-extractor';

/**
 * Structured output schema for a parsed resume. Every field is optional so the
 * AI can omit information that is not explicitly stated in the source text.
 */
export const parsedProfileSchema = z.object({
  full_name: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  location: z.string().optional(),
  linkedin_url: z.string().url().optional(),
  current_title: z.string().optional(),
  current_employer: z.string().optional(),
  years_of_experience: z.number().optional(),
  skills: z.array(z.string()).optional(),
  experience: z
    .array(
      z.object({
        company: z.string(),
        title: z.string(),
        start_date: z.string().optional(),
        end_date: z.string().optional(),
        responsibilities: z.array(z.string()).optional(),
        technologies: z.array(z.string()).optional(),
        achievements: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  education: z
    .array(
      z.object({
        institution: z.string(),
        degree: z.string().optional(),
        field: z.string().optional(),
        start_date: z.string().optional(),
        end_date: z.string().optional(),
      }),
    )
    .optional(),
  certifications: z
    .array(
      z.object({
        name: z.string(),
        issuer: z.string().optional(),
        date: z.string().optional(),
      }),
    )
    .optional(),
  projects: z
    .array(
      z.object({
        name: z.string(),
        description: z.string().optional(),
        technologies: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  leadership_roles: z.array(z.string()).optional(),
});

export type ParsedResume = z.infer<typeof parsedProfileSchema>;

/**
 * JSON-schema representation of {@link parsedProfileSchema}, supplied to the AI
 * provider as the structured-output hint.
 */
const PARSED_PROFILE_JSON_SCHEMA: Record<string, unknown> =
  z.toJSONSchema(parsedProfileSchema);

/**
 * Thrown when the AI cannot produce a schema-valid parsed profile, including
 * after the single retry. Wraps the last underlying error as `cause`.
 */
export class ResumeParseError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'ResumeParseError';
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

const RESUME_PARSE_SYSTEM_PROMPT = `You are an expert resume parser for a recruiting platform.
Extract structured candidate information from the resume text provided by the user.

Rules:
- Only extract information explicitly stated in the resume. Never invent degrees, skills, certifications, or experience that are not mentioned. If information is not found, do not include the field.
- Preserve original wording for job titles, company names, institutions, and certification names.
- Normalize dates to a consistent format such as "2020-01" or "2020". Use "Present" for current roles when stated.
- For the skills array, list technologies and tools mentioned anywhere in the resume (skills section, experience, or projects).
- Do not infer years of experience unless it is explicitly stated; otherwise omit the field.
- Return only the JSON structured profile matching the provided schema. Do not include commentary or markdown.`;

const MAX_ATTEMPTS = 2;

/**
 * Parse a structured candidate profile from pre-extracted resume text.
 *
 * Calls the AI provider with the structured-output schema, parses the JSON
 * response, validates it against {@link parsedProfileSchema}, and normalizes
 * extracted skills. On any failure (provider error, malformed JSON, or schema
 * violation) the call is retried once; if the second attempt also fails,
 * {@link ResumeParseError} is thrown.
 */
export async function parseResumeFromText(
  aiProvider: AIProvider,
  text: string,
): Promise<ParsedResume> {
  if (!text.trim()) {
    throw new ResumeParseError('Cannot parse an empty resume text.');
  }

  const messages: AIMessage[] = [
    { role: 'system', content: RESUME_PARSE_SYSTEM_PROMPT },
    { role: 'user', content: text },
  ];

  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const result = await aiProvider.complete({
        messages,
        responseSchema: PARSED_PROFILE_JSON_SCHEMA,
        temperature: 0,
      });
      const candidate = parseStructuredCandidate(result);
      const parsed = parsedProfileSchema.parse(candidate);
      return withNormalizedSkills(parsed);
    } catch (error) {
      lastError = error;
    }
  }

  throw new ResumeParseError('AI resume parsing failed after retrying once.', lastError);
}

/**
 * Parse a structured candidate profile from a resume file buffer.
 *
 * Extracts raw text via {@link extractResumeText}, then delegates to
 * {@link parseResumeFromText}.
 */
export async function parseResume(
  aiProvider: AIProvider,
  fileBuffer: Buffer,
  fileType: string,
): Promise<ParsedResume> {
  const text = await extractResumeText(fileBuffer, fileType);
  return parseResumeFromText(aiProvider, text);
}

/**
 * Extract a candidate object from an AI completion. The model is instructed to
 * return JSON only; ```json code fences and incidental prose around the JSON
 * object are tolerated.
 */
function parseStructuredCandidate(result: AICompletionResult): unknown {
  const content = (result.content ?? '').trim();
  if (!content) {
    throw new Error('AI returned no content to parse.');
  }
  return JSON.parse(extractJsonObject(stripCodeFences(content)));
}

function stripCodeFences(content: string): string {
  const fenced = content.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : content;
}

/**
 * Slice the outermost `{ ... }` object out of content that may include leading
 * or trailing prose. Falls back to the full string so JSON.parse surfaces a
 * clear error when no object is present.
 */
function extractJsonObject(content: string): string {
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return content;
  }
  return content.slice(start, end + 1);
}

/**
 * Run extracted skills through the normalizer before returning, so downstream
 * storage always receives canonical skill names.
 */
function withNormalizedSkills(parsed: ParsedResume): ParsedResume {
  if (!parsed.skills || parsed.skills.length === 0) {
    return parsed;
  }
  return { ...parsed, skills: normalizeSkills(parsed.skills) };
}
