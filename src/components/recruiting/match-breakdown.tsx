'use client';

import type { CandidateDetailMatch } from '@/server/services/recruiting-queries';

import { Card, CardContent } from '@/components/ui/card';
import {
  WEIGHT_CATEGORIES,
  categoryLabel,
  type WeightCategory,
} from '@/components/recruiting/format';
import { formatScore, scoreTextClass } from '@/components/recruiting/candidate-format';

/** Map each weighted category to its score field on a candidate job match. */
const SCORE_FIELDS: Record<WeightCategory, keyof CandidateDetailMatch> = {
  skills: 'skillsScore',
  experience: 'experienceScore',
  seniority: 'seniorityScore',
  domain: 'domainScore',
  education: 'educationScore',
  preferred: 'preferredScore',
};

/**
 * Six weighted category scores rendered as labeled progress bars. The bar fill
 * is brand violet and scales proportionally to the score; the remainder is a
 * light track. When no match is present every bar renders empty.
 */
export function MatchBreakdown({ match }: { match: CandidateDetailMatch | null }) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
        <div>
          <h2 className="font-bold">Match breakdown</h2>
          <p className="mt-1 text-xs text-muted">Weighted category scores</p>
        </div>
      </div>
      <CardContent>
        {WEIGHT_CATEGORIES.map((category) => {
          const raw = match ? match[SCORE_FIELDS[category]] : null;
          const score = typeof raw === 'number' ? raw : null;
          const pct = score === null ? 0 : Math.round(score);
          return (
            <div key={category} className="mb-4 last:mb-0">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[13px] font-semibold">{categoryLabel(category)}</span>
                <span className={`text-[13px] font-bold ${scoreTextClass(score)}`}>
                  {formatScore(score)}
                </span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-background"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${categoryLabel(category)} match`}
              >
                <div
                  className="h-full rounded-full bg-brand transition-[width] duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
