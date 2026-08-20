import { createOpenAI } from '@ai-sdk/openai';
import { generateText, type ModelMessage } from 'ai';
import { z } from 'zod';

import { validateRuntimeEnv } from '@/env';

import type {
  AICompletionParams,
  AICompletionResult,
  AIMessage,
  AIProvider,
} from './types';

/**
 * Thrown when an AI structured-output response cannot be coerced through the
 * requested Zod schema, including after the single correction retry. Carries the
 * human-readable validation errors and the raw model output for diagnostics.
 */
export class AIParsingError extends Error {
  readonly errors: string[];
  readonly rawContent: string;

  constructor(errors: string[], rawContent: string) {
    const message = `AI output failed schema validation after retry: ${errors.join('; ')}`;
    super(message);
    this.name = 'AIParsingError';
    this.errors = errors;
    this.rawContent = rawContent;
  }
}

type ParseOutcome = { ok: true; value: unknown } | { ok: false; errors: string[] };

/**
 * Run a structured-output completion with one correction retry.
 *
 * Calls `complete` for the model response, parses it through `schema`, and on
 * failure retries once with an error-correction prompt that surfaces the
 * validation errors to the model. If the retry still fails, throws
 * {@link AIParsingError}. Exported so the retry/parse behaviour can be unit
 * tested with an in-process `complete` (e.g. {@link TestAIProvider}).
 */
export async function completeWithSchemaRetry<T>(
  complete: (params: AICompletionParams) => Promise<AICompletionResult>,
  params: AICompletionParams,
  schema: Record<string, unknown>,
): Promise<T> {
  const zodSchema = asZodSchema(schema);

  const first = await complete(params);
  const firstParse = tryParse(zodSchema, first.content);
  if (firstParse.ok) return firstParse.value as T;

  const correctionParams: AICompletionParams = {
    ...params,
    messages: [
      ...params.messages,
      { role: 'assistant', content: first.content },
      {
        role: 'user',
        content: buildCorrectionPrompt(firstParse.errors, first.content),
      },
    ],
  };
  const retry = await complete(correctionParams);
  const retryParse = tryParse(zodSchema, retry.content);
  if (retryParse.ok) return retryParse.value as T;

  throw new AIParsingError(retryParse.errors, retry.content);
}

type OpenAIProviderConfig = {
  apiKey: string;
  baseUrl?: string;
  model: string;
};

/**
 * OpenAI-compatible {@link AIProvider} backed by the Vercel AI SDK. Works with
 * the public OpenAI API or any OpenAI-compatible endpoint via `baseUrl`.
 */
export class OpenAIChatProvider implements AIProvider {
  private readonly client: ReturnType<typeof createOpenAI>;
  private readonly model: string;

  constructor(config: OpenAIProviderConfig) {
    this.client = createOpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseUrl,
    });
    this.model = config.model;
  }

  async complete(params: AICompletionParams): Promise<AICompletionResult> {
    const { text, usage } = await generateText({
      model: this.client.chat(this.model),
      messages: toModelMessages(params.messages),
      temperature: params.temperature,
      maxOutputTokens: params.maxTokens,
    });
    const promptTokens = usage.inputTokens ?? 0;
    const completionTokens = usage.outputTokens ?? 0;
    return {
      content: text,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: usage.totalTokens ?? promptTokens + completionTokens,
      },
    };
  }

  async completeWithSchema<T>(
    params: AICompletionParams & { schema: Record<string, unknown> },
  ): Promise<T> {
    return completeWithSchemaRetry<T>(
      this.complete.bind(this),
      params,
      params.schema,
    );
  }
}

/** Construct an {@link AIProvider} from explicit configuration. */
export function createOpenAIProvider(config: OpenAIProviderConfig): AIProvider {
  return new OpenAIChatProvider(config);
}

let provider: AIProvider | null = null;

/**
 * Lazily construct and cache the process-wide {@link AIProvider}. Throws if
 * `AI_API_KEY` is unset so callers fail fast with a clear message rather than
 * making unauthenticated requests.
 */
export function getAIProvider(): AIProvider {
  if (!provider) {
    const env = validateRuntimeEnv();
    const apiKey = env.AI_API_KEY || env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'AI_API_KEY (or OPENAI_API_KEY) is required to use the AI provider',
      );
    }
    provider = createOpenAIProvider({
      apiKey,
      baseUrl: env.AI_BASE_URL,
      model: env.AI_MODEL,
    });
  }
  return provider;
}

/**
 * Test-only injection point. Pass a mock {@link AIProvider} (e.g.
 * {@link TestAIProvider}) to bypass real model calls, or `null` to reset to lazy
 * construction.
 */
export function setAIProvider(mock: AIProvider | null): void {
  provider = mock;
}

function asZodSchema(schema: Record<string, unknown>): z.ZodType {
  if (
    typeof schema === 'object' &&
    schema !== null &&
    typeof (schema as { safeParse?: unknown }).safeParse === 'function'
  ) {
    return schema as unknown as z.ZodType;
  }
  throw new Error(
    'completeWithSchema requires a Zod schema exposing a safeParse method',
  );
}

function tryParse(schema: z.ZodType, content: string): ParseOutcome {
  let json: unknown;
  try {
    json = JSON.parse(stripCodeFences(content));
  } catch (error) {
    return { ok: false, errors: [`Invalid JSON: ${(error as Error).message}`] };
  }
  const parsed = schema.safeParse(json);
  if (parsed.success) return { ok: true, value: parsed.data };
  const errors = parsed.error.issues.map(
    (issue) =>
      `${issue.path.map((segment) => String(segment)).join('.')}: ${issue.message}`,
  );
  return { ok: false, errors };
}

function toModelMessages(messages: AIMessage[]): ModelMessage[] {
  return messages.map((message): ModelMessage => {
    if (message.role === 'system') {
      return { role: 'system', content: message.content };
    }
    if (message.role === 'user') {
      return { role: 'user', content: message.content };
    }
    return { role: 'assistant', content: message.content };
  });
}

function stripCodeFences(content: string): string {
  const fenced = content.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : content.trim();
}

function buildCorrectionPrompt(errors: string[], previousContent: string): string {
  return [
    'Your previous response could not be parsed as valid JSON matching the required schema.',
    'Validation errors:',
    ...errors.map((error) => `- ${error}`),
    '',
    'Previous response:',
    previousContent,
    '',
    'Return ONLY a single valid JSON object that satisfies the schema. Do not include prose, explanations, or code fences.',
  ].join('\n');
}
