'use client';

import { Check, Minus, X, ChevronDown, Quote } from 'lucide-react';
import { useState } from 'react';

import type {
  CandidateDetailMatch,
  CandidateDetailRequirementMatch,
} from '@/server/services/recruiting-queries';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  priorityBadgeVariant,
  priorityLabel,
} from '@/components/recruiting/format';
import {
  confidenceLabel,
  confidencePercent,
  confidenceVariant,
  formatScore,
  matchStatusLabel,
  matchStatusVariant,
  scoreTextClass,
} from '@/components/recruiting/candidate-format';

const PRIORITY_ORDER: Record<string, number> = {
  REQUIRED: 0,
  PREFERRED: 1,
  NICE_TO_HAVE: 2,
};

/** Small icon + label chip for a requirement's match status. */
function MatchIndicator({ status }: { status: string }) {
  const variant = matchStatusVariant(status);
  const icon =
    status === 'STRONG_MATCH' || status === 'MATCH' ? (
      <Check className="size-3" aria-hidden="true" />
    ) : status === 'PARTIAL_MATCH' ? (
      <Minus className="size-3" aria-hidden="true" />
    ) : (
      <X className="size-3" aria-hidden="true" />
    );
  return (
    <Badge variant={variant} className="gap-1 whitespace-nowrap">
      {icon}
      {matchStatusLabel(status)}
    </Badge>
  );
}

/**
 * Requirements matrix: every job requirement with its priority, match status
 * badge, score, and an expandable evidence panel showing the verbatim resume
 * quote, its source attribution, the AI confidence, and the match reasoning.
 */
export function RequirementsMatrix({ match }: { match: CandidateDetailMatch | null }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const rows = (match?.requirementMatches ?? [])
    .slice()
    .sort((a, b) => {
      const pa = PRIORITY_ORDER[a.requirement.priority] ?? 9;
      const pb = PRIORITY_ORDER[b.requirement.priority] ?? 9;
      if (pa !== pb) return pa - pb;
      return b.score - a.score;
    });

  return (
    <Card>
      <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
        <div>
          <h2 className="font-bold">Requirements</h2>
          <p className="mt-1 text-xs text-muted">How each requirement was matched to the resume</p>
        </div>
      </div>

      {!match || rows.length === 0 ? (
        <p className="p-5 text-sm text-muted">
          No requirement matches yet. Score this candidate against a job to populate the matrix.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr>
                <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-[11px] font-semibold text-muted">
                  Requirement
                </th>
                <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-[11px] font-semibold text-muted">
                  Priority
                </th>
                <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-[11px] font-semibold text-muted">
                  Match
                </th>
                <th className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-[11px] font-semibold text-muted">
                  Score
                </th>
                <th className="bg-background px-5 py-2.5 text-left text-[11px] font-semibold text-muted">
                  <span className="sr-only">Evidence</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <RequirementRow
                  key={row.id}
                  row={row}
                  isOpen={expanded.has(row.id)}
                  onToggle={() => toggle(row.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function RequirementRow({
  row,
  isOpen,
  onToggle,
}: {
  row: CandidateDetailRequirementMatch;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const hasEvidence = Boolean(row.evidence || row.evidenceSource || row.explanation);

  return (
    <>
      <tr
        role="button"
        tabIndex={0}
        onClick={hasEvidence ? onToggle : undefined}
        onKeyDown={(event) => {
          if (!hasEvidence) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onToggle();
          }
        }}
        className="border-t transition-colors hover:bg-background"
        aria-expanded={hasEvidence ? isOpen : undefined}
      >
        <td className="px-5 py-3 font-semibold text-foreground">{row.requirement.requirementText}</td>
        <td className="px-5 py-3">
          <Badge variant={priorityBadgeVariant(row.requirement.priority)}>
            {priorityLabel(row.requirement.priority)}
          </Badge>
        </td>
        <td className="px-5 py-3">
          <MatchIndicator status={row.matchStatus} />
        </td>
        <td className={`px-5 py-3 font-bold ${scoreTextClass(row.score)}`}>
          {formatScore(row.score)}
        </td>
        <td className="px-5 py-3 text-right">
          {hasEvidence ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onToggle();
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              aria-expanded={isOpen}
            >
              {isOpen ? 'Hide' : 'View'} evidence
              <ChevronDown
                className="size-3.5 transition-transform"
                style={{ transform: isOpen ? 'rotate(180deg)' : undefined }}
                aria-hidden="true"
              />
            </button>
          ) : (
            <span className="text-xs text-faint">—</span>
          )}
        </td>
      </tr>
      {isOpen && hasEvidence ? (
        <tr>
          <td colSpan={5} className="border-t bg-background px-5 py-4">
            <div className="space-y-3 text-[13px]">
              {row.evidence ? (
                <div>
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-faint">
                    Evidence from resume
                  </p>
                  <blockquote className="flex gap-2 rounded-lg border-l-2 border-brand bg-panel px-3 py-2 leading-relaxed text-muted">
                    <Quote className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span>{row.evidence}</span>
                  </blockquote>
                </div>
              ) : null}

              {row.evidenceSource ? (
                <div>
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-faint">
                    Source
                  </p>
                  <p className="text-muted">{row.evidenceSource}</p>
                </div>
              ) : null}

              {row.explanation ? (
                <div>
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-faint">
                    Match reasoning
                  </p>
                  <p className="leading-relaxed text-muted">{row.explanation}</p>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] font-bold uppercase tracking-wide text-faint">
                  Confidence
                </span>
                <Badge variant={confidenceVariant(row.confidence)}>
                  {confidenceLabel(row.confidence)} · {confidencePercent(row.confidence)}
                </Badge>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}
