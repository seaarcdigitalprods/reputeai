/**
 * AI provider abstraction.
 *
 * A thin interface over chat-completion style models so that domain services
 * (job-description parsing, resume parsing, requirement evaluation) stay
 * decoupled from any specific vendor SDK. The real implementation lives in
 * `./index.ts`; tests use `./test-provider.ts`.
 */

export type AIMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type AICompletionParams = {
  messages: AIMessage[];
  temperature?: number;
  maxTokens?: number;
  /** Zod schema shape used to request/validate structured output. */
  responseSchema?: Record<string, unknown>;
};

export type AICompletionResult = {
  content: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
};

export interface AIProvider {
  /** Standard chat completion returning raw text content. */
  complete(params: AICompletionParams): Promise<AICompletionResult>;
  /**
   * Structured-output completion. The provider is responsible for coercing the
   * model output through `schema` and returning a parsed value of type `T`.
   * If parsing fails the provider retries once with an error-correction prompt
   * and then throws `AIParsingError`.
   */
  completeWithSchema<T>(
    params: AICompletionParams & { schema: Record<string, unknown> },
  ): Promise<T>;
}
