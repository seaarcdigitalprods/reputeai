'use client';

import { GraduationCap, Award, Briefcase, Wrench } from 'lucide-react';

import type { CandidateDetailData } from '@/server/services/recruiting-queries';

import { Card, CardContent } from '@/components/ui/card';
import { formatDateRange } from '@/components/recruiting/candidate-format';

type CandidateProfile = CandidateDetailData['candidate'];

/**
 * Compact, readable snapshot of the parsed resume across four sections —
 * Experience, Skills, Education, and Certifications. Intended as an at-a-glance
 * overview; the detailed interactive views live in the experience timeline and
 * skills tag cloud components.
 */
export function ResumeEvidence({ candidate }: { candidate: CandidateProfile }) {
  const hasExperience = candidate.experience.length > 0;
  const hasSkills = candidate.skillsList.length > 0 || candidate.skills.length > 0;
  const hasEducation = candidate.education.length > 0;
  const hasCerts = candidate.certifications.length > 0;
  const isEmpty = !hasExperience && !hasSkills && !hasEducation && !hasCerts;

  return (
    <Card>
      <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
        <div>
          <h2 className="font-bold">Resume evidence</h2>
          <p className="mt-1 text-xs text-muted">Parsed profile at a glance</p>
        </div>
      </div>
      <CardContent className="space-y-5">
        {isEmpty ? (
          <p className="text-sm text-muted">
            No parsed resume data yet. Upload and parse a resume to populate this profile.
          </p>
        ) : null}

        {hasExperience ? (
          <Section icon={<Briefcase className="size-3.5" aria-hidden="true" />} title="Experience">
            <ul className="space-y-1.5">
              {candidate.experience.map((entry) => (
                <li key={entry.id} className="text-[13px] text-muted">
                  <span className="font-semibold text-foreground">{entry.title || 'Role'}</span>
                  {entry.company ? ` · ${entry.company}` : ''}
                  <span className="text-faint">
                    {' '}
                    · {formatDateRange(entry.startDate, entry.endDate)}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {hasSkills ? (
          <Section icon={<Wrench className="size-3.5" aria-hidden="true" />} title="Skills">
            <p className="text-[13px] leading-relaxed text-muted">
              {candidate.skillsList.length > 0
                ? candidate.skillsList.map((skill) => skill.skillName).join(', ')
                : candidate.skills.join(', ')}
            </p>
          </Section>
        ) : null}

        {hasEducation ? (
          <Section icon={<GraduationCap className="size-3.5" aria-hidden="true" />} title="Education">
            <ul className="space-y-1.5">
              {candidate.education.map((entry) => (
                <li key={entry.id} className="text-[13px] text-muted">
                  <span className="font-semibold text-foreground">
                    {[entry.degree, entry.field].filter(Boolean).join(', ') || entry.institution}
                  </span>
                  {entry.degree || entry.field ? ` · ${entry.institution}` : ''}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {hasCerts ? (
          <Section icon={<Award className="size-3.5" aria-hidden="true" />} title="Certifications">
            <ul className="space-y-1.5">
              {candidate.certifications.map((cert) => (
                <li key={cert.id} className="text-[13px] text-muted">
                  <span className="font-semibold text-foreground">{cert.name}</span>
                  {cert.issuer ? ` · ${cert.issuer}` : ''}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-faint">
        <span className="text-brand" aria-hidden="true">
          {icon}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}
