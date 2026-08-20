import { describe, expect, it } from 'vitest';

import {
  ALLOWED_TYPES,
  MAX_SIZE_BYTES,
  validateResumeFile,
} from '@/server/services/file-validation';

const PDF_TYPE = 'application/pdf';
const DOC_TYPE = 'application/msword';
const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Build a File of the given MIME type and byte size (content is zero-filled). */
const file = (type: string, size: number, name = 'resume'): File =>
  new File([new Uint8Array(size)], name, { type });

describe('validateResumeFile', () => {
  it('accepts a PDF within the size limit', () => {
    expect(validateResumeFile(file(PDF_TYPE, 1024, 'resume.pdf'))).toEqual({
      ok: true,
    });
  });

  it('accepts a DOC within the size limit', () => {
    expect(validateResumeFile(file(DOC_TYPE, 1024, 'resume.doc'))).toEqual({
      ok: true,
    });
  });

  it('accepts a DOCX within the size limit', () => {
    expect(validateResumeFile(file(DOCX_TYPE, 1024, 'resume.docx'))).toEqual({
      ok: true,
    });
  });

  it('accepts a file that is exactly at the size limit', () => {
    expect(validateResumeFile(file(PDF_TYPE, MAX_SIZE_BYTES))).toEqual({
      ok: true,
    });
  });

  it('rejects a file exceeding the size limit', () => {
    expect(validateResumeFile(file(PDF_TYPE, MAX_SIZE_BYTES + 1))).toEqual({
      ok: false,
      error: 'File must be under 10MB.',
    });
  });

  it('rejects an unsupported MIME type', () => {
    expect(validateResumeFile(file('text/plain', 1024, 'resume.txt'))).toEqual({
      ok: false,
      error: 'Only PDF, DOC, and DOCX files are accepted.',
    });
  });

  it('rejects an image MIME type', () => {
    expect(validateResumeFile(file('image/png', 1024, 'photo.png'))).toEqual({
      ok: false,
      error: 'Only PDF, DOC, and DOCX files are accepted.',
    });
  });

  it('rejects a file with an empty MIME type', () => {
    expect(validateResumeFile(file('', 1024, 'resume'))).toEqual({
      ok: false,
      error: 'Only PDF, DOC, and DOCX files are accepted.',
    });
  });

  it('checks the type before the size', () => {
    // Oversized but also unsupported: the type error wins.
    expect(validateResumeFile(file('text/plain', MAX_SIZE_BYTES + 1))).toEqual({
      ok: false,
      error: 'Only PDF, DOC, and DOCX files are accepted.',
    });
  });

  it('exposes the allowed types and size limit for reuse', () => {
    expect(ALLOWED_TYPES).toEqual([PDF_TYPE, DOC_TYPE, DOCX_TYPE]);
    expect(MAX_SIZE_BYTES).toBe(10 * 1024 * 1024);
  });
});
