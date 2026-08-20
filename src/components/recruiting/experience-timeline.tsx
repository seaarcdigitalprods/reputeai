'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

import type { CandidateDetailData } from '@/server/services/recruiting-queries';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { formatDateRange, formatDuration } from '@/components/recruiting/candidate-format';

type ExperienceEntry = CandidateDetailData['candidate']['experience'][number];

function hasDetails(entry: ExperienceEntry): boolean {
  return (
    entry.responsibilities.length > 0 ||
    entry.technologies.length > 0 ||
    entry.achievements.length > 0
  );
}

/**
 * Vertical experience timeline. Each role shows company, title, date range, and
 * duration; rows with responsibilities, technologies, or achievements expand on
 * click to reveal that detail.
 */
export function ExperienceTimeline({
  experience,
  yearsLabel,
}: {
  experience: CandidateDetailData['candidate']['experience'];
  yearsLabel?: string | null;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
        <div>
          <h2 className="font-bold">Experience</h2>
          <p className="mt-1 text-xs text-muted">
            {yearsLabel ?? `${experience.length} role${experience.length === 1 ? '' : 's'}`}
          </p>
        </div>
      </div>
      <CardContent>
        {experience.length === 0 ? (
          <p className="text-sm text-muted">No experience entries parsed from the resume.</p>
        ) : (
          <ol className="relative pl-[1.625rem]">
            <span
              aria-hidden="true"
              className="absolute bottom-2 left-[0.3125rem] top-2 w-0.5 bg-line"
            />
            {experience.map((entry) => {
              const isOpen = expanded.has(entry.id);
              const detailsAvailable = hasDetails(entry);
              const duration = formatDuration(entry.durationMonths);
              return (
                <li key={entry.id} className="relative pb-6 last:pb-0">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[1.625rem] top-[0.3125rem] size-2.5 rounded-full border-2 border-panel bg-brand"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold">{entry.title || 'Role'}</span>
                      {entry.company ? (
                        <span className="text-[13px] text-muted">· {entry.company}</span>
                      ) : null}
                    </div>
                    <Badge variant="neutral">{formatDateRange(entry.startDate, entry.endDate)}</Badge>
                  </div>
                  {duration ? (
                    <p className="mt-1 text-[11px] text-faint">{duration}</p>
                  ) : null}

                  {detailsAvailable ? (
                    <button
                      type="button"
                      onClick={() => toggle(entry.id)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                      aria-expanded={isOpen}
                    >
                      <ChevronDown
                        className="size-3.5 transition-transform"
                        style={{ transform: isOpen ? 'rotate(180deg)' : undefined }}
                        aria-hidden="true"
                      />
                      {isOpen ? 'Hide details' : 'Show details'}
                    </button>
                  ) : null}

                  {isOpen && detailsAvailable ? (
                    <div className="mt-3 space-y-3 text-[13px] leading-relaxed text-muted">
                      {entry.responsibilities.length > 0 ? (
                        <div>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">
                            Responsibilities
                          </p>
                          <ul className="list-disc space-y-1 pl-4">
                            {entry.responsibilities.map((item, index) => (
                              <li key={index}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {entry.technologies.length > 0 ? (
                        <div>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">
                            Technologies
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {entry.technologies.map((tech, index) => (
                              <Badge key={index} variant="brand">
                                {tech}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {entry.achievements.length > 0 ? (
                        <div>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">
                            Achievements
                          </p>
                          <ul className="list-disc space-y-1 pl-4">
                            {entry.achievements.map((item, index) => (
                              <li key={index}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
