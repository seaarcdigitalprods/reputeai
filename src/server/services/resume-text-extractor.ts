import { PDFParse } from 'pdf-parse';
import { extractRawText } from 'mammoth';

const PDF_TYPE = 'application/pdf';
const DOC_TYPE = 'application/msword';
const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Minimum viable text length for the crude DOC fallback. */
const DOC_FALLBACK_MIN_LENGTH = 20;

/**
 * Thrown when resume text cannot be extracted from a file. Carries the
 * original `fileType` and, where applicable, the underlying cause.
 */
export class ResumeExtractionError extends Error {
  readonly fileType: string;

  constructor(message: string, fileType: string, cause?: unknown) {
    super(message);
    this.name = 'ResumeExtractionError';
    this.fileType = fileType;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

/**
 * Extract raw text from a resume file buffer.
 *
 * Supports PDF (via pdf-parse) and DOCX (via mammoth). DOC files receive a
 * best-effort printable-text scan and fail gracefully when no usable text is
 * found. Any other / text-based content is decoded as UTF-8.
 *
 * @throws {ResumeExtractionError} when no text can be extracted.
 */
export async function extractResumeText(
  fileBuffer: Buffer,
  fileType: string,
): Promise<string> {
  const normalized = fileType.trim().toLowerCase();

  try {
    if (normalized === PDF_TYPE || normalized === 'pdf') {
      return await extractFromPdf(fileBuffer);
    }
    if (normalized === DOCX_TYPE || normalized === 'docx') {
      return await extractFromDocx(fileBuffer);
    }
    if (normalized === DOC_TYPE || normalized === 'doc') {
      return await extractFromDoc(fileBuffer);
    }
    // Unknown or text-based content: decode directly as UTF-8.
    return decodePlainText(fileBuffer, fileType);
  } catch (error) {
    if (error instanceof ResumeExtractionError) {
      throw error;
    }
    throw new ResumeExtractionError(
      `Failed to extract text from file of type "${fileType}".`,
      fileType,
      error,
    );
  }
}

async function extractFromPdf(fileBuffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(fileBuffer) });
  try {
    const result = await parser.getText();
    const text = (result.text ?? '').trim();
    if (!text) {
      throw new ResumeExtractionError(
        'No extractable text found in PDF. It may be a scanned image.',
        PDF_TYPE,
      );
    }
    return text;
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

async function extractFromDocx(fileBuffer: Buffer): Promise<string> {
  const result = await extractRawText({ buffer: fileBuffer });
  const text = (result.value ?? '').trim();
  if (!text) {
    throw new ResumeExtractionError('No extractable text found in DOCX file.', DOCX_TYPE);
  }
  return text;
}

/**
 * Best-effort DOC extraction. The legacy binary format is not parsed here;
 * instead printable text runs are scraped from the buffer. When the result is
 * too sparse we fail gracefully with a clear, actionable error.
 */
async function extractFromDoc(fileBuffer: Buffer): Promise<string> {
  const text = extractPrintableStrings(fileBuffer);
  if (text.length < DOC_FALLBACK_MIN_LENGTH) {
    throw new ResumeExtractionError(
      'DOC files are not fully supported and no text could be extracted. Please convert the resume to DOCX or PDF.',
      DOC_TYPE,
    );
  }
  return text;
}

function decodePlainText(fileBuffer: Buffer, fileType: string): string {
  const text = fileBuffer.toString('utf-8').trim();
  if (!text) {
    throw new ResumeExtractionError('File appears to be empty.', fileType);
  }
  return text;
}

/**
 * Scrape runs of printable ASCII (>= 3 chars after trimming) from a binary
 * buffer and join them with single spaces. Used only as the DOC fallback.
 */
function extractPrintableStrings(fileBuffer: Buffer): string {
  const tokens: string[] = [];
  let start = -1;

  const flush = (end: number) => {
    if (start === -1) return;
    const chunk = fileBuffer.subarray(start, end).toString('latin1').trim();
    if (chunk.length >= 3) tokens.push(chunk);
    start = -1;
  };

  for (let i = 0; i < fileBuffer.length; i++) {
    const byte = fileBuffer[i];
    const printable =
      (byte >= 0x20 && byte <= 0x7e) || byte === 0x09 || byte === 0x0a || byte === 0x0d;
    if (printable) {
      if (start === -1) start = i;
    } else {
      flush(i);
    }
  }
  flush(fileBuffer.length);

  return tokens.join(' ').replace(/\s+/g, ' ').trim();
}
