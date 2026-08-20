import { afterEach, beforeAll, afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  AIParsingError,
  completeWithSchemaRetry,
  getAIProvider,
  setAIProvider,
} from './index';
import { TestAIProvider } from './test-provider';

const candidateSchema = z.object({ name: z.string(), score: z.number() });
// The provider types the schema loosely as `Record<string, unknown>`; the
// concrete value is a Zod schema used to parse/validate the model output.
const schema = candidateSchema as unknown as Record<string, unknown>;

describe('TestAIProvider.complete', () => {
  it('returns the response whose pattern matches the request', async () => {
    const provider = new TestAIProvider([
      { pattern: /hello/i, response: 'world' },
    ]);

    const result = await provider.complete({
      messages: [{ role: 'user', content: 'hello there' }],
    });

    expect(result.content).toBe('world');
    expect(result.usage?.totalTokens).toBe(0);
  });

  it('throws when no pattern matches', async () => {
    const provider = new TestAIProvider([
      { pattern: 'match-me', response: 'ok' },
    ]);

    await expect(
      provider.complete({ messages: [{ role: 'user', content: 'nope' }] }),
    ).rejects.toThrow('no response configured');
  });
});

describe('TestAIProvider.completeWithSchema', () => {
  it('returns a pre-parsed structured value directly', async () => {
    const provider = new TestAIProvider([
      { pattern: 'jd', response: { structured: { required_skills: ['TS'] } } },
    ]);

    const result = await provider.completeWithSchema<{ required_skills: string[] }>({
      messages: [{ role: 'user', content: 'parse this jd' }],
      schema: {},
    });

    expect(result).toEqual({ required_skills: ['TS'] });
  });

  it('parses a JSON string response when no structured value is provided', async () => {
    const provider = new TestAIProvider([
      { pattern: 'jd', response: JSON.stringify({ required_skills: ['TS'] }) },
    ]);

    const result = await provider.completeWithSchema<{ required_skills: string[] }>({
      messages: [{ role: 'user', content: 'parse this jd' }],
      schema: {},
    });

    expect(result).toEqual({ required_skills: ['TS'] });
  });
});

describe('completeWithSchemaRetry', () => {
  it('parses valid JSON matching the schema on the first attempt', async () => {
    const provider = new TestAIProvider([
      { pattern: 'score', response: JSON.stringify({ name: 'Jane', score: 90 }) },
    ]);

    const result = await completeWithSchemaRetry<{ name: string; score: number }>(
      provider.complete.bind(provider),
      { messages: [{ role: 'user', content: 'score this candidate' }] },
      schema,
    );

    expect(result).toEqual({ name: 'Jane', score: 90 });
    expect(provider.calls).toHaveLength(1);
  });

  it('tolerates ```json code fences around the payload', async () => {
    const provider = new TestAIProvider([
      {
        pattern: 'score',
        response: '```json\n{"name":"Jane","score":90}\n```',
      },
    ]);

    const result = await completeWithSchemaRetry<{ name: string; score: number }>(
      provider.complete.bind(provider),
      { messages: [{ role: 'user', content: 'score this candidate' }] },
      schema,
    );

    expect(result).toEqual({ name: 'Jane', score: 90 });
  });

  it('retries once with a correction prompt and succeeds on the second attempt', async () => {
    // The correction prompt contains "previous response", so listing it first
    // lets the retry call match the good response while the original call falls
    // through to the schema-violating one.
    const provider = new TestAIProvider([
      { pattern: 'previous response', response: JSON.stringify({ name: 'Jane', score: 88 }) },
      { pattern: 'rank this candidate', response: JSON.stringify({ name: 'Jane' }) },
    ]);

    const result = await completeWithSchemaRetry<{ name: string; score: number }>(
      provider.complete.bind(provider),
      { messages: [{ role: 'user', content: 'please rank this candidate' }] },
      schema,
    );

    expect(result).toEqual({ name: 'Jane', score: 88 });
    expect(provider.calls).toHaveLength(2);
    // The retry appends an assistant + correction user message.
    const retryMessages = provider.calls[1].messages;
    expect(retryMessages[retryMessages.length - 1].role).toBe('user');
    expect(retryMessages[retryMessages.length - 2].role).toBe('assistant');
  });

  it('throws AIParsingError when the retry still fails schema validation', async () => {
    const provider = new TestAIProvider([
      { pattern: 'previous response', response: JSON.stringify({ name: 'Jane' }) },
      { pattern: 'rank this candidate', response: JSON.stringify({ name: 'Jane' }) },
    ]);

    await expect(
      completeWithSchemaRetry<{ name: string; score: number }>(
        provider.complete.bind(provider),
        { messages: [{ role: 'user', content: 'rank this candidate' }] },
        schema,
      ),
    ).rejects.toBeInstanceOf(AIParsingError);
    expect(provider.calls).toHaveLength(2);
  });

  it('throws AIParsingError when the output is not valid JSON', async () => {
    const provider = new TestAIProvider([
      { pattern: 'previous response', response: 'still not json' },
      { pattern: 'rank this candidate', response: 'not json at all' },
    ]);

    await expect(
      completeWithSchemaRetry<{ name: string; score: number }>(
        provider.complete.bind(provider),
        { messages: [{ role: 'user', content: 'rank this candidate' }] },
        schema,
      ),
    ).rejects.toBeInstanceOf(AIParsingError);
  });

  it('throws when the schema is not a Zod schema', async () => {
    const provider = new TestAIProvider([
      { pattern: 'rank', response: '{}' },
    ]);

    await expect(
      completeWithSchemaRetry(
        provider.complete.bind(provider),
        { messages: [{ role: 'user', content: 'rank' }] },
        { not: 'a zod schema' },
      ),
    ).rejects.toThrow('Zod schema');
  });
});

describe('AI provider singleton', () => {
  const originalEnv = { ...process.env };

  beforeAll(() => {
    Object.assign(process.env, {
      DATABASE_URL: 'postgresql://app:pw@localhost:5432/reputeai',
      AUTH_DATABASE_URL: 'postgresql://identity:pw@localhost:5432/reputeai',
      AUTH_SECRET: 'a-very-long-test-secret-that-has-more-than-32-characters',
      AUTH_URL: 'http://localhost:3000',
      AI_API_KEY: '',
      OPENAI_API_KEY: '',
    });
  });

  afterAll(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
  });

  afterEach(() => setAIProvider(null));

  it('returns an injected provider without constructing a real one', async () => {
    const test = new TestAIProvider([{ pattern: 'hello', response: 'hi' }]);
    setAIProvider(test);

    expect(getAIProvider()).toBe(test);
    const result = await getAIProvider().complete({
      messages: [{ role: 'user', content: 'hello' }],
    });
    expect(result.content).toBe('hi');
  });

  it('throws when neither AI_API_KEY nor OPENAI_API_KEY is configured', () => {
    expect(() => getAIProvider()).toThrow('required to use the AI provider');
  });

  it('falls back to OPENAI_API_KEY when AI_API_KEY is empty', () => {
    const previousOpenAiKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = 'sk-via-openai-var';
    try {
      const providerInstance = getAIProvider();
      expect(providerInstance).toBeDefined();
      expect(typeof providerInstance.complete).toBe('function');
    } finally {
      process.env.OPENAI_API_KEY = previousOpenAiKey;
    }
  });
});
