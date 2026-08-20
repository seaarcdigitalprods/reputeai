import type { StorageProvider, UploadParams, UploadResult } from './types';

type StoredObject = {
  body: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
};

/**
 * In-memory {@link StorageProvider} for unit tests. Stores uploaded objects in a
 * `Map` and synthesizes deterministic signed URLs so no real S3/MinIO calls are
 * made.
 */
export class TestStorageProvider implements StorageProvider {
  private readonly store = new Map<string, StoredObject>();

  async upload(params: UploadParams): Promise<UploadResult> {
    this.store.set(params.key, {
      body: params.body,
      contentType: params.contentType,
      metadata: params.metadata,
    });
    return { key: params.key };
  }

  async getSignedUrl(key: string, expiresInSeconds = 900): Promise<string> {
    if (!this.store.has(key)) {
      throw new Error(`TestStorageProvider: no object found for key "${key}"`);
    }
    return `https://test-storage.local/${encodeURIComponent(key)}?expires=${expiresInSeconds}`;
  }

  /** Whether an object was uploaded under `key`. */
  has(key: string): boolean {
    return this.store.has(key);
  }

  /** The stored object for `key`, if present. */
  get(key: string): StoredObject | undefined {
    return this.store.get(key);
  }

  /** Remove all stored objects. */
  clear(): void {
    this.store.clear();
  }
}
