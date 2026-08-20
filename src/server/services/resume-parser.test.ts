import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type {
  AICompletionParams,
  AICompletionResult,
  AIProvider,
} from '@/server/providers/ai/types';
import { TestAIProvider } from '@/server/providers/ai/test-provider';
import {
  ResumeParseError,
  parseResume,
  parseResumeFromText,
  parsedProfileSchema,
} from '@/server/services/resume-parser';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(here, 'fixtures');
const readFixture = (name: string): Buffer => readFileSync(path.join(fixturesDir, name));

const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Matches the parser's user/system prompt (both contain "resume"). */
const MATCH_ANY = /resume/i;

/** A schema-valid profile returned by the mock AI. */
const sampleProfile = {
  full_name: 'Jane Developer',
  email: 'jane.developer@example.com',
  phone: '(555) 123-4567',
  location: 'San Francisco, CA',
  current_title: 'Senior Software Engineer',
  years_of_experience: 8,
  skills: ['aws', 'reactjs', 'node.js', 'postgresql', 'Docker'],
  experience: [
    {
      company: 'Acme Corp',
      title: 'Senior Software Engineer',
      start_date: '2020',
      end_date: 'Present',
      technologies: ['Docker', 'Kubernetes'],
    },
  ],
  education: [
    {
      institution: 'State University',
      degree: 'B.S.',
      field: 'Computer Science',
      end_date: '2017',
    },
  ],
};

const profileJson = JSON.stringify(sampleProfile);

describe('parseResumeFromText', () => {
  it('parses a structured profile from provider JSON content', async () => {
    const provider = new TestAIProvider([{ pattern: MATCH_ANY, response: profileJson }]);

    const parsed = await parseResumeFromText(provider, 'raw resume text');

    expect(parsed.full_name).toBe('Jane Developer');
    expect(parsed.email).toBe('jane.developer@example.com');
    expect(parsed.years_of_experience).toBe(8);
    expect(provider.calls).toHaveLength(1);
  });

  it('normalizes skills in the parsed profile', async () => {
    const provider = new TestAIProvider([{ pattern: MATCH_ANY, response: profileJson }]);

    const parsed = await parseResumeFromText(provider, 'raw resume text');

    expect(parsed.skills).toEqual(['AWS', 'React', 'Node.js', 'PostgreSQL', 'Docker']);
  });

  it('sends the anti-hallucination instruction and a response schema', async () => {
    const provider = new TestAIProvider([{ pattern: MATCH_ANY, response: profileJson }]);

    await parseResumeFromText(provider, 'raw resume text');

    const call = provider.calls[0];
    expect(call.temperature).toBe(0);
    expect(call.responseSchema).toBeDefined();
    expect(call.messages[0].role).toBe('system');
    expect(call.messages[0].content).toContain(
      'Only extract information explicitly stated in the resume. Never invent degrees, skills, certifications, or experience that are not mentioned. If information is not found, do not include the field.',
    );
    expect(call.messages[1].role).toBe('user');
    expect(call.messages[1].content).toBe('raw resume text');
  });

  it('parses JSON wrapped in ```json code fences', async () => {
    const provider = new TestAIProvider([
      { pattern: MATCH_ANY, response: `\`\`\`json\n${profileJson}\n\`\`\`` },
    ]);

    const parsed = await parseResumeFromText(provider, 'raw resume text');

    expect(parsed.full_name).toBe('Jane Developer');
  });

  it('parses JSON surrounded by prose', async () => {
    const provider = new TestAIProvider([
      {
        pattern: MATCH_ANY,
        response: `Here is the parsed profile:\n${profileJson}\nLet me know if you need anything else.`,
      },
    ]);

    const parsed = await parseResumeFromText(provider, 'raw resume text');

    expect(parsed.full_name).toBe('Jane Developer');
    expect(parsed.skills).toContain('AWS');
  });

  it('parses fenced JSON surrounded by prose', async () => {
    const provider = new TestAIProvider([
      {
        pattern: MATCH_ANY,
        response: `Sure!\n\`\`\`json\n${profileJson}\n\`\`\`\nDone.`,
      },
    ]);

    const parsed = await parseResumeFromText(provider, 'raw resume text');

    expect(parsed.full_name).toBe('Jane Developer');
  });

  it('retries once and succeeds when the first call fails', async () => {
    // The pattern-based TestAIProvider is stateless, so a focused stub models a
    // transient failure that recovers on the second attempt.
    let calls = 0;
    const flaky: AIProvider = {
      async complete(params: AICompletionParams): Promise<AICompletionResult> {
        calls += 1;
        if (calls === 1) {
          throw new Error('upstream down');
        }
        expect(params.responseSchema).toBeDefined();
        return { content: profileJson };
      },
      async completeWithSchema<T>(): Promise<T> {
        throw new Error('completeWithSchema not used by the resume parser');
      },
    };

    const parsed = await parseResumeFromText(flaky, 'raw resume text');

    expect(parsed.full_name).toBe('Jane Developer');
    expect(calls).toBe(2);
  });

  it('throws ResumeParseError when both attempts fail', async () => {
    // No matching response → provider throws on every call.
    const provider = new TestAIProvider([]);

    await expect(parseResumeFromText(provider, 'raw resume text')).rejects.toBeInstanceOf(
      ResumeParseError,
    );
    expect(provider.calls).toHaveLength(2);
  });

  it('throws ResumeParseError when the AI returns schema-invalid output on both attempts', async () => {
    const invalidProfile = { ...sampleProfile, email: 'not-an-email' };
    const provider = new TestAIProvider([
      { pattern: MATCH_ANY, response: JSON.stringify(invalidProfile) },
    ]);

    await expect(parseResumeFromText(provider, 'raw resume text')).rejects.toBeInstanceOf(
      ResumeParseError,
    );
    expect(provider.calls).toHaveLength(2);
  });

  it('throws immediately for empty resume text without calling the provider', async () => {
    const provider = new TestAIProvider([]);

    await expect(parseResumeFromText(provider, '   ')).rejects.toBeInstanceOf(
      ResumeParseError,
    );
    expect(provider.calls).toHaveLength(0);
  });
});

describe('parseResume', () => {
  it('extracts text from a file buffer before parsing', async () => {
    const provider = new TestAIProvider([{ pattern: MATCH_ANY, response: profileJson }]);

    const parsed = await parseResume(
      provider,
      readFixture('sample-resume.docx'),
      DOCX_TYPE,
    );

    // The provider received the extracted text as the user message.
    expect(provider.calls[0].messages[1].content).toContain('Jane Developer');
    expect(parsed.full_name).toBe('Jane Developer');
  });
});

describe('parsedProfileSchema', () => {
  it('validates a complete profile', () => {
    expect(() => parsedProfileSchema.parse(sampleProfile)).not.toThrow();
  });

  it('rejects an invalid email', () => {
    expect(() =>
      parsedProfileSchema.parse({ ...sampleProfile, email: 'nope' }),
    ).toThrow();
  });
});
