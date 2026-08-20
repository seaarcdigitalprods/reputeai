'use client';

import { Check, Wrench } from 'lucide-react';

import type { CandidateDetailData } from '@/server/services/recruiting-queries';

import { Card, CardContent } from '@/components/ui/card';
import {
  isDemonstratedSkill,
  sourceContextLabel,
} from '@/components/recruiting/candidate-format';

type SkillRow = CandidateDetailData['candidate']['skillsList'][number];

/**
 * Skills extracted from the resume, shown as tags grouped by source context.
 * Skills demonstrated in experience or projects render with a stronger (brand)
 * tag; skills only appearing in a generic skills list render with a lighter
 * (neutral) tag, reflecting weaker evidence per the scoring anti-keyword rule.
 */
export function SkillsTagCloud({
  skills,
}: {
  skills: CandidateDetailData['candidate']['skillsList'];
}) {
  const demonstrated = skills.filter((skill) => isDemonstratedSkill(skill.sourceContext));
  const listed = skills.filter((skill) => !isDemonstratedSkill(skill.sourceContext));

  return (
    <Card>
      <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
        <div>
          <h2 className="font-bold">Skills</h2>
          <p className="mt-1 text-xs text-muted">Extracted from resume · grouped by source</p>
        </div>
      </div>
      <CardContent className="space-y-4">
        {skills.length === 0 ? (
          <p className="text-sm text-muted">No skills parsed from the resume.</p>
        ) : null}

        {demonstrated.length > 0 ? (
          <SkillGroup
            label="Demonstrated in experience"
            icon={<Wrench className="size-3" aria-hidden="true" />}
            skills={demonstrated}
            emphasized
          />
        ) : null}

        {listed.length > 0 ? (
          <SkillGroup
            label="Skills list"
            icon={<Check className="size-3" aria-hidden="true" />}
            skills={listed}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function SkillGroup({
  label,
  icon,
  skills,
  emphasized = false,
}: {
  label: string;
  icon: React.ReactNode;
  skills: SkillRow[];
  emphasized?: boolean;
}) {
  return (
    <div>
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-faint">{label}</p>
      <div className="flex flex-wrap gap-2">
        {skills.map((skill) => (
          <span
            key={skill.id}
            className={
              emphasized
                ? 'inline-flex items-center gap-1.5 rounded-md bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-dark'
                : 'inline-flex items-center gap-1.5 rounded-md border border-line bg-background px-2.5 py-1 text-xs font-semibold text-muted'
            }
            title={sourceContextLabel(skill.sourceContext)}
          >
            <span className="text-faint" aria-hidden="true">
              {icon}
            </span>
            {skill.skillName}
          </span>
        ))}
      </div>
    </div>
  );
}
