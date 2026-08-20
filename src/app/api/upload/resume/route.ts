import { randomUUID } from 'node:crypto';

import { NextResponse } from 'next/server';

import { getSessionContext } from '@/lib/auth/session';
import { rateLimit } from '@/lib/auth/request-guard';
import { withTenantRepository } from '@/server/db/tenant-transaction';
import { getStorageProvider } from '@/server/providers/storage';
import {
  MAX_SIZE_BYTES,
  validateResumeFile,
} from '@/server/services/file-validation';

/**
 * POST /api/upload/resume
 *
 * Accepts a multipart form (`file` field) with a single PDF/DOC/DOCX resume,
 * stores it via the storage provider, and creates a tenant-scoped `Candidate`
 * plus `CandidateDocument` record. Parsing is triggered separately (on demand)
 * by the `parseCandidate` server action — this route returns immediately once
 * the file and records are persisted.
 */
export async function POST(request: Request) {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json(
      { ok: false, message: 'Sign in to upload resumes.' },
      { status: 401 },
    );
  }

  if (!rateLimit(request, 'upload-resume', 10, 60_000)) {
    return NextResponse.json(
      { ok: false, message: 'Too many uploads. Please try again shortly.' },
      { status: 429 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, message: 'Expected a multipart form upload.' },
      { status: 400 },
    );
  }

  const field = formData.get('file');
  if (!(field instanceof File)) {
    return NextResponse.json(
      { ok: false, message: 'A resume file is required.' },
      { status: 400 },
    );
  }
  const file = field;

  if (file.size > MAX_SIZE_BYTES) {
    return NextResponse.json(
      { ok: false, message: 'File must be under 10MB.' },
      { status: 413 },
    );
  }

  const validation = validateResumeFile(file);
  if (!validation.ok) {
    return NextResponse.json({ ok: false, message: validation.error }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const key = buildStorageKey(session.organizationId, file.name);

  const storage = getStorageProvider();
  let uploadKey: string;
  try {
    const upload = await storage.upload({
      key,
      body: buffer,
      contentType: file.type,
      metadata: {
        organizationId: session.organizationId,
        userId: session.userId,
        originalFilename: file.name,
      },
    });
    uploadKey = upload.key;
  } catch {
    return NextResponse.json(
      { ok: false, message: 'Failed to store the resume file.' },
      { status: 500 },
    );
  }

  try {
    const { candidateId, documentId } = await withTenantRepository(
      session,
      'candidates:write',
      async ({ db, organizationId }) => {
        const candidate = await db.candidate.create({
          data: {
            organizationId,
            resumeFileKey: uploadKey,
            parseStatus: 'PENDING',
          },
        });
        const document = await db.candidateDocument.create({
          data: {
            organizationId,
            candidateId: candidate.id,
            originalFilename: file.name,
            fileKey: uploadKey,
            fileType: file.type,
            parseStatus: 'PENDING',
          },
        });
        return { candidateId: candidate.id, documentId: document.id };
      },
    );

    return NextResponse.json(
      { ok: true, candidateId, documentId, fileName: file.name },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: 'Failed to record the uploaded resume.' },
      { status: 500 },
    );
  }
}

/**
 * Build a tenant-scoped object key: `{organizationId}/{YYYY-MM-DD}/{uuid}-{sanitized-name}`.
 * The date bucket keeps listing manageable and the UUID guarantees uniqueness.
 */
function buildStorageKey(organizationId: string, filename: string): string {
  const date = new Date().toISOString().slice(0, 10);
  const dotIndex = filename.lastIndexOf('.');
  const base = dotIndex > 0 ? filename.slice(0, dotIndex) : filename;
  const ext = dotIndex > 0 ? filename.slice(dotIndex + 1) : '';
  const sanitized =
    base
      .replace(/[^a-zA-Z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'resume';
  const suffix = ext ? `.${ext.replace(/[^a-zA-Z0-9]+/g, '')}` : '';
  return `${organizationId}/${date}/${randomUUID()}-${sanitized}${suffix}`;
}
