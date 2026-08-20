'use client';

import {
  Check,
  Download,
  FileText,
  ListPlus,
  MessageSquarePlus,
  X,
} from 'lucide-react';
import { useTransition } from 'react';
import { useState } from 'react';

import {
  addCandidateNote,
  addToShortlist,
  createShortlist,
  getResumeDownloadUrl,
  listJobShortlists,
  updateCandidateStatus,
  type JobShortlistSummary,
} from '@/app/app/[orgSlug]/candidates/actions';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import {
  candidateStatusLabel,
  candidateStatusVariant,
} from '@/components/recruiting/candidate-format';

type CandidateActionsProps = {
  candidateId: string;
  jobId: string | null;
  status: string;
  resumeFilename: string | null;
  canWrite: boolean;
};

/** Right-rail actions panel: review status, shortlist management, notes, download. */
export function CandidateActions({
  candidateId,
  jobId,
  status,
  resumeFilename,
  canWrite,
}: CandidateActionsProps) {
  const { notify } = useToast();
  const [isPending, startTransition] = useTransition();

  function markReviewed() {
    startTransition(async () => {
      const result = await updateCandidateStatus(candidateId, 'REVIEWED');
      if (!result.ok) {
        notify(result.message, 'danger');
        return;
      }
      notify('Marked as reviewed');
    });
  }

  function removeShortlist() {
    startTransition(async () => {
      const result = await updateCandidateStatus(candidateId, 'REVIEWED');
      if (!result.ok) {
        notify(result.message, 'danger');
        return;
      }
      notify('Removed from shortlist');
    });
  }

  function downloadResume() {
    startTransition(async () => {
      const result = await getResumeDownloadUrl(candidateId);
      if (!result.ok) {
        notify(result.message, 'danger');
        return;
      }
      window.open(result.data.url, '_blank', 'noopener,noreferrer');
    });
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
        <h2 className="font-bold">Actions</h2>
        <Badge variant={candidateStatusVariant(status)}>{candidateStatusLabel(status)}</Badge>
      </div>
      <div className="flex flex-col gap-2.5 p-5">
        {canWrite ? (
          <>
            <Button onClick={markReviewed} disabled={isPending || status === 'REVIEWED'}>
              <Check className="size-4" aria-hidden="true" />
              {status === 'REVIEWED' ? 'Reviewed' : 'Mark as Reviewed'}
            </Button>

            <ShortlistButton
              candidateId={candidateId}
              jobId={jobId}
              disabled={isPending}
              onResult={(message, ok) => notify(message, ok ? 'success' : 'danger')}
            />

            {status === 'SHORTLISTED' ? (
              <Button variant="ghost" onClick={removeShortlist} disabled={isPending}>
                <X className="size-4" aria-hidden="true" />
                Remove from shortlist
              </Button>
            ) : null}

            <NoteForm
              candidateId={candidateId}
              disabled={isPending}
              onResult={(message, ok) => notify(message, ok ? 'success' : 'danger')}
            />

            <hr className="my-1 border-line" />
          </>
        ) : null}

        <Button variant="secondary" onClick={downloadResume} disabled={isPending}>
          <Download className="size-4" aria-hidden="true" />
          Download resume
        </Button>
        {resumeFilename ? (
          <p className="flex items-center gap-1.5 text-xs text-faint">
            <FileText className="size-3" aria-hidden="true" />
            {resumeFilename}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Shortlist dialog                                                           */
/* -------------------------------------------------------------------------- */

function ShortlistButton({
  candidateId,
  jobId,
  disabled,
  onResult,
}: {
  candidateId: string;
  jobId: string | null;
  disabled: boolean;
  onResult: (message: string, ok: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [shortlists, setShortlists] = useState<JobShortlistSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createName, setCreateName] = useState('');
  const [mode, setMode] = useState<'existing' | 'new'>('existing');

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setCreateName('');
      return;
    }
    if (!jobId) return;
    setLoading(true);
    listJobShortlists(jobId)
      .then((result) => {
        if (!result.ok) {
          onResult(result.message, false);
          setOpen(false);
          return;
        }
        setShortlists(result.data);
        setMode(result.data.length > 0 ? 'existing' : 'new');
        setSelectedId(result.data[0]?.id ?? null);
      })
      .catch(() => {
        onResult('Failed to load shortlists.', false);
      })
      .finally(() => setLoading(false));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!jobId) {
      onResult('No job match to attach a shortlist to.', false);
      return;
    }
    const name = createName.trim();
    if (mode === 'new' && name.length < 2) {
      onResult('Shortlist name must be at least 2 characters.', false);
      return;
    }
    if (mode === 'existing' && !selectedId) {
      onResult('Select a shortlist or create a new one.', false);
      return;
    }

    startTransition(async () => {
      if (mode === 'new') {
        const created = await createShortlist(jobId, name, [candidateId]);
        if (!created.ok) {
          onResult(created.message, false);
          return;
        }
        onResult(`Added to new shortlist “${name}”`, true);
      } else if (selectedId) {
        const added = await addToShortlist(selectedId, candidateId);
        if (!added.ok) {
          onResult(added.message, false);
          return;
        }
        onResult('Added to shortlist', true);
      }
      setOpen(false);
      setCreateName('');
    });
  }

  const trigger = (
    <Button variant="secondary" disabled={disabled}>
      <ListPlus className="size-4" aria-hidden="true" />
      Add to Shortlist
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogTitle>Add to shortlist</DialogTitle>
        <DialogDescription>
          Add this candidate to an existing shortlist for the job, or create a new one.
        </DialogDescription>

        {!jobId ? (
          <p className="mt-4 text-sm text-muted">
            This candidate has no job match yet, so there is no job to attach a shortlist to.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
            {loading ? (
              <p className="text-sm text-muted">Loading shortlists…</p>
            ) : (
              <>
                {shortlists.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-3">
                      <Label className="flex items-center gap-2 text-sm font-medium">
                        <input
                          type="radio"
                          name="mode"
                          checked={mode === 'existing'}
                          onChange={() => setMode('existing')}
                        />
                        Existing shortlist
                      </Label>
                      <Label className="flex items-center gap-2 text-sm font-medium">
                        <input
                          type="radio"
                          name="mode"
                          checked={mode === 'new'}
                          onChange={() => setMode('new')}
                        />
                        Create new
                      </Label>
                    </div>

                    {mode === 'existing' ? (
                      <Select
                        value={selectedId ?? ''}
                        onChange={(event) => setSelectedId(event.target.value || null)}
                      >
                        {shortlists.map((shortlist) => (
                          <option key={shortlist.id} value={shortlist.id}>
                            {shortlist.name} ({shortlist.candidateCount})
                          </option>
                        ))}
                      </Select>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm text-muted">No shortlists yet for this job.</p>
                )}

                {mode === 'new' ? (
                  <div>
                    <Label htmlFor="shortlist-name">New shortlist name</Label>
                    <Input
                      id="shortlist-name"
                      value={createName}
                      onChange={(event) => setCreateName(event.target.value)}
                      placeholder="e.g. Strong backend finalists"
                      minLength={2}
                      maxLength={120}
                      autoFocus
                    />
                  </div>
                ) : null}

                <div className="flex justify-end gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setOpen(false)}
                    disabled={isPending}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isPending}>
                    {isPending ? 'Adding…' : 'Add to shortlist'}
                  </Button>
                </div>
              </>
            )}
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Inline note form                                                           */
/* -------------------------------------------------------------------------- */

function NoteForm({
  candidateId,
  disabled,
  onResult,
}: {
  candidateId: string;
  disabled: boolean;
  onResult: (message: string, ok: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = body.trim();
    if (trimmed.length < 1) {
      onResult('Note cannot be empty.', false);
      return;
    }
    startTransition(async () => {
      const result = await addCandidateNote(candidateId, trimmed);
      if (!result.ok) {
        onResult(result.message, false);
        return;
      }
      onResult('Note added', true);
      setBody('');
      setOpen(false);
    });
  }

  if (!open) {
    return (
      <Button variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>
        <MessageSquarePlus className="size-4" aria-hidden="true" />
        Add Note
      </Button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <Textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Add a screening note…"
        rows={3}
        maxLength={5_000}
        autoFocus
      />
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setOpen(false);
            setBody('');
          }}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={isPending || body.trim().length === 0}>
          {isPending ? 'Saving…' : 'Save note'}
        </Button>
      </div>
    </form>
  );
}
