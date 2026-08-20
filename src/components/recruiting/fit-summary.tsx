'use client';

import { Sparkles } from 'lucide-react';

import type { CandidateDetailMatch } from '@/server/services/recruiting-queries';

import { Card, CardContent } from '@/components/ui/card';

/**
 * AI-generated narrative summarizing how the candidate fits the role. Renders
 * the `matchSummary` stored on the candidate's primary job match, with a
 * placeholder when the candidate has not yet been scored.
 */
export function FitSummary({ match }: { match: CandidateDetailMatch | null }) {
  const summary = match?.matchSummary ?? null;

  return (
    <Card>
      <CardContent>
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <span className="grid size-6 place-items-center rounded bg-brand-soft text-brand">
            <Sparkles className="size-3.5" aria-hidden="true" />
          </span>
          AI Fit Summary
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {summary ??
            'No AI fit summary available yet. Score this candidate against a job to generate a summary.'}
        </p>
      </CardContent>
    </Card>
  );
}
