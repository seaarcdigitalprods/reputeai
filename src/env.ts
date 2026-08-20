import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const positiveInteger = (fallback: number) =>
  z.coerce.number().int().positive().default(fallback);

export const envSchema = z.object({
  DATABASE_URL: z.url().startsWith('postgresql://'),
  DATABASE_MIGRATION_URL: z.url().startsWith('postgresql://'),
  AUTH_DATABASE_URL: z.url().startsWith('postgresql://'),
  AUTH_SECRET: z.string().min(32),
  AUTH_URL: z.url(),
  DEMO_MODE: booleanFromString.default(true),
  DATABASE_POOL_SIZE: positiveInteger(5),
  TENANT_TX_MAX_WAIT_MS: positiveInteger(5_000),
  TENANT_TX_TIMEOUT_MS: positiveInteger(10_000),
  // AI provider. Optional so the app starts without it; AI-backed features fail
  // gracefully at call time. `AI_API_KEY` is the generic name; `OPENAI_API_KEY`
  // is also accepted (the conventional OpenAI variable). `AI_BASE_URL`/`AI_MODEL`
  // allow any OpenAI-compatible endpoint and model.
  AI_API_KEY: z.string().default(''),
  OPENAI_API_KEY: z.string().default(''),
  AI_BASE_URL: z.string().default('https://api.openai.com/v1'),
  AI_MODEL: z.string().default('gpt-4o'),
  // File storage (S3 / MinIO compatible). Optional with local-dev defaults; the
  // storage provider is only configured lazily when first used.
  AWS_REGION: z.string().default('us-east-1'),
  AWS_ACCESS_KEY_ID: z.string().default(''),
  AWS_SECRET_ACCESS_KEY: z.string().default(''),
  AWS_S3_BUCKET: z.string().default('reputeai-resumes'),
  S3_ENDPOINT: z.string().default(''),
});
const runtimeEnvSchema = envSchema.omit({ DATABASE_MIGRATION_URL: true });

export type Env = z.infer<typeof envSchema>;
export type RuntimeEnv = z.infer<typeof runtimeEnvSchema>;

/** Validate only when server code needs configuration, keeping static builds credential-free. */
export function validateEnv(
  source: Record<string, string | undefined> = process.env,
): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  return result.data;
}

/** Runtime services never need the migration-owner URL. */
export function validateRuntimeEnv(
  source: Record<string, string | undefined> = process.env,
): RuntimeEnv {
  const result = runtimeEnvSchema.safeParse(source);
  if (result.success) return result.data;
  const issues = result.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid runtime environment configuration: ${issues}`);
}
