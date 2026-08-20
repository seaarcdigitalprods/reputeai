import type {
  AICompletionParams,
  AICompletionResult,
  AIProvider,
} from './types';

/**
 * A response configured for a {@link TestAIProvider}.
 *
 * - `content`    — raw text returned by `complete()`. Also used as the JSON
 *                  source for `completeWithSchema()` when no `structured` value
 *                  is provided.
 * - `structured` — a pre-parsed object returned directly by
 *                  `completeWithSchema<T>()`, bypassing any schema parsing.
 */
export type TestAIResponse = string | { content?: string; structured?: unknown };

export type TestResponseEntry = {
  /**
   * Pattern tested against the concatenated contents of every message in the
   * request. Strings are compiled case-insensitively.
   */
  pattern: RegExp | string;
  response: TestAIResponse;
};

/**
 * In-process {@link AIProvider} for unit tests. Holds a map of message
 * patterns → responses so AI-driven services can be exercised without making
 * real model calls.
 */
export class TestAIProvider implements AIProvider {
  private readonly responses: TestResponseEntry[];
  private readonly callLog: AICompletionParams[] = [];

  constructor(responses: TestResponseEntry[]) {
    this.responses = responses;
  }

  async complete(params: AICompletionParams): Promise<AICompletionResult> {
    this.callLog.push(params);
    const resolved = this.resolve(this.match(params));
    return {
      content: resolved.content ?? '',
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    };
  }

  async completeWithSchema<T>(
    params: AICompletionParams & { schema: Record<string, unknown> },
  ): Promise<T> {
    this.callLog.push(params);
    const resolved = this.resolve(this.match(params));
    if (resolved.structured !== undefined) {
      return resolved.structured as T;
    }
    if (resolved.content !== undefined) {
      return JSON.parse(resolved.content) as T;
    }
    throw new Error(
      'TestAIProvider: no structured response configured for matching request',
    );
  }

  /** Every params object passed to `complete()`/`completeWithSchema()`, in order. */
  get calls(): ReadonlyArray<AICompletionParams> {
    return this.callLog;
  }

  private match(params: AICompletionParams): TestAIResponse {
    const haystack = params.messages.map((message) => message.content).join('\n');
    for (const entry of this.responses) {
      const pattern =
        entry.pattern instanceof RegExp
          ? entry.pattern
          : new RegExp(entry.pattern, 'i');
      if (pattern.test(haystack)) return entry.response;
    }
    throw new Error('TestAIProvider: no response configured for request');
  }

  private resolve(response: TestAIResponse): {
    content?: string;
    structured?: unknown;
  } {
    return typeof response === 'string' ? { content: response } : response;
  }
}
