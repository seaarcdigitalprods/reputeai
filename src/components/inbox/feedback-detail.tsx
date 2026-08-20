'use client';

import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  addNoteAction,
  approveDraftAction,
  assignFeedbackAction,
  generateDraftAction,
  publishDemoResponseAction,
  saveDraftAction,
  setStatusAction,
} from '@/app/app/[orgSlug]/inbox/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { enumLabel, shortDate, stars, statuses, toneFor } from './feedback-utils';

type Draft = {
  id: string;
  text: string;
  variant: 'PROFESSIONAL' | 'FRIENDLY' | 'SHORT';
  revision: number;
  safetyFlags: string[];
  acknowledgedAt: string | Date | null;
};
type Props = {
  orgSlug: string;
  detail: {
    feedback: {
      id: string;
      authorName: string | null;
      authorAvatarUrl: string | null;
      body: string | null;
      rating: number | null;
      source: string;
      type: string;
      permalink: string | null;
      parentExternalId: string | null;
      threadExternalId: string | null;
      publishedAt: string | Date;
      status: (typeof statuses)[number];
      urgency: string;
      assigneeMembershipId: string | null;
      version: number;
    };
    location: { name: string } | null;
    analysis: {
      id: string;
      sentimentScore: number;
      sentimentLevel: string;
      topics: string[];
      employeeMentions: string[];
      safetyFlags: string[];
      createdAt: string | Date;
    }[];
    notes: { id: string; body: string; createdAt: string | Date }[];
    assignments: {
      id: string;
      assignedMembershipId: string | null;
      createdAt: string | Date;
    }[];
    drafts: Draft[];
    responses: {
      id: string;
      status: string;
      publishedAt: string | Date | null;
      error: string | null;
      externalResponseId: string | null;
    }[];
    alerts: { id: string; title: string; severity: string; status: string }[];
    auditEvents: {
      id: string;
      action: string;
      metadata: unknown;
      createdAt: string | Date;
    }[];
    requireResponseApproval: boolean;
  };
  memberships: { id: string; role: string }[];
  role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'RESPONDER' | 'VIEWER';
};

export function FeedbackDetail({ orgSlug, detail, memberships, role }: Props) {
  const router = useRouter();
  const { notify } = useToast();
  const [isPending, startTransition] = useTransition();
  const [version, setVersion] = useState(detail.feedback.version);
  const [draft, setDraft] = useState<Draft | null>(detail.drafts[0] ?? null);
  const [text, setText] = useState(detail.drafts[0]?.text ?? '');
  const [acknowledged, setAcknowledged] = useState(
    Boolean(detail.drafts[0]?.acknowledgedAt),
  );
  const [note, setNote] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const analysis = detail.analysis[0];
  const safetyFlags = draft?.safetyFlags ?? analysis?.safetyFlags ?? [];
  const canDraft = role !== 'VIEWER';
  const canAssign = ['OWNER', 'ADMIN', 'MANAGER'].includes(role);
  const canApprove = ['OWNER', 'ADMIN', 'MANAGER'].includes(role);
  const canPublish =
    ['OWNER', 'ADMIN', 'MANAGER'].includes(role) ||
    (!detail.requireResponseApproval && role === 'RESPONDER');
  const run = (
    work: () => Promise<{
      ok: boolean;
      message: string;
      version?: number;
      draft?: { id: string; text: string; variant: string; safetyFlags: string[] };
    }>,
  ) =>
    startTransition(async () => {
      const result = await work();
      notify(result.message, result.ok ? 'success' : 'danger');
      if (!result.ok) return;
      if (result.version !== undefined) setVersion(result.version);
      if (result.draft) {
        const next = {
          ...result.draft,
          variant: result.draft.variant as Draft['variant'],
          revision: (draft?.revision ?? 0) + 1,
          acknowledgedAt: null,
        };
        setDraft(next);
        setText(next.text);
        setAcknowledged(false);
      }
      router.refresh();
    });
  const generate = (variant: Draft['variant']) =>
    run(() =>
      generateDraftAction({
        orgSlug,
        feedbackId: detail.feedback.id,
        expectedVersion: version,
        variant,
      }),
    );
  const transform = (kind: 'SHORTEN' | 'FRIENDLIER' | 'PROFESSIONAL' | 'ADD_EMPATHY') => {
    let next = text;
    if (kind === 'SHORTEN')
      next = text
        .split(/(?<=[.!?])\s+/u)
        .slice(0, 2)
        .join(' ');
    if (kind === 'FRIENDLIER') next = `Thank you for sharing this. ${text}`;
    if (kind === 'PROFESSIONAL')
      next = text.replace(/Thanks/giu, 'Thank you').replace(/sorry/giu, 'apologize');
    if (kind === 'ADD_EMPATHY')
      next = `We understand how frustrating this can be. ${text}`;
    setText(next);
    run(() =>
      saveDraftAction({
        orgSlug,
        feedbackId: detail.feedback.id,
        text: next,
        variant: draft?.variant ?? 'PROFESSIONAL',
        transform: kind,
      }),
    );
  };
  const currentAssignee = memberships.find(
    (member) => member.id === detail.feedback.assigneeMembershipId,
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={`/app/${orgSlug}/inbox`}
            className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            Inbox
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">
              {detail.feedback.authorName ?? 'Unknown customer'}
            </h1>
            <Badge variant={toneFor(detail.feedback.status)}>
              {enumLabel(detail.feedback.status)}
            </Badge>
            {detail.feedback.urgency !== 'NONE' && (
              <Badge variant={toneFor(detail.feedback.urgency)}>
                {enumLabel(detail.feedback.urgency)}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-muted">
            {enumLabel(detail.feedback.source)} {enumLabel(detail.feedback.type)} ·{' '}
            {shortDate(detail.feedback.publishedAt)} ·{' '}
            {detail.location?.name ?? 'No location'}
          </p>
        </div>
        {detail.feedback.permalink && (
          <Button asChild variant="secondary">
            <a href={detail.feedback.permalink} target="_blank" rel="noreferrer">
              View original
              <ExternalLink className="size-4" />
            </a>
          </Button>
        )}
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(340px,.8fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  Customer feedback
                </p>
                <p className="mt-2 text-lg font-semibold text-warning">
                  {stars(detail.feedback.rating)}
                </p>
              </div>
              <p className="text-sm text-muted">
                {detail.feedback.authorName ?? 'Anonymous'}
              </p>
            </CardHeader>
            <CardContent>
              <blockquote className="border-l-2 border-brand pl-4 text-base leading-7">
                “{detail.feedback.body ?? 'No written feedback was provided.'}”
              </blockquote>
              {detail.feedback.parentExternalId && (
                <p className="mt-4 rounded bg-background p-3 text-xs text-muted">
                  Social thread:{' '}
                  {detail.feedback.threadExternalId ?? detail.feedback.parentExternalId}
                </p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  AI response composer
                </p>
                <h2 className="mt-1 text-lg font-bold">Write a considered response</h2>
              </div>
              <Bot className="size-5 text-brand" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <span className="mr-1 self-center text-xs font-semibold text-muted">
                  Generate:
                </span>
                {(['PROFESSIONAL', 'FRIENDLY', 'SHORT'] as const).map((variant) => (
                  <Button
                    key={variant}
                    type="button"
                    size="sm"
                    variant={draft?.variant === variant ? 'primary' : 'secondary'}
                    disabled={isPending || !canDraft}
                    onClick={() => generate(variant)}
                  >
                    {enumLabel(variant)}
                  </Button>
                ))}
              </div>
              {safetyFlags.length > 0 && (
                <div className="rounded-lg border border-warning/30 bg-warning-soft p-3">
                  <div className="flex gap-2 font-semibold text-warning">
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                    Manual review required
                  </div>
                  <p className="mt-1 text-sm text-warning">
                    {safetyFlags.map(enumLabel).join(' · ')}. Review before sending.
                  </p>
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={acknowledged}
                      disabled={!canDraft}
                      onChange={(event) => setAcknowledged(event.target.checked)}
                    />
                    <span>
                      I reviewed these safety flags and approve a human-authored response.
                    </span>
                  </label>
                </div>
              )}
              <textarea
                aria-label="Editable response draft"
                value={text}
                disabled={!canDraft}
                onChange={(event) => setText(event.target.value)}
                placeholder="Generate a draft or write a response…"
                rows={7}
                className="w-full rounded-lg border bg-panel p-3 leading-6 outline-none focus:border-brand"
              />
              <div className="flex flex-wrap gap-2">
                {(['SHORTEN', 'FRIENDLIER', 'PROFESSIONAL', 'ADD_EMPATHY'] as const).map(
                  (kind) => (
                    <Button
                      type="button"
                      key={kind}
                      variant="ghost"
                      size="sm"
                      disabled={!text || isPending || !canDraft}
                      onClick={() => transform(kind)}
                    >
                      {enumLabel(kind)}
                    </Button>
                  ),
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!text || isPending || !canDraft}
                  onClick={() =>
                    run(() =>
                      saveDraftAction({
                        orgSlug,
                        feedbackId: detail.feedback.id,
                        text,
                        variant: draft?.variant ?? 'PROFESSIONAL',
                      }),
                    )
                  }
                >
                  Save draft
                </Button>
              </div>
              <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!draft || isPending || !canApprove}
                  onClick={() =>
                    draft &&
                    run(() =>
                      approveDraftAction({
                        orgSlug,
                        feedbackId: detail.feedback.id,
                        expectedVersion: version,
                        draftId: draft.id,
                        acknowledged,
                      }),
                    )
                  }
                >
                  <CheckCircle2 className="size-4" />
                  Submit approval
                </Button>
                <Button
                  type="button"
                  disabled={!draft || !text || isPending || !canPublish}
                  onClick={() =>
                    draft &&
                    run(() =>
                      publishDemoResponseAction({
                        orgSlug,
                        feedbackId: detail.feedback.id,
                        expectedVersion: version,
                        draftId: draft.id,
                        text,
                        variant: draft.variant,
                        acknowledged,
                        idempotencyKey,
                      }),
                    )
                  }
                >
                  <Send className="size-4" />
                  Publish Demo Response
                </Button>
              </div>
              <p className="text-xs text-muted">
                Publishing always requires this explicit button. It never runs
                automatically.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  Internal notes
                </p>
                <h2 className="mt-1 text-lg font-bold">Team context</h2>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {detail.notes.length ? (
                  detail.notes.map((item) => (
                    <div key={item.id} className="rounded-lg bg-background p-3">
                      <p>{item.body}</p>
                      <p className="mt-2 text-xs text-muted">
                        {shortDate(item.createdAt)}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted">No internal notes yet.</p>
                )}
              </div>
              <form
                className="mt-4 flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!note.trim()) return;
                  run(async () => {
                    const result = await addNoteAction({
                      orgSlug,
                      feedbackId: detail.feedback.id,
                      body: note,
                    });
                    if (result.ok) setNote('');
                    return result;
                  });
                }}
              >
                <input
                  aria-label="Add internal note"
                  value={note}
                  disabled={!canDraft}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Add a private note for your team…"
                  className="min-h-9 flex-1 rounded-lg border bg-panel px-3"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={isPending || !note.trim() || !canDraft}
                >
                  Add note
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
        <aside className="space-y-5">
          <Card>
            <CardHeader>
              <h2 className="font-bold">Workflow</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <label className="grid gap-1 text-xs font-semibold text-muted">
                Status
                <select
                  aria-label="Feedback status"
                  value={detail.feedback.status}
                  onChange={(event) =>
                    run(() =>
                      setStatusAction({
                        orgSlug,
                        feedbackId: detail.feedback.id,
                        expectedVersion: version,
                        status: event.target.value as (typeof statuses)[number],
                      }),
                    )
                  }
                  disabled={isPending || !canDraft}
                  className="min-h-9 rounded-lg border bg-panel px-2 text-sm font-normal text-foreground"
                >
                  {statuses.map((status) => (
                    <option key={status} value={status}>
                      {enumLabel(status)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold text-muted">
                Assignee
                <select
                  aria-label="Feedback assignee"
                  value={detail.feedback.assigneeMembershipId ?? ''}
                  onChange={(event) =>
                    run(() =>
                      assignFeedbackAction({
                        orgSlug,
                        feedbackId: detail.feedback.id,
                        expectedVersion: version,
                        assigneeMembershipId: event.target.value || null,
                      }),
                    )
                  }
                  disabled={isPending || !canAssign}
                  className="min-h-9 rounded-lg border bg-panel px-2 text-sm font-normal text-foreground"
                >
                  <option value="">Unassigned</option>
                  {memberships.map((member) => (
                    <option key={member.id} value={member.id}>
                      {enumLabel(member.role)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-muted">
                {currentAssignee
                  ? `Owned by ${enumLabel(currentAssignee.role)}`
                  : 'No teammate assigned'}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  Analysis
                </p>
                <h2 className="mt-1 font-bold">Customer signal</h2>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {analysis ? (
                <>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-3xl font-bold">
                        {analysis.sentimentScore > 0 ? '+' : ''}
                        {analysis.sentimentScore}
                      </p>
                      <p className="text-xs text-muted">Sentiment score</p>
                    </div>
                    <Badge variant={toneFor(analysis.sentimentLevel)}>
                      {enumLabel(analysis.sentimentLevel)}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Topics
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {analysis.topics.length ? (
                        analysis.topics.map((topic) => (
                          <Badge key={topic} variant="neutral">
                            {topic}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-sm text-muted">No topics detected</span>
                      )}
                    </div>
                  </div>
                  {analysis.employeeMentions.length > 0 && (
                    <p className="text-sm">
                      Employee praise:{' '}
                      <strong>{analysis.employeeMentions.join(', ')}</strong>
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted">Analysis is not available yet.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <h2 className="font-bold">Alerts & activity</h2>
            </CardHeader>
            <CardContent className="space-y-3">
              {detail.alerts.map((alert) => (
                <div key={alert.id} className="flex gap-2 rounded-lg bg-background p-3">
                  <AlertTriangle className="mt-0.5 size-4 text-danger" />
                  <div>
                    <p className="font-medium">{enumLabel(alert.title)}</p>
                    <p className="text-xs text-muted">
                      {enumLabel(alert.severity)} · {enumLabel(alert.status)}
                    </p>
                  </div>
                </div>
              ))}
              {detail.responses.map((response) => (
                <div key={response.id} className="rounded-lg bg-success-soft p-3 text-sm">
                  <p className="font-semibold text-success">
                    {enumLabel(response.status)}{' '}
                    {response.publishedAt ? `· ${shortDate(response.publishedAt)}` : ''}
                  </p>
                  {response.error && <p className="mt-1 text-danger">{response.error}</p>}
                </div>
              ))}
              {detail.auditEvents.slice(0, 6).map((event) => (
                <div key={event.id} className="flex gap-2 text-sm text-muted">
                  <RefreshCw className="mt-0.5 size-3 shrink-0" />
                  <span>
                    {enumLabel(event.action)} · {shortDate(event.createdAt)}
                  </span>
                </div>
              ))}
              {!detail.alerts.length &&
                !detail.responses.length &&
                !detail.auditEvents.length && (
                  <p className="text-sm text-muted">No activity yet.</p>
                )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
