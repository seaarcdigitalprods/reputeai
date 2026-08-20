import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { validateRuntimeEnv } from '@/env';

import type { StorageProvider, UploadParams, UploadResult } from './types';

type StorageProviderConfig = {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Custom endpoint (e.g. a local MinIO server). Enables path-style addressing. */
  endpoint?: string;
};

/**
 * S3 / MinIO-compatible {@link StorageProvider} backed by `@aws-sdk/client-s3`.
 * When `endpoint` is configured (local MinIO), path-style addressing is used.
 */
export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: StorageProviderConfig) {
    this.client = new S3Client({
      region: config.region,
      credentials:
        config.accessKeyId && config.secretAccessKey
          ? {
              accessKeyId: config.accessKeyId,
              secretAccessKey: config.secretAccessKey,
            }
          : undefined,
      ...(config.endpoint
        ? { endpoint: config.endpoint, forcePathStyle: true }
        : {}),
    });
    this.bucket = config.bucket;
  }

  async upload(params: UploadParams): Promise<UploadResult> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: params.key,
        Body: params.body,
        ContentType: params.contentType,
        Metadata: params.metadata,
      }),
    );
    return { key: params.key };
  }

  async getSignedUrl(key: string, expiresInSeconds = 900): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: expiresInSeconds },
    );
  }
}

/** Construct a {@link StorageProvider} from explicit configuration. */
export function createStorageProvider(
  config: StorageProviderConfig,
): StorageProvider {
  return new S3StorageProvider(config);
}

let provider: StorageProvider | null = null;

/**
 * Lazily construct and cache the process-wide {@link StorageProvider} from the
 * `AWS_*` / `S3_ENDPOINT` environment variables.
 */
export function getStorageProvider(): StorageProvider {
  if (!provider) {
    const env = validateRuntimeEnv();
    provider = createStorageProvider({
      region: env.AWS_REGION,
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      bucket: env.AWS_S3_BUCKET,
      endpoint: env.S3_ENDPOINT || undefined,
    });
  }
  return provider;
}

/**
 * Test-only injection point. Pass a mock {@link StorageProvider} (e.g.
 * {@link TestStorageProvider}) to bypass real storage calls, or `null` to reset
 * to lazy construction.
 */
export function setStorageProvider(mock: StorageProvider | null): void {
  provider = mock;
}
