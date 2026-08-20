import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import {
  membershipRoleLabel,
  organizationOptions,
} from '@/lib/auth/session';
import { firstParam } from '@/server/services/recruiting-queries';
import type {
  CandidateDetailMatch,
  CompareData,
} from '@/server/services/recruiting-queries';

import {
  CandidateCompare,
  type CompareCandidate,
  type CompareCategoryScore,
  type CompareRequirementRow,
  type CompareRequirementStatus,
  type CompareView,
} from '@/components/recruiting/candidate-compare';
import { SupportingShell } from '@/app/app/[orgSlug]/page-helpers';
import { loadCompareData } from '@/app/app/[orgSlug]/recruiting-loaders';

export const metadata = { title: 'Compare Candidates' };

/** Score fields on a match row, in canonical category order. */
type ScoreField =
  | 'skillsScore'
  | 'experienceScore'
  | 'seniorityScore'
  | 'domainScore'
  | 'educationScore'
  | 'preferredScore';

const CATEGORY_SCORE_FIELDS: ReadonlyArray<{ category: string; field: ScoreField }> = [
  { category: 'skills', field: 'skillsScore' },
  { category: 'experience', field: 'experienceScore' },
  { category: 'seniority', field: 'seniorityScore' },
  { category: 'domain', field: 'domainScore' },
  { category: 'education', field: 'educationScore' },
  { category: 'preferred', field: 'preferredScore' },
];

/** Pick the match row to compare on: the shared job's match, else the best-scoring match. */
function selectMatch(
  matches: CandidateDetailMatch[],
  sharedJobId: string | null,
): CandidateDetailMatch | null {
  if (matches.length === 0) return null;
  if (sharedJobId) {
    const byJob = matches.find((match) => match.jobId === sharedJobId);
    if (byJob) return byJob;
  }
  return [...matches].sort(
    (a, b) => (b.overallScore ?? -1) - (a.overallScore ?? -1),
  )[0];
}

function uniqueCompanies(companies: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const company of companies) {
    if (!seen.has(company)) {
      seen.add(company);
      result.push(company);
    }
  }
  return result;
}

function experienceSummary(years: number | null, employers: string[]): string {
  const parts: string[] = [];
  if (years != null) parts.push(`${years} year${years === 1 ? '' : 's'}`);
  if (employers.length > 0) parts.push(`at ${employers.join(', ')}`);
  return parts.length > 0 ? parts.join(' ') : 'Experience details not available.';
}

/**
 * Project {@link CompareData} into the trimmed, serializable {@link CompareView}
 * the client component renders. Only the fields needed for a side-by-side
 * comparison are kept, so parsed profiles, notes, and documents never cross the
 * server/client boundary.
 *
 * Requirement-level comparison requires a shared job: the page is reached from a
 * single job's ranking, so every candidate has a match for that job. We derive
 * the shared job by intersecting job ids across candidates' matches and join each
 * candidate's requirement status against the canonical requirement list.
 */
function buildCompareView(data: CompareData, orgSlug: string): CompareView {
  const entries = data.candidates;

  const jobIdSets = entries.map((entry) =>
    new Set(entry.matches.map((match) => match.jobId)),
  );
  let sharedJobId: string | null = null;
  if (jobIdSets.length > 0 && jobIdSets.every((set) => set.size > 0)) {
    const intersection = [...jobIdSets[0]].filter((id) =>
      jobIdSets.every((set) => set.has(id)),
    );
    sharedJobId = intersection[0] ?? null;
  }

  const selectedMatches = entries.map((entry) =>
    selectMatch(entry.matches, sharedJobId),
  );

  const sharedJobMatch = sharedJobId
    ? selectedMatches.find((match) => match?.jobId === sharedJobId) ?? null
    : null;
  const sharedJob = sharedJobMatch ? sharedJobMatch.job : null;

  const candidates: CompareCandidate[] = entries.map((entry, index) => {
    const candidate = entry.candidate;
    const match = selectedMatches[index];
    const categoryScores: CompareCategoryScore[] = CATEGORY_SCORE_FIELDS.map(
      ({ category, field }) => ({
        category,
        score: match ? match[field] : null,
      }),
    );
    const keyEmployers = uniqueCompanies(
      entry.candidate.experience.map((role) => role.company),
    ).slice(0, 3);

    return {
      id: candidate.id,
      fullName: candidate.fullName ?? 'Unnamed candidate',
      currentTitle: candidate.currentTitle,
      currentEmployer: candidate.currentEmployer,
      yearsOfExperience: candidate.yearsOfExperience,
      location: candidate.location,
      skills: candidate.skills,
      overallScore: match?.overallScore ?? null,
      matchLabel: match?.matchLabel ?? null,
      status: match?.status ?? 'NEW',
      categoryScores,
      experience: entry.candidate.experience.map((role) => ({
        company: role.company,
        title: role.title,
      })),
      keyEmployers,
      experienceSummary: experienceSummary(
        candidate.yearsOfExperience,
        keyEmployers,
      ),
      detailHref: `/app/${orgSlug}/candidates/${candidate.id}`,
    };
  });

  let requirements: CompareRequirementRow[] = [];
  if (sharedJobId) {
    const seen = new Set<string>();
    const ordered: Array<{
      requirementId: string;
      requirementText: string;
      category: string;
      priority: string;
    }> = [];
    for (const match of selectedMatches) {
      if (!match) continue;
      for (const requirementMatch of match.requirementMatches) {
        const requirement = requirementMatch.requirement;
        if (seen.has(requirement.id)) continue;
        seen.add(requirement.id);
        ordered.push({
          requirementId: requirement.id,
          requirementText: requirement.requirementText,
          category: requirement.category,
          priority: requirement.priority,
        });
      }
    }

    requirements = ordered.map((row) => {
      const statuses: CompareRequirementStatus[] = entries.map((entry, index) => {
        const match = selectedMatches[index];
        const requirementMatch = match?.requirementMatches.find(
          (item) => item.requirement.id === row.requirementId,
        );
        return {
          candidateId: entry.candidate.id,
          matchStatus: requirementMatch?.matchStatus ?? null,
          score: requirementMatch?.score ?? null,
        };
      });
      return { ...row, statuses };
    });
  }

  const backHref = sharedJob
    ? `/app/${orgSlug}/jobs/${sharedJob.id}/candidates`
    : `/app/${orgSlug}/candidates`;

  return { candidates, sharedJob, requirements, backHref };
}

export default async function CompareCandidatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug } = await params;
  const rawIds = firstParam((await searchParams).ids) ?? '';
  const candidateIds = [
    ...new Set(rawIds.split(',').map((id) => id.trim()).filter(Boolean)),
  ];

  const referer = (await headers()).get('referer');
  const fallbackHref = `/app/${orgSlug}/candidates`;

  if (candidateIds.length < 2 || candidateIds.length > 3) {
    redirect(referer ?? fallbackHref);
  }

  const { session, data } = await loadCompareData(orgSlug, candidateIds);

  // `loadCompareData` silently drops unknown / cross-tenant ids, so re-check the
  // surviving count before rendering a single-column "comparison".
  if (data.candidates.length < 2) {
    redirect(referer ?? fallbackHref);
  }

  const view = buildCompareView(data, session.organizationSlug);

  return (
    <SupportingShell
      orgSlug={session.organizationSlug}
      activeItem="Candidates"
      organizations={organizationOptions(session.organizations)}
      roleLabel={membershipRoleLabel(session.role)}
      userName={session.userName}
    >
      <CandidateCompare view={view} />
    </SupportingShell>
  );
}
