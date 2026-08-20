/**
 * File storage provider abstraction.
 *
 * A thin interface over object storage (S3 / MinIO compatible) so that domain
 * services (resume uploads, signed download URLs) stay decoupled from any
 * specific storage SDK. The real implementation lives in `./index.ts`; tests
 * use `./test-provider.ts`.
 */

export type UploadParams = {
  key: string;
  body: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
};

export type UploadResult = {
  key: string;
  url?: string;
};

export interface StorageProvider {
  upload(params: UploadParams): Promise<UploadResult>;
  getSignedUrl(key: string, expiresInSeconds?: number): Promise<string>;
}
