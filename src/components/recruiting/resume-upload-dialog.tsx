'use client';

import { CheckCircle2, FileText, Loader2, Upload, X } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';

import { parseCandidate } from '@/app/app/[orgSlug]/candidates/actions';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/components/ui/cn';

const ACCEPT_ATTR = '.pdf,.doc,.docx';
const ACCEPTED_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

type FileStatus = 'pending' | 'uploading' | 'parsing' | 'complete' | 'error';

type UploadEntry = {
  id: string;
  file: File;
  status: FileStatus;
  error?: string;
};

type UploadResponse = {
  ok: boolean;
  candidateId?: string;
  message?: string;
};

/** Accept by MIME type, falling back to extension for empty browser MIME values. */
function isAccepted(file: File): boolean {
  if (ACCEPTED_TYPES.has(file.type)) return true;
  const dot = file.name.lastIndexOf('.');
  const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
  return ext === 'pdf' || ext === 'doc' || ext === 'docx';
}

const STATUS_LABEL: Record<FileStatus, string> = {
  pending: 'Waiting',
  uploading: 'Uploading…',
  parsing: 'Parsing resume…',
  complete: 'Complete',
  error: '',
};

/**
 * Resume upload dialog. A drag-and-drop zone (dashed border, upload icon, browse
 * fallback) accepts multiple PDF/DOC/DOCX files. Each file is uploaded to
 * `POST /api/upload/resume` (which stores the file and creates a `Candidate`),
 * then the `parseCandidate` server action is triggered to extract the profile.
 * Per-file progress is shown (Uploading → Parsing → Complete); on full success
 * the dialog closes and reports the uploaded count.
 */
export function ResumeUploadDialog({ onUploaded }: { onUploaded?: () => void }) {
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);

  const reset = useCallback(() => {
    setEntries([]);
    setDragging(false);
    dragCounter.current = 0;
  }, []);

  function addFiles(files: FileList | File[]) {
    const next: UploadEntry[] = Array.from(files).map((file) => {
      if (!isAccepted(file)) {
        return {
          id: crypto.randomUUID(),
          file,
          status: 'error',
          error: 'Only PDF, DOC, and DOCX files are accepted.',
        };
      }
      if (file.size > MAX_SIZE_BYTES) {
        return {
          id: crypto.randomUUID(),
          file,
          status: 'error',
          error: 'File must be under 10MB.',
        };
      }
      return { id: crypto.randomUUID(), file, status: 'pending' };
    });
    setEntries((prev) => [...prev, ...next]);
  }

  function handleDragEnter(event: React.DragEvent) {
    event.preventDefault();
    dragCounter.current += 1;
    setDragging(true);
  }

  function handleDragLeave(event: React.DragEvent) {
    event.preventDefault();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setDragging(false);
    }
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    dragCounter.current = 0;
    setDragging(false);
    if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
  }

  function removeEntry(id: string) {
    setEntries((prev) => prev.filter((entry) => entry.id !== id));
  }

  async function processEntries() {
    const queue = entries;
    if (queue.length === 0) return;
    setBusy(true);

    let completed = 0;
    let failed = 0;

    // Process sequentially to respect the upload rate limit.
    for (const entry of queue) {
      if (entry.status === 'error') {
        failed += 1;
        continue;
      }
      if (entry.status === 'complete') {
        completed += 1;
        continue;
      }

      setEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? { ...e, status: 'uploading' } : e)),
      );

      const form = new FormData();
      form.append('file', entry.file);
      let candidateId: string | undefined;
      try {
        const response = await fetch('/api/upload/resume', {
          method: 'POST',
          body: form,
        });
        const json = (await response.json()) as UploadResponse;
        if (!response.ok || !json.ok || !json.candidateId) {
          throw new Error(json.message ?? 'Upload failed.');
        }
        candidateId = json.candidateId;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Upload failed.';
        setEntries((prev) =>
          prev.map((e) =>
            e.id === entry.id ? { ...e, status: 'error', error: message } : e,
          ),
        );
        failed += 1;
        continue;
      }

      setEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? { ...e, status: 'parsing' } : e)),
      );
      const result = await parseCandidate(candidateId);
      if (result.ok) {
        setEntries((prev) =>
          prev.map((e) => (e.id === entry.id ? { ...e, status: 'complete' } : e)),
        );
        completed += 1;
      } else {
        setEntries((prev) =>
          prev.map((e) =>
            e.id === entry.id
              ? { ...e, status: 'error', error: result.message }
              : e,
          ),
        );
        failed += 1;
      }
    }

    setBusy(false);

    if (completed > 0 && failed === 0) {
      notify(`${completed} resume${completed === 1 ? '' : 's'} uploaded and parsed`);
      onUploaded?.();
      setOpen(false);
      reset();
    } else if (completed > 0 && failed > 0) {
      notify(`${completed} uploaded · ${failed} failed`, 'danger');
      onUploaded?.();
    } else {
      notify(failed > 0 ? 'No resumes were uploaded' : 'Nothing to upload', 'danger');
    }
  }

  const pendingCount = entries.filter(
    (entry) => entry.status === 'pending',
  ).length;
  const hasProcessable = entries.some(
    (entry) => entry.status === 'pending' || entry.status === 'uploading' || entry.status === 'parsing',
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          <Upload className="size-4" aria-hidden="true" />
          Upload Resumes
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Upload resumes</DialogTitle>
        <DialogDescription>
          Drop multiple PDF, DOC, or DOCX resumes. Each is stored and parsed into a candidate profile.
        </DialogDescription>

        <div
          role="button"
          tabIndex={0}
          aria-label="Drop resumes here or browse files"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragEnter={handleDragEnter}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            'mt-4 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
            dragging ? 'border-brand bg-brand-soft' : 'border-line bg-background',
          )}
        >
          <span
            className={cn(
              'grid size-10 place-items-center rounded-xl',
              dragging ? 'bg-brand text-white' : 'bg-brand-soft text-brand',
            )}
          >
            <Upload className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-foreground">
              Drop resumes here or browse files
            </p>
            <p className="mt-1 text-xs text-muted">
              PDF, DOC, or DOCX · up to 10MB each
            </p>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT_ATTR}
            className="hidden"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </div>

        {entries.length > 0 ? (
          <ul className="mt-4 max-h-64 space-y-2 overflow-y-auto" aria-label="Selected resumes">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center gap-3 rounded-lg border px-3 py-2"
              >
                <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {entry.file.name}
                  </p>
                  {entry.status === 'error' && entry.error ? (
                    <p className="truncate text-xs text-danger">{entry.error}</p>
                  ) : (
                    <p className="text-xs text-muted">{STATUS_LABEL[entry.status]}</p>
                  )}
                </div>
                {entry.status === 'uploading' || entry.status === 'parsing' ? (
                  <Loader2 className="size-4 shrink-0 animate-spin text-muted" aria-hidden="true" />
                ) : entry.status === 'complete' ? (
                  <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
                ) : entry.status === 'error' ? (
                  <X className="size-4 shrink-0 text-danger" aria-hidden="true" />
                ) : null}
                {!busy ? (
                  <button
                    type="button"
                    onClick={() => removeEntry(entry.id)}
                    className="rounded p-0.5 text-faint hover:text-foreground"
                    aria-label={`Remove ${entry.file.name}`}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-6 flex items-center justify-between gap-3">
          <p className="text-xs text-muted">
            {pendingCount > 0 ? `${pendingCount} file${pendingCount === 1 ? '' : 's'} ready` : ''}
          </p>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setOpen(false);
                reset();
              }}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={processEntries}
              disabled={busy || !hasProcessable}
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Processing…
                </>
              ) : (
                <>
                  <Upload className="size-4" aria-hidden="true" />
                  {pendingCount > 0
                    ? `Upload ${pendingCount} file${pendingCount === 1 ? '' : 's'}`
                    : 'Upload'}
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
