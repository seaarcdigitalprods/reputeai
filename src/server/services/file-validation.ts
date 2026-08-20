/**
 * Resume upload boundary validation.
 *
 * Runs before a resume is read into a buffer and handed to
 * `extractResumeText`, so that unsupported types and oversized uploads are
 * rejected with a clear, user-facing message rather than a downstream parse
 * failure. The result is a discriminated union so callers branch on `ok`
 * without try/catch — matching the {@link AuthServiceResult} convention.
 */

/** MIME types accepted for resume uploads. */
export const ALLOWED_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

/** Maximum accepted resume size (10MB). */
export const MAX_SIZE_BYTES = 10 * 1024 * 1024;

export type ResumeFileValidationResult = { ok: true } | { ok: false; error: string };

/**
 * Validate an uploaded resume {@link File}. Rejects unsupported MIME types and
 * files larger than {@link MAX_SIZE_BYTES}.
 */
export function validateResumeFile(file: File): ResumeFileValidationResult {
  if (!ALLOWED_TYPES.includes(file.type as (typeof ALLOWED_TYPES)[number])) {
    return {
      ok: false,
      error: 'Only PDF, DOC, and DOCX files are accepted.',
    };
  }
  if (file.size > MAX_SIZE_BYTES) {
    return { ok: false, error: 'File must be under 10MB.' };
  }
  return { ok: true };
}
