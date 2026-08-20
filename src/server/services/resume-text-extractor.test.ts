import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  ResumeExtractionError,
  extractResumeText,
} from '@/server/services/resume-text-extractor';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(here, 'fixtures');

const readFixture = (name: string): Buffer => readFileSync(path.join(fixturesDir, name));

const PDF_TYPE = 'application/pdf';
const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const DOC_TYPE = 'application/msword';

describe('extractResumeText', () => {
  it('extracts text from a PDF resume', async () => {
    const text = await extractResumeText(readFixture('sample-resume.pdf'), PDF_TYPE);

    expect(text).toContain('Jane Developer');
    expect(text).toContain('jane.developer@example.com');
    expect(text).toContain('React');
  });

  it('extracts text from a DOCX resume', async () => {
    const text = await extractResumeText(readFixture('sample-resume.docx'), DOCX_TYPE);

    expect(text).toContain('Jane Developer');
    expect(text).toContain('Node.js');
    expect(text).toContain('Senior Software Engineer');
  });

  it('extracts text from a plain-text file via the fallback path', async () => {
    const text = await extractResumeText(readFixture('sample-resume.txt'), 'text/plain');

    expect(text).toContain('Jane Developer');
    expect(text).toContain('PostgreSQL');
  });

  it('accepts short type aliases like "pdf" and "docx"', async () => {
    const pdfText = await extractResumeText(readFixture('sample-resume.pdf'), 'pdf');
    const docxText = await extractResumeText(readFixture('sample-resume.docx'), 'docx');

    expect(pdfText).toContain('Jane Developer');
    expect(docxText).toContain('Jane Developer');
  });

  it('is case-insensitive for the file type', async () => {
    const text = await extractResumeText(
      readFixture('sample-resume.pdf'),
      'APPLICATION/PDF',
    );

    expect(text).toContain('Jane Developer');
  });

  it('throws ResumeExtractionError for a DOC buffer with no usable text', async () => {
    const garbage = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x00, 0x00, 0x00]);

    await expect(extractResumeText(garbage, DOC_TYPE)).rejects.toMatchObject({
      name: 'ResumeExtractionError',
      fileType: DOC_TYPE,
    });
  });

  it('throws ResumeExtractionError for an empty buffer', async () => {
    await expect(extractResumeText(Buffer.alloc(0), 'text/plain')).rejects.toBeInstanceOf(
      ResumeExtractionError,
    );
  });

  it('wraps unexpected extraction errors in ResumeExtractionError', async () => {
    // A buffer that is not a valid PDF forces pdf-parse to throw.
    await expect(
      extractResumeText(Buffer.from('not a pdf'), PDF_TYPE),
    ).rejects.toMatchObject({
      name: 'ResumeExtractionError',
      fileType: PDF_TYPE,
    });
  });

  it('exposes ResumeExtractionError on the module', () => {
    expect(ResumeExtractionError).toBeInstanceOf(Function);
  });
});
