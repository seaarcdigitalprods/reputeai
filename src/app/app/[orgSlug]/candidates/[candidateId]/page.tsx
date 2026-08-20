import { AlertTriangle, Award, GraduationCap, MapPin } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  membershipRoleLabel,
  organizationOptions,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import type { CandidateDetailData } from '@/server/services/recruiting-queries';

import { CandidateActions } from '@/components/recruiting/candidate-actions';
import { CandidateHeader } from '@/components/recruiting/candidate-header';
import { ExperienceTimeline } from '@/components/recruiting/experience-timeline';
import { FitSummary } from '@/components/recruiting/fit-summary';
import { MatchBreakdown } from '@/components/recruiting/match-breakdown';
import { RequirementsMatrix } from '@/components/recruiting/requirements-matrix';
import { ResumeEvidence } from '@/components/recruiting/resume-evidence';
import { SkillsTagCloud } from '@/components/recruiting/skills-tag-cloud';
import {
  formatDate,
} from '@/components/recruiting/format';
import {
  formatDateRange,
  formatYearsExperience,
  parseStatusLabel,
} from '@/components/recruiting/candidate-format';

import { SupportingShell } from '@/app/app/[orgSlug]/page-helpers';
import { loadCandidateDetailData } from '@/app/app/[orgSlug]/recruiting-loaders';

export const metadata = { title: 'Candidate Details' };

type Candidate = CandidateDetailData['candidate'];

export default async function CandidateDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; candidateId: string }>;
}) {
  const { orgSlug, candidateId } = await params;
  const { session, data } = await loadCandidateDetailData(orgSlug, candidateId);

  if (!data) notFound();

  const canWrite = hasPermission(session.role, 'candidates:write');
  const primaryMatch = data.matches[0] ?? null;
  const candidate = data.candidate;
  const resumeFilename = candidate.documents[0]?.originalFilename ?? null;
  const yearsLabel = formatYearsExperience(candidate.yearsOfExperience);

  return (
    <SupportingShell
      orgSlug={session.organizationSlug}
      activeItem="Candidates"
      organizations={organizationOptions(session.organizations)}
      roleLabel={membershipRoleLabel(session.role)}
      userName={session.userName}
    >
      <div className="space-y-4">
        <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <Link href={`/app/${session.organizationSlug}/jobs`} className="hover:text-brand">
            Jobs
          </Link>
          {primaryMatch ? (
            <>
              <span>/</span>
              <Link
                href={`/app/${session.organizationSlug}/jobs/${primaryMatch.jobId}`}
                className="hover:text-brand"
              >
                {primaryMatch.job.title}
              </Link>
              <span>/</span>
              <Link
                href={`/app/${session.organizationSlug}/jobs/${primaryMatch.jobId}/candidates`}
                className="hover:text-brand"
              >
                Candidates
              </Link>
            </>
          ) : null}
          <span>/</span>
          <span className="font-semibold text-foreground">
            {candidate.fullName ?? 'Candidate'}
          </span>
        </nav>

        <CandidateHeader
          candidate={candidate}
          match={primaryMatch}
          orgSlug={session.organizationSlug}
          canWrite={canWrite}
        />

        {candidate.parseStatus === 'FAILED' ? (
          <div className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Resume parsing failed</p>
              {candidate.parseError ? (
                <p className="mt-0.5 text-[13px]">{candidate.parseError}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid items-start gap-4 lg:grid-cols-[1.5fr_0.85fr]">
          <div className="flex flex-col gap-4">
            <FitSummary match={primaryMatch} />
            <MatchBreakdown match={primaryMatch} />
            <RequirementsMatrix match={primaryMatch} />
            <ResumeEvidence candidate={candidate} />
            <ExperienceTimeline experience={candidate.experience} yearsLabel={yearsLabel} />
            <SkillsTagCloud skills={candidate.skillsList} />

            <EducationAndCertifications candidate={candidate} />

            {primaryMatch && primaryMatch.areasToClarify.length > 0 ? (
              <AreasToClarify areas={primaryMatch.areasToClarify} />
            ) : null}
          </div>

          <div className="flex flex-col gap-4">
            <CandidateActions
              candidateId={candidate.id}
              jobId={primaryMatch?.jobId ?? null}
              status={primaryMatch?.status ?? 'NEW'}
              resumeFilename={resumeFilename}
              canWrite={canWrite}
            />

            <DetailsCard candidate={candidate} />
          </div>
        </div>
      </div>
    </SupportingShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Server-rendered sections                                                   */
/* -------------------------------------------------------------------------- */

function EducationAndCertifications({ candidate }: { candidate: Candidate }) {
  const hasEducation = candidate.education.length > 0;
  const hasCerts = candidate.certifications.length > 0;

  if (!hasEducation && !hasCerts) return null;

  return (
    <div className="rounded-[10px] border bg-panel shadow-sm">
      <div className="border-b p-4 px-5">
        <h2 className="font-bold">Education &amp; Certifications</h2>
      </div>
      <div className="p-5">
        {hasEducation ? (
          <ul className="space-y-3">
            {candidate.education.map((entry) => {
              const degreeField = [entry.degree, entry.field].filter(Boolean).join(', ');
              const title = degreeField || entry.institution;
              const subtitleParts: string[] = [];
              if (degreeField) subtitleParts.push(entry.institution);
              if (entry.startDate || entry.endDate) {
                subtitleParts.push(formatDateRange(entry.startDate, entry.endDate));
              }
              return (
                <li key={entry.id} className="flex gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                    <GraduationCap className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-semibold">{title}</p>
                    {subtitleParts.length > 0 ? (
                      <p className="mt-0.5 text-sm text-muted">{subtitleParts.join(' · ')}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        {hasEducation && hasCerts ? <hr className="my-4 border-line" /> : null}

        {hasCerts ? (
          <ul className="space-y-3">
            {candidate.certifications.map((cert) => {
              const subtitleParts: string[] = [];
              if (cert.issuer) subtitleParts.push(cert.issuer);
              if (cert.dateObtained) subtitleParts.push(`Issued ${formatDate(cert.dateObtained)}`);
              return (
                <li key={cert.id} className="flex gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-warning-soft text-warning">
                    <Award className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-semibold">{cert.name}</p>
                    {subtitleParts.length > 0 ? (
                      <p className="mt-0.5 text-sm text-muted">{subtitleParts.join(' · ')}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function AreasToClarify({ areas }: { areas: string[] }) {
  return (
    <div className="rounded-[10px] border bg-panel shadow-sm">
      <div className="border-b p-4 px-5">
        <h2 className="font-bold">Areas to clarify during screening</h2>
        <p className="mt-1 text-xs text-muted">AI-suggested follow-ups for the call</p>
      </div>
      <div className="p-5">
        <ul>
          {areas.map((area, index) => (
            <li
              key={index}
              className="flex gap-2.5 border-t pt-3 pb-3 first:border-t-0 first:pt-0 last:pb-0"
            >
              <span className="grid size-6 shrink-0 place-items-center rounded bg-warning-soft text-warning">
                <AlertTriangle className="size-3.5" aria-hidden="true" />
              </span>
              <p className="text-sm text-muted">{area}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function DetailsCard({ candidate }: { candidate: Candidate }) {
  const rows: Array<{ label: string; value: string | null }> = [
    { label: 'Current title', value: candidate.currentTitle },
    { label: 'Company', value: candidate.currentEmployer },
    {
      label: 'Experience',
      value: candidate.yearsOfExperience
        ? formatYearsExperience(candidate.yearsOfExperience)
        : null,
    },
    { label: 'Location', value: candidate.location },
    { label: 'Email', value: candidate.email },
    { label: 'Parse status', value: parseStatusLabel(candidate.parseStatus) },
    { label: 'Added', value: formatDate(candidate.createdAt) },
  ];

  return (
    <div className="rounded-[10px] border bg-panel shadow-sm">
      <div className="border-b p-4 px-5">
        <h2 className="font-bold">Details</h2>
      </div>
      <div className="flex flex-col gap-2.5 p-5">
        {rows.map((row) => (
          <p key={row.label} className="text-xs text-muted">
            <b className="font-semibold text-foreground">{row.label}:</b> {row.value ?? '—'}
          </p>
        ))}
        {candidate.linkedinUrl ? (
          <a
            href={candidate.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-brand hover:underline"
          >
            LinkedIn profile
          </a>
        ) : null}
        {candidate.location ? (
          <p className="mt-1 flex items-center gap-1 text-xs text-faint">
            <MapPin className="size-3" aria-hidden="true" />
            {candidate.location}
          </p>
        ) : null}
      </div>
    </div>
  );
}
