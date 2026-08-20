import { describe, expect, it } from 'vitest';

import { validateEnv } from '@/env';

const validEnvironment = {
  DATABASE_URL: 'postgresql://app:password@localhost:5432/reputeai',
  DATABASE_MIGRATION_URL: 'postgresql://owner:password@localhost:5432/reputeai',
  AUTH_DATABASE_URL: 'postgresql://identity:password@localhost:5432/reputeai',
  AUTH_SECRET: 'a-very-long-test-secret-that-has-more-than-32-characters',
  AUTH_URL: 'http://localhost:3000',
  DEMO_MODE: 'true',
};

describe('validateEnv', () => {
  it('applies safe database and transaction defaults', () => {
    expect(validateEnv(validEnvironment)).toMatchObject({
      DATABASE_POOL_SIZE: 5,
      TENANT_TX_MAX_WAIT_MS: 5_000,
      TENANT_TX_TIMEOUT_MS: 10_000,
      DEMO_MODE: true,
    });
  });

  it('rejects an unsafe configuration', () => {
    expect(() => validateEnv({ ...validEnvironment, AUTH_SECRET: 'too-short' })).toThrow(
      'Invalid environment configuration',
    );
  });
});

describe('optional AI configuration', () => {
  it('applies sensible defaults when AI vars are absent', () => {
    expect(validateEnv(validEnvironment)).toMatchObject({
      AI_API_KEY: '',
      OPENAI_API_KEY: '',
      AI_BASE_URL: 'https://api.openai.com/v1',
      AI_MODEL: 'gpt-4o',
    });
  });

  it('accepts provided AI values', () => {
    expect(
      validateEnv({
        ...validEnvironment,
        AI_API_KEY: 'sk-test',
        OPENAI_API_KEY: 'sk-openai',
        AI_BASE_URL: 'https://api.example.com/v1',
        AI_MODEL: 'gpt-4o-mini',
      }),
    ).toMatchObject({
      AI_API_KEY: 'sk-test',
      OPENAI_API_KEY: 'sk-openai',
      AI_BASE_URL: 'https://api.example.com/v1',
      AI_MODEL: 'gpt-4o-mini',
    });
  });
});

describe('optional storage configuration', () => {
  it('applies sensible defaults when storage vars are absent', () => {
    expect(validateEnv(validEnvironment)).toMatchObject({
      AWS_REGION: 'us-east-1',
      AWS_ACCESS_KEY_ID: '',
      AWS_SECRET_ACCESS_KEY: '',
      AWS_S3_BUCKET: 'reputeai-resumes',
      S3_ENDPOINT: '',
    });
  });

  it('accepts provided storage values', () => {
    expect(
      validateEnv({
        ...validEnvironment,
        AWS_REGION: 'eu-west-1',
        AWS_ACCESS_KEY_ID: 'minioadmin',
        AWS_SECRET_ACCESS_KEY: 'minioadmin',
        AWS_S3_BUCKET: 'my-bucket',
        S3_ENDPOINT: 'http://localhost:9000',
      }),
    ).toMatchObject({
      AWS_REGION: 'eu-west-1',
      AWS_ACCESS_KEY_ID: 'minioadmin',
      AWS_SECRET_ACCESS_KEY: 'minioadmin',
      AWS_S3_BUCKET: 'my-bucket',
      S3_ENDPOINT: 'http://localhost:9000',
    });
  });
});
