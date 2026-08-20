import { afterEach, describe, expect, it } from 'vitest';

import { getStorageProvider, setStorageProvider } from './index';
import { TestStorageProvider } from './test-provider';

describe('TestStorageProvider', () => {
  it('uploads and reads back objects in memory', async () => {
    const storage = new TestStorageProvider();

    const result = await storage.upload({
      key: 'org-1/2026/abc-resume.pdf',
      body: Buffer.from('resume-bytes'),
      contentType: 'application/pdf',
      metadata: { candidateId: 'c-1' },
    });

    expect(result.key).toBe('org-1/2026/abc-resume.pdf');
    expect(result.url).toBeUndefined();
    expect(storage.has('org-1/2026/abc-resume.pdf')).toBe(true);

    const stored = storage.get('org-1/2026/abc-resume.pdf');
    expect(stored?.contentType).toBe('application/pdf');
    expect(stored?.metadata).toEqual({ candidateId: 'c-1' });
    expect(stored?.body.toString()).toBe('resume-bytes');
  });

  it('generates a signed url containing the encoded key and expiry', async () => {
    const storage = new TestStorageProvider();
    await storage.upload({
      key: 'org-1/file with spaces.pdf',
      body: Buffer.from('x'),
      contentType: 'application/pdf',
    });

    const url = await storage.getSignedUrl('org-1/file with spaces.pdf', 60);

    expect(url).toContain('expires=60');
    expect(url).toContain('org-1%2Ffile%20with%20spaces.pdf');
  });

  it('uses a default expiry when none is provided', async () => {
    const storage = new TestStorageProvider();
    await storage.upload({
      key: 'k',
      body: Buffer.from('x'),
      contentType: 'text/plain',
    });

    const url = await storage.getSignedUrl('k');

    expect(url).toContain('expires=900');
  });

  it('throws when generating a url for an unknown key', async () => {
    const storage = new TestStorageProvider();

    await expect(storage.getSignedUrl('missing')).rejects.toThrow(
      'no object found',
    );
  });

  it('clears stored objects', async () => {
    const storage = new TestStorageProvider();
    await storage.upload({
      key: 'k',
      body: Buffer.from('x'),
      contentType: 'text/plain',
    });

    storage.clear();

    expect(storage.has('k')).toBe(false);
  });
});

describe('storage provider singleton', () => {
  afterEach(() => setStorageProvider(null));

  it('returns an injected provider via getStorageProvider', async () => {
    const test = new TestStorageProvider();
    setStorageProvider(test);

    expect(getStorageProvider()).toBe(test);

    await getStorageProvider().upload({
      key: 'singleton/resume.pdf',
      body: Buffer.from('bytes'),
      contentType: 'application/pdf',
    });

    expect(test.has('singleton/resume.pdf')).toBe(true);
  });
});
