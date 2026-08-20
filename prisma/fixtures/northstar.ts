import { createHash } from 'node:crypto';

import type {
  CandidateStatus,
  MatchStatus,
  PrismaClient,
  RequirementPriority,
} from '../../src/generated/prisma/client';

/**
 * Northstar Technologies recruiting demo fixture.
 *
 * This module is a deterministic, idempotent seed fixture for the recruiting
 * domain. It mirrors the patterns established by the legacy Evergreen seed:
 *   - SHA256-derived, stable UUIDs (the {@link deterministicId} helper is the
 *     same shape as `idFor` in `prisma/seed.ts`),
 *   - the {@link inTenant} wrapper that scopes writes through PostgreSQL
 *     row-level security via transaction-local `app.user_id` / `app.organization_id`,
 *   - idempotent upserts keyed on deterministic IDs / composite unique keys so
 *     the seed is safe to re-run (`pnpm db:seed`), and
 *   - a fixed Argon2id password hash compatible with the credentials provider.
 *
 * The seed-policy guard (`canRunDemoSeed`) is enforced by the orchestrator in
 * `prisma/seed.ts`, which imports and calls {@link seedNorthstar}.
 */

// ---------------------------------------------------------------------------
// Deterministic IDs — same shape as `idFor` in prisma/seed.ts (UUID v5 style)
// ---------------------------------------------------------------------------

function deterministicId(key: string): string {
  const digest = createHash('sha256').update(key).digest('hex');
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}

// ---------------------------------------------------------------------------
// Tenant-scoped transaction helper — identical to prisma/seed.ts
// ---------------------------------------------------------------------------

async function inTenant(
  prisma: PrismaClient,
  userId: string,
  organizationId: string,
  work: (db: PrismaClient) => Promise<void>,
): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await prisma.$transaction(
        async (transaction) => {
          await transaction.$executeRaw`
            SELECT set_config('app.user_id', ${userId}, true),
                   set_config('app.organization_id', ${organizationId}, true)
          `;
          await work(transaction as unknown as PrismaClient);
        },
        { maxWait: 10_000, timeout: 60_000 },
      );
      return;
    } catch (error) {
      if (!String(error).includes('deadlock detected') || attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}

// ---------------------------------------------------------------------------
// Demo credentials & pinned IDs
// ---------------------------------------------------------------------------

export const DEMO_AS_OF = new Date('2026-08-20T12:00:00.000Z');

/** Demo login email for the Northstar Technologies owner account. */
export const DEMO_OWNER_EMAIL = 'demo.owner@northstartech.test';

/**
 * Demo password for the Northstar owner account. Documented here so the README
 * and CI can reference a single source of truth. The hash below is a fixed
 * Argon2id hash of this exact password (algorithm 2, m=19456, t=2, p=1).
 */
export const DEMO_PASSWORD = 'ReputeAI1!';

export const DEMO_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$OAoKKANFj1JEZtVshVvvZQ$aza0O63Z4YPBWlxhMlQzacAk4IkJo4WLn3MLKKzgdZM';

export const DEMO_ORGANIZATION_ID = deterministicId('northstar:organization');
export const DEMO_OWNER_ID = deterministicId('northstar:user:owner');
const OWNER_MEMBERSHIP_ID = deterministicId('northstar:membership:owner');
const JOB_ID = deterministicId('northstar:job:senior-backend-engineer');
const SHORTLIST_ID = deterministicId('northstar:shortlist:top-picks');

// ---------------------------------------------------------------------------
// Scoring weights — must match DEFAULT_SCORING_WEIGHTS in jd-parser.ts
// ---------------------------------------------------------------------------

type RequirementCategory =
  'skills' | 'experience' | 'seniority' | 'domain' | 'education' | 'preferred';

const CATEGORY_WEIGHTS: Record<RequirementCategory, number> = {
  skills: 0.35,
  experience: 0.3,
  seniority: 0.15,
  domain: 0.1,
  education: 0.05,
  preferred: 0.05,
};

// ---------------------------------------------------------------------------
// Job requirements (6 categories, 11 individual requirements)
// ---------------------------------------------------------------------------

type RequirementSlug =
  | 'python'
  | 'aws'
  | 'rest'
  | 'postgres'
  | 'backend5yrs'
  | 'leadership'
  | 'cloudNative'
  | 'csDegree'
  | 'kubernetes'
  | 'terraform'
  | 'saas';

interface RequirementDef {
  slug: RequirementSlug;
  category: RequirementCategory;
  text: string;
  priority: RequirementPriority;
}

export const REQUIREMENTS: readonly RequirementDef[] = [
  // skills (weight 0.35, REQUIRED) — 4 requirements
  { slug: 'python', category: 'skills', text: 'Python', priority: 'REQUIRED' },
  { slug: 'aws', category: 'skills', text: 'AWS', priority: 'REQUIRED' },
  { slug: 'rest', category: 'skills', text: 'REST APIs', priority: 'REQUIRED' },
  { slug: 'postgres', category: 'skills', text: 'PostgreSQL', priority: 'REQUIRED' },
  // experience (weight 0.30, REQUIRED)
  {
    slug: 'backend5yrs',
    category: 'experience',
    text: '5+ years backend development',
    priority: 'REQUIRED',
  },
  // seniority (weight 0.15, REQUIRED)
  {
    slug: 'leadership',
    category: 'seniority',
    text: 'Technical leadership experience',
    priority: 'REQUIRED',
  },
  // domain (weight 0.10, REQUIRED)
  {
    slug: 'cloudNative',
    category: 'domain',
    text: 'Cloud-native distributed systems',
    priority: 'REQUIRED',
  },
  // education (weight 0.05, REQUIRED)
  {
    slug: 'csDegree',
    category: 'education',
    text: 'CS degree or equivalent',
    priority: 'REQUIRED',
  },
  // preferred (weight 0.05, PREFERRED) — 3 requirements
  {
    slug: 'kubernetes',
    category: 'preferred',
    text: 'Kubernetes',
    priority: 'PREFERRED',
  },
  { slug: 'terraform', category: 'preferred', text: 'Terraform', priority: 'PREFERRED' },
  { slug: 'saas', category: 'preferred', text: 'SaaS experience', priority: 'PREFERRED' },
];

const requirementId = (slug: RequirementSlug): string =>
  deterministicId(`northstar:requirement:${slug}`);

// ---------------------------------------------------------------------------
// Candidate profile shape
// ---------------------------------------------------------------------------

interface ExperienceEntry {
  company: string;
  title: string;
  start: string;
  end: string;
  responsibilities: string[];
  technologies: string[];
  achievements: string[];
}

interface EducationEntry {
  institution: string;
  degree: string;
  field: string;
  start: string;
  end: string;
}

interface CertificationEntry {
  name: string;
  issuer: string;
  date: string;
}

interface ReqResult {
  status: MatchStatus;
  score: number;
  confidence: number;
}

interface CandidateDef {
  slug: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  currentTitle: string;
  currentEmployer: string;
  yearsOfExperience: number;
  skills: string[];
  experience: ExperienceEntry[];
  education: EducationEntry[];
  certifications: CertificationEntry[];
  /** Per-requirement match verdict used to derive category + overall scores. */
  results: Record<RequirementSlug, ReqResult>;
  matchStatus: CandidateStatus;
  matchSummary: string;
  areasToClarify: string[];
}

// ---------------------------------------------------------------------------
// Scoring derivation — category score = mean of within-category requirement
// scores (equal within-category weight 1.0); overall = weighted sum.
// ---------------------------------------------------------------------------

export function categoryScore(
  results: Record<RequirementSlug, ReqResult>,
  category: RequirementCategory,
): number {
  const scores = REQUIREMENTS.filter((r) => r.category === category).map(
    (r) => results[r.slug].score,
  );
  return scores.reduce((sum, value) => sum + value, 0) / scores.length;
}

export function overallScore(results: Record<RequirementSlug, ReqResult>): number {
  let total = 0;
  for (const category of Object.keys(CATEGORY_WEIGHTS) as RequirementCategory[]) {
    total += categoryScore(results, category) * CATEGORY_WEIGHTS[category];
  }
  // Mirrors scoreCandidate() in src/server/domain/candidate-scoring.ts:
  // overall is the weighted sum rounded to the nearest integer, clamped 0-100.
  return Math.min(100, Math.max(0, Math.round(total)));
}

export function matchLabelFromOverall(overall: number): string {
  if (overall >= 90) return 'Strong Match';
  if (overall >= 80) return 'Good Match';
  if (overall >= 70) return 'Potential Match';
  return 'Review Required';
}

// ---------------------------------------------------------------------------
// Evidence generation — produces resume-like evidence text per requirement
// ---------------------------------------------------------------------------

const SKILL_NAME: Record<string, string> = {
  python: 'Python',
  aws: 'AWS',
  rest: 'REST APIs',
  postgres: 'PostgreSQL',
  kubernetes: 'Kubernetes',
  terraform: 'Terraform',
};

function expWithSkill(c: CandidateDef, skill: string): ExperienceEntry | undefined {
  return c.experience.find((e) => e.technologies.includes(skill)) ?? c.experience[0];
}

function dateRange(e: ExperienceEntry): string {
  return `${e.start}–${e.end}`;
}

function evidenceFor(
  c: CandidateDef,
  slug: RequirementSlug,
  result: ReqResult,
): { evidence: string | null; evidenceSource: string | null; explanation: string } {
  if (slug === 'backend5yrs') {
    if (result.status === 'NOT_FOUND') {
      return {
        evidence: null,
        evidenceSource: null,
        explanation: `Only ${c.yearsOfExperience} years of backend experience found; below the 5-year requirement.`,
      };
    }
    return {
      evidence: `${c.yearsOfExperience} years of backend development across ${c.experience.length} roles, including ${c.currentTitle} at ${c.currentEmployer}.`,
      evidenceSource: 'Experience summary',
      explanation:
        result.status === 'STRONG_MATCH'
          ? `Exceeds the 5-year backend requirement with ${c.yearsOfExperience} years.`
          : `Meets the 5-year backend requirement with ${c.yearsOfExperience} years.`,
    };
  }

  if (slug === 'leadership') {
    if (result.status === 'NOT_FOUND') {
      return {
        evidence: null,
        evidenceSource: null,
        explanation:
          'No technical leadership or team-lead experience found in the resume.',
      };
    }
    const senior =
      c.experience.find((e) =>
        /lead|staff|principal|manager|head|director/i.test(e.title),
      ) ?? c.experience[0];
    return {
      evidence: `Held ${senior.title} with technical leadership responsibilities at ${senior.company}.`,
      evidenceSource: `${senior.title} — ${senior.company} — ${dateRange(senior)}`,
      explanation:
        result.status === 'STRONG_MATCH'
          ? 'Demonstrated technical leadership across multiple roles.'
          : 'Shows technical leadership experience in recent roles.',
    };
  }

  if (slug === 'cloudNative') {
    if (result.status === 'NOT_FOUND') {
      return {
        evidence: null,
        evidenceSource: null,
        explanation: 'No cloud-native or distributed systems experience found.',
      };
    }
    const exp =
      c.experience.find((e) =>
        /Kubernetes|AWS|Terraform|distributed|microservice|cloud/i.test(
          e.technologies.join(' ') + ' ' + e.responsibilities.join(' '),
        ),
      ) ?? c.experience[0];
    return {
      evidence: `Built and operated cloud-native distributed services at ${exp.company} using ${exp.technologies.slice(0, 3).join(', ')}.`,
      evidenceSource: `${exp.title} — ${exp.company} — ${dateRange(exp)}`,
      explanation:
        result.status === 'STRONG_MATCH'
          ? 'Deep cloud-native distributed systems experience.'
          : 'Cloud-native distributed systems experience is present.',
    };
  }

  if (slug === 'csDegree') {
    if (result.status === 'NOT_FOUND') {
      return {
        evidence: null,
        evidenceSource: null,
        explanation: 'No computer science degree or equivalent found.',
      };
    }
    const edu = c.education[0];
    return {
      evidence: `${edu.degree} in ${edu.field}, ${edu.institution} (${edu.end}).`,
      evidenceSource: `${edu.institution} — ${edu.end}`,
      explanation: 'Meets the CS degree or equivalent education requirement.',
    };
  }

  if (slug === 'saas') {
    if (result.status === 'NOT_FOUND') {
      return {
        evidence: null,
        evidenceSource: null,
        explanation: 'No SaaS product development experience found.',
      };
    }
    const exp =
      c.experience.find((e) =>
        /SaaS|multi-tenant|subscription|platform/i.test(
          e.responsibilities.join(' ') + ' ' + e.achievements.join(' '),
        ),
      ) ?? c.experience[0];
    return {
      evidence: `Delivered multi-tenant SaaS features at ${exp.company} as ${exp.title}.`,
      evidenceSource: `${exp.title} — ${exp.company} — ${dateRange(exp)}`,
      explanation: 'Has SaaS product development experience.',
    };
  }

  // Skills + preferred-tech requirements (python, aws, rest, postgres, kubernetes, terraform)
  const skillName = SKILL_NAME[slug];
  if (result.status === 'NOT_FOUND') {
    return {
      evidence: null,
      evidenceSource: null,
      explanation: `No mention of ${skillName} in the candidate's resume.`,
    };
  }
  const exp = expWithSkill(c, skillName);
  const hasInTech = exp?.technologies.includes(skillName);
  return {
    evidence: hasInTech
      ? `Uses ${skillName} at ${exp!.company} as ${exp!.title}; also listed in skills.`
      : `Lists ${skillName} in skills section.`,
    evidenceSource: hasInTech
      ? `${exp!.title} — ${exp!.company} — ${dateRange(exp!)}`
      : 'Skills section',
    explanation:
      result.status === 'STRONG_MATCH'
        ? `${skillName} is strongly evidenced across multiple roles.`
        : result.status === 'MATCH'
          ? `${skillName} is demonstrated in recent roles.`
          : `${skillName} appears with limited depth or recency.`,
  };
}

// ---------------------------------------------------------------------------
// parsedProfile builder — mirrors parsedProfileSchema (snake_case JSONB)
// ---------------------------------------------------------------------------

function buildParsedProfile(c: CandidateDef) {
  return {
    full_name: c.fullName,
    email: c.email,
    phone: c.phone,
    location: c.location,
    linkedin_url: c.linkedinUrl,
    current_title: c.currentTitle,
    current_employer: c.currentEmployer,
    years_of_experience: c.yearsOfExperience,
    skills: c.skills,
    experience: c.experience.map((e) => ({
      company: e.company,
      title: e.title,
      start_date: e.start,
      end_date: e.end,
      responsibilities: e.responsibilities,
      technologies: e.technologies,
      achievements: e.achievements,
    })),
    education: c.education.map((e) => ({
      institution: e.institution,
      degree: e.degree,
      field: e.field,
      start_date: e.start,
      end_date: e.end,
    })),
    certifications: c.certifications.map((c2) => ({
      name: c2.name,
      issuer: c2.issuer,
      date: c2.date,
    })),
    leadership_roles: c.experience
      .filter((e) => /lead|staff|principal|manager|head|director/i.test(e.title))
      .map((e) => `${e.title} at ${e.company}`),
  };
}

// ---------------------------------------------------------------------------
// 22 fictional candidates — distribution: 6 strong (90+), 7 good (80-89),
// 5 potential (70-79), 4 review (<70). All names and companies are fictional.
// ---------------------------------------------------------------------------

export const CANDIDATES: readonly CandidateDef[] = [
  // ---- 6 Strong Matches (90-100) -----------------------------------------
  {
    slug: 'sarah-chen',
    fullName: 'Sarah Chen',
    email: 'sarah.chen@example.test',
    phone: '415-555-0142',
    location: 'San Francisco, CA',
    linkedinUrl: 'https://linkedin.com/in/sarahchen',
    currentTitle: 'Senior Backend Engineer',
    currentEmployer: 'Lumina Cloud',
    yearsOfExperience: 8,
    skills: [
      'Python',
      'AWS',
      'PostgreSQL',
      'Kubernetes',
      'REST APIs',
      'Docker',
      'Redis',
      'CI/CD',
    ],
    experience: [
      {
        company: 'Lumina Cloud',
        title: 'Senior Backend Engineer',
        start: '2021-03',
        end: 'Present',
        responsibilities: [
          'Lead design of multi-tenant SaaS billing APIs serving 40M requests/day.',
          'Own Python services deployed on Kubernetes across AWS.',
        ],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'Kubernetes', 'Docker', 'Redis'],
        achievements: [
          'Cut p99 API latency 38% by reworking PostgreSQL indexes and connection pooling.',
        ],
      },
      {
        company: 'Vertex Pay',
        title: 'Backend Engineer',
        start: '2018-06',
        end: '2021-02',
        responsibilities: [
          'Built REST payment APIs in Python backed by PostgreSQL.',
          'Migrated services onto AWS with Terraform-managed infrastructure.',
        ],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Terraform'],
        achievements: [
          'Shipped idempotent payments pipeline reducing duplicate charges to near zero.',
        ],
      },
      {
        company: 'Helios Analytics',
        title: 'Software Engineer',
        start: '2016-07',
        end: '2018-05',
        responsibilities: ['Developed data ingestion services in Python.'],
        technologies: ['Python', 'PostgreSQL', 'Redis'],
        achievements: ['Automated nightly ETL replacing 12 hours of manual work.'],
      },
    ],
    education: [
      {
        institution: 'University of California, Berkeley',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2012',
        end: '2016',
      },
    ],
    certifications: [
      {
        name: 'AWS Certified Solutions Architect – Associate',
        issuer: 'Amazon Web Services',
        date: '2022-04',
      },
    ],
    results: {
      python: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      aws: { status: 'STRONG_MATCH', score: 94, confidence: 0.95 },
      rest: { status: 'MATCH', score: 90, confidence: 0.9 },
      postgres: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      backend5yrs: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      leadership: { status: 'MATCH', score: 86, confidence: 0.85 },
      cloudNative: { status: 'MATCH', score: 90, confidence: 0.9 },
      csDegree: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      kubernetes: { status: 'MATCH', score: 82, confidence: 0.8 },
      terraform: { status: 'PARTIAL_MATCH', score: 60, confidence: 0.6 },
      saas: { status: 'MATCH', score: 85, confidence: 0.85 },
    },
    matchStatus: 'SHORTLISTED',
    matchSummary:
      'Strong senior backend engineer with deep Python, AWS, and PostgreSQL, plus Kubernetes exposure and a CS degree.',
    areasToClarify: [
      'Depth of hands-on Kubernetes operations',
      'Terraform ownership vs. team usage',
    ],
  },
  {
    slug: 'marcus-williams',
    fullName: 'Marcus Williams',
    email: 'marcus.williams@example.test',
    phone: '206-555-0177',
    location: 'Seattle, WA',
    linkedinUrl: 'https://linkedin.com/in/marcuswilliams',
    currentTitle: 'Staff Software Engineer',
    currentEmployer: 'Nimbus Systems',
    yearsOfExperience: 10,
    skills: [
      'Python',
      'AWS',
      'Terraform',
      'REST APIs',
      'PostgreSQL',
      'Kubernetes',
      'Docker',
      'CI/CD',
      'Go',
    ],
    experience: [
      {
        company: 'Nimbus Systems',
        title: 'Staff Software Engineer',
        start: '2020-01',
        end: 'Present',
        responsibilities: [
          'Architect cloud-native platform serving 200+ internal services on AWS.',
          'Set technical direction for a team of 9 engineers.',
        ],
        technologies: ['Python', 'AWS', 'Kubernetes', 'Terraform', 'PostgreSQL', 'Go'],
        achievements: [
          'Reduced infrastructure spend 22% via Kubernetes right-sizing and Terraform modules.',
        ],
      },
      {
        company: 'Brightline Software',
        title: 'Senior Software Engineer',
        start: '2016-05',
        end: '2019-12',
        responsibilities: [
          'Designed REST APIs and event-driven services in Python.',
          'Owned AWS infrastructure with Terraform.',
        ],
        technologies: ['Python', 'AWS', 'Terraform', 'REST APIs', 'PostgreSQL'],
        achievements: ['Led migration from EC2 to EKS, improving deploy frequency 3x.'],
      },
      {
        company: 'Quanta Labs',
        title: 'Software Engineer',
        start: '2013-08',
        end: '2016-04',
        responsibilities: ['Built backend services and data pipelines in Python.'],
        technologies: ['Python', 'PostgreSQL', 'AWS'],
        achievements: ['Designed real-time analytics ingestion handling 50k events/sec.'],
      },
    ],
    education: [
      {
        institution: 'University of Washington',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2009',
        end: '2013',
      },
    ],
    certifications: [
      {
        name: 'AWS Certified Solutions Architect – Professional',
        issuer: 'Amazon Web Services',
        date: '2021-09',
      },
      {
        name: 'Certified Kubernetes Administrator (CKA)',
        issuer: 'Cloud Native Computing Foundation',
        date: '2022-06',
      },
    ],
    results: {
      python: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      aws: { status: 'STRONG_MATCH', score: 97, confidence: 0.97 },
      rest: { status: 'STRONG_MATCH', score: 94, confidence: 0.95 },
      postgres: { status: 'MATCH', score: 90, confidence: 0.9 },
      backend5yrs: { status: 'STRONG_MATCH', score: 98, confidence: 0.97 },
      leadership: { status: 'STRONG_MATCH', score: 93, confidence: 0.92 },
      cloudNative: { status: 'STRONG_MATCH', score: 94, confidence: 0.93 },
      csDegree: { status: 'MATCH', score: 90, confidence: 0.9 },
      kubernetes: { status: 'MATCH', score: 88, confidence: 0.88 },
      terraform: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      saas: { status: 'MATCH', score: 88, confidence: 0.88 },
    },
    matchStatus: 'SHORTLISTED',
    matchSummary:
      'Staff-level engineer with deep AWS, Python, REST APIs, and Terraform plus proven technical leadership.',
    areasToClarify: ['PostgreSQL tuning depth at scale'],
  },
  {
    slug: 'david-park',
    fullName: 'David Park',
    email: 'david.park@example.test',
    phone: '408-555-0119',
    location: 'San Jose, CA',
    linkedinUrl: 'https://linkedin.com/in/davidpark',
    currentTitle: 'Senior Platform Engineer',
    currentEmployer: 'Cobalt Robotics',
    yearsOfExperience: 7,
    skills: [
      'Python',
      'AWS',
      'Kubernetes',
      'PostgreSQL',
      'Docker',
      'Terraform',
      'gRPC',
      'Prometheus',
    ],
    experience: [
      {
        company: 'Cobalt Robotics',
        title: 'Senior Platform Engineer',
        start: '2021-09',
        end: 'Present',
        responsibilities: [
          'Operate Kubernetes platform on AWS for cloud-native robotic services.',
          'Own PostgreSQL clusters and observability stack.',
        ],
        technologies: [
          'Python',
          'AWS',
          'Kubernetes',
          'PostgreSQL',
          'Terraform',
          'Prometheus',
        ],
        achievements: [
          'Achieved 99.98% platform uptime via Kubernetes multi-AZ failover.',
        ],
      },
      {
        company: 'Orbit Commerce',
        title: 'Platform Engineer',
        start: '2018-04',
        end: '2021-08',
        responsibilities: [
          'Built distributed services in Python on AWS.',
          'Managed Kubernetes clusters and CI/CD pipelines.',
        ],
        technologies: ['Python', 'AWS', 'Kubernetes', 'PostgreSQL', 'Docker'],
        achievements: [
          'Reduced deploy time from 40 to 8 minutes with Kubernetes rolling releases.',
        ],
      },
      {
        company: 'Beacon Data',
        title: 'Backend Engineer',
        start: '2016-02',
        end: '2018-03',
        responsibilities: ['Developed PostgreSQL-backed APIs in Python.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Designed partitioning scheme for a 4TB events table.'],
      },
    ],
    education: [
      {
        institution: 'Stanford University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2012',
        end: '2016',
      },
    ],
    certifications: [
      {
        name: 'Certified Kubernetes Administrator (CKA)',
        issuer: 'Cloud Native Computing Foundation',
        date: '2023-02',
      },
    ],
    results: {
      python: { status: 'STRONG_MATCH', score: 94, confidence: 0.93 },
      aws: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      rest: { status: 'MATCH', score: 86, confidence: 0.85 },
      postgres: { status: 'STRONG_MATCH', score: 96, confidence: 0.96 },
      backend5yrs: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      leadership: { status: 'MATCH', score: 85, confidence: 0.85 },
      cloudNative: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      csDegree: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      kubernetes: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      terraform: { status: 'MATCH', score: 84, confidence: 0.85 },
      saas: { status: 'MATCH', score: 82, confidence: 0.82 },
    },
    matchStatus: 'SHORTLISTED',
    matchSummary:
      'Senior platform engineer with Kubernetes, AWS, and PostgreSQL mastery and cloud-native expertise.',
    areasToClarify: ['REST API design depth', 'SaaS product experience'],
  },
  {
    slug: 'priya-sharma',
    fullName: 'Priya Sharma',
    email: 'priya.sharma@example.test',
    phone: '512-555-0188',
    location: 'Austin, TX',
    linkedinUrl: 'https://linkedin.com/in/priyasharma',
    currentTitle: 'Lead Backend Engineer',
    currentEmployer: 'Meridian Health',
    yearsOfExperience: 9,
    skills: [
      'Python',
      'AWS',
      'PostgreSQL',
      'REST APIs',
      'Docker',
      'Redis',
      'Kafka',
      'CI/CD',
    ],
    experience: [
      {
        company: 'Meridian Health',
        title: 'Lead Backend Engineer',
        start: '2020-07',
        end: 'Present',
        responsibilities: [
          'Lead a team of 6 building HIPAA-compliant SaaS APIs in Python.',
          'Design PostgreSQL schemas and AWS infrastructure.',
        ],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Redis', 'Kafka'],
        achievements: [
          'Mentored 4 engineers to senior level; shipped FHIR API used by 30 hospitals.',
        ],
      },
      {
        company: 'Brightline Software',
        title: 'Senior Backend Engineer',
        start: '2017-03',
        end: '2020-06',
        responsibilities: ['Built REST APIs and event-driven services in Python on AWS.'],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'REST APIs'],
        achievements: ['Led move to event sourcing improving audit traceability.'],
      },
      {
        company: 'Quanta Labs',
        title: 'Software Engineer',
        start: '2014-09',
        end: '2017-02',
        responsibilities: ['Developed Python services and PostgreSQL data models.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Built reporting service adopted across 5 product teams.'],
      },
    ],
    education: [
      {
        institution: 'University of Texas at Austin',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2010',
        end: '2014',
      },
    ],
    certifications: [
      {
        name: 'AWS Certified Developer – Associate',
        issuer: 'Amazon Web Services',
        date: '2021-11',
      },
    ],
    results: {
      python: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      aws: { status: 'MATCH', score: 90, confidence: 0.9 },
      rest: { status: 'MATCH', score: 88, confidence: 0.88 },
      postgres: { status: 'STRONG_MATCH', score: 94, confidence: 0.94 },
      backend5yrs: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      leadership: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      cloudNative: { status: 'MATCH', score: 86, confidence: 0.86 },
      csDegree: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      kubernetes: { status: 'PARTIAL_MATCH', score: 65, confidence: 0.65 },
      terraform: { status: 'PARTIAL_MATCH', score: 55, confidence: 0.55 },
      saas: { status: 'MATCH', score: 85, confidence: 0.85 },
    },
    matchStatus: 'SHORTLISTED',
    matchSummary:
      'Lead backend engineer with strong Python, AWS, PostgreSQL, and team leadership; CS degree. Light on Kubernetes/Terraform.',
    areasToClarify: ['Hands-on Kubernetes and Terraform depth'],
  },
  {
    slug: 'james-okonkwo',
    fullName: 'James Okonkwo',
    email: 'james.okonkwo@example.test',
    phone: '617-555-0150',
    location: 'Boston, MA',
    linkedinUrl: 'https://linkedin.com/in/jamesokonkwo',
    currentTitle: 'Senior Software Engineer',
    currentEmployer: 'Orbit Commerce',
    yearsOfExperience: 8,
    skills: ['Python', 'AWS', 'REST APIs', 'Docker', 'PostgreSQL', 'Redis', 'CI/CD'],
    experience: [
      {
        company: 'Orbit Commerce',
        title: 'Senior Software Engineer',
        start: '2020-05',
        end: 'Present',
        responsibilities: [
          'Build multi-tenant SaaS checkout REST APIs in Python on AWS.',
          'Own PostgreSQL data models and caching layer.',
        ],
        technologies: ['Python', 'AWS', 'REST APIs', 'PostgreSQL', 'Redis', 'Docker'],
        achievements: ['Increased checkout conversion 7% via faster REST endpoints.'],
      },
      {
        company: 'Apex Fintech',
        title: 'Software Engineer',
        start: '2017-08',
        end: '2020-04',
        responsibilities: ['Developed Python REST APIs and AWS-backed services.'],
        technologies: ['Python', 'AWS', 'REST APIs', 'PostgreSQL'],
        achievements: ['Shipped real-time fraud-scoring API handling 2k req/s.'],
      },
      {
        company: 'Solstice Media',
        title: 'Software Engineer',
        start: '2015-06',
        end: '2017-07',
        responsibilities: ['Built Python backend services and REST integrations.'],
        technologies: ['Python', 'REST APIs'],
        achievements: ['Integrated 14 third-party content APIs.'],
      },
    ],
    education: [
      {
        institution: 'Northeastern University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2011',
        end: '2015',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'STRONG_MATCH', score: 95, confidence: 0.93 },
      aws: { status: 'MATCH', score: 91, confidence: 0.88 },
      rest: { status: 'STRONG_MATCH', score: 95, confidence: 0.92 },
      postgres: { status: 'MATCH', score: 89, confidence: 0.87 },
      backend5yrs: { status: 'STRONG_MATCH', score: 97, confidence: 0.95 },
      leadership: { status: 'MATCH', score: 91, confidence: 0.84 },
      cloudNative: { status: 'MATCH', score: 92, confidence: 0.85 },
      csDegree: { status: 'MATCH', score: 92, confidence: 0.88 },
      kubernetes: { status: 'PARTIAL_MATCH', score: 50, confidence: 0.6 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.8 },
      saas: { status: 'STRONG_MATCH', score: 94, confidence: 0.92 },
    },
    matchStatus: 'SHORTLISTED',
    matchSummary:
      'Senior engineer with strong Python, AWS, REST APIs, and clear SaaS experience; CS degree. Limited Kubernetes, no Terraform.',
    areasToClarify: ['Kubernetes and Terraform hands-on experience'],
  },
  {
    slug: 'elena-rodriguez',
    fullName: 'Elena Rodriguez',
    email: 'elena.rodriguez@example.test',
    phone: '303-555-0163',
    location: 'Denver, CO',
    linkedinUrl: 'https://linkedin.com/in/elenarodriguez',
    currentTitle: 'Principal Engineer',
    currentEmployer: 'Helios Analytics',
    yearsOfExperience: 12,
    skills: [
      'Python',
      'AWS',
      'PostgreSQL',
      'Kubernetes',
      'Terraform',
      'REST APIs',
      'Docker',
      'Kafka',
      'Go',
    ],
    experience: [
      {
        company: 'Helios Analytics',
        title: 'Principal Engineer',
        start: '2019-02',
        end: 'Present',
        responsibilities: [
          'Set architecture for cloud-native SaaS analytics platform on AWS.',
          'Lead technical direction across 4 teams; mentor senior engineers.',
        ],
        technologies: ['Python', 'AWS', 'Kubernetes', 'Terraform', 'PostgreSQL', 'Kafka'],
        achievements: [
          'Designed multi-region active-active architecture surviving a regional outage.',
        ],
      },
      {
        company: 'Lumina Cloud',
        title: 'Staff Software Engineer',
        start: '2015-04',
        end: '2019-01',
        responsibilities: [
          'Architected REST APIs and distributed services in Python on AWS.',
        ],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Docker'],
        achievements: ['Led platform redesign improving throughput 5x.'],
      },
      {
        company: 'Quanta Labs',
        title: 'Senior Software Engineer',
        start: '2012-01',
        end: '2015-03',
        responsibilities: ['Built Python data and backend services.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Created streaming aggregation framework adopted company-wide.'],
      },
      {
        company: 'Beacon Data',
        title: 'Software Engineer',
        start: '2009-07',
        end: '2011-12',
        responsibilities: ['Developed backend services in Python.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Automated data quality reporting pipeline.'],
      },
    ],
    education: [
      {
        institution: 'Massachusetts Institute of Technology',
        degree: 'M.S.',
        field: 'Computer Science',
        start: '2007',
        end: '2009',
      },
      {
        institution: 'University of Colorado Boulder',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2003',
        end: '2007',
      },
    ],
    certifications: [
      {
        name: 'AWS Certified Solutions Architect – Professional',
        issuer: 'Amazon Web Services',
        date: '2020-03',
      },
    ],
    results: {
      python: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      aws: { status: 'STRONG_MATCH', score: 97, confidence: 0.97 },
      rest: { status: 'STRONG_MATCH', score: 93, confidence: 0.93 },
      postgres: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
      backend5yrs: { status: 'STRONG_MATCH', score: 99, confidence: 0.98 },
      leadership: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      cloudNative: { status: 'STRONG_MATCH', score: 96, confidence: 0.95 },
      csDegree: { status: 'STRONG_MATCH', score: 97, confidence: 0.97 },
      kubernetes: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      terraform: { status: 'STRONG_MATCH', score: 93, confidence: 0.93 },
      saas: { status: 'STRONG_MATCH', score: 95, confidence: 0.95 },
    },
    matchStatus: 'SHORTLISTED',
    matchSummary:
      'Principal engineer with 12 years, deep AWS architecture, Python, PostgreSQL, Kubernetes, Terraform, and strong leadership.',
    areasToClarify: [],
  },

  // ---- 7 Good Matches (80-89) --------------------------------------------
  {
    slug: 'alex-thompson',
    fullName: 'Alex Thompson',
    email: 'alex.thompson@example.test',
    phone: '628-555-0124',
    location: 'San Francisco, CA',
    linkedinUrl: 'https://linkedin.com/in/alexthompson',
    currentTitle: 'Senior Backend Engineer',
    currentEmployer: 'Brightline Software',
    yearsOfExperience: 6,
    skills: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Docker', 'Redis', 'CI/CD'],
    experience: [
      {
        company: 'Brightline Software',
        title: 'Senior Backend Engineer',
        start: '2021-08',
        end: 'Present',
        responsibilities: [
          'Build Python REST APIs on AWS backed by PostgreSQL.',
          'Optimize database queries and caching.',
        ],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Redis'],
        achievements: ['Reduced average API response time 25%.'],
      },
      {
        company: 'Orbit Commerce',
        title: 'Backend Engineer',
        start: '2018-09',
        end: '2021-07',
        responsibilities: ['Developed Python services and REST integrations on AWS.'],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'REST APIs'],
        achievements: ['Shipped order management API used by 3 teams.'],
      },
      {
        company: 'Solstice Media',
        title: 'Software Engineer',
        start: '2016-06',
        end: '2018-08',
        responsibilities: ['Built Python backend services.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Automated content publishing workflow.'],
      },
    ],
    education: [
      {
        institution: 'University of California, Davis',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2012',
        end: '2016',
      },
    ],
    certifications: [
      {
        name: 'AWS Certified Developer – Associate',
        issuer: 'Amazon Web Services',
        date: '2022-05',
      },
    ],
    results: {
      python: { status: 'STRONG_MATCH', score: 92, confidence: 0.9 },
      aws: { status: 'MATCH', score: 88, confidence: 0.85 },
      rest: { status: 'MATCH', score: 86, confidence: 0.85 },
      postgres: { status: 'MATCH', score: 88, confidence: 0.88 },
      backend5yrs: { status: 'MATCH', score: 88, confidence: 0.9 },
      leadership: { status: 'MATCH', score: 82, confidence: 0.8 },
      cloudNative: { status: 'MATCH', score: 84, confidence: 0.82 },
      csDegree: { status: 'MATCH', score: 88, confidence: 0.88 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      terraform: { status: 'PARTIAL_MATCH', score: 55, confidence: 0.55 },
      saas: { status: 'MATCH', score: 80, confidence: 0.8 },
    },
    matchStatus: 'REVIEWED',
    matchSummary:
      'Solid senior backend engineer with Python, AWS, PostgreSQL, and REST APIs. No Kubernetes experience.',
    areasToClarify: ['Kubernetes experience', 'Terraform depth'],
  },
  {
    slug: 'nina-patel',
    fullName: 'Nina Patel',
    email: 'nina.patel@example.test',
    phone: '480-555-0191',
    location: 'Phoenix, AZ',
    linkedinUrl: 'https://linkedin.com/in/ninapatel',
    currentTitle: 'Software Engineer III',
    currentEmployer: 'Vantage Retail',
    yearsOfExperience: 7,
    skills: ['Python', 'REST APIs', 'PostgreSQL', 'Docker', 'Redis', 'CI/CD'],
    experience: [
      {
        company: 'Vantage Retail',
        title: 'Software Engineer III',
        start: '2021-04',
        end: 'Present',
        responsibilities: [
          'Build Python REST APIs backed by PostgreSQL for retail platform.',
          'Some AWS deployment work.',
        ],
        technologies: ['Python', 'REST APIs', 'PostgreSQL', 'Docker', 'Redis'],
        achievements: ['Led inventory API redesign adopted across product.'],
      },
      {
        company: 'Summit Insurance',
        title: 'Software Engineer II',
        start: '2018-03',
        end: '2021-03',
        responsibilities: ['Developed Python services and REST integrations.'],
        technologies: ['Python', 'REST APIs', 'PostgreSQL'],
        achievements: ['Built claims intake API reducing manual entry 40%.'],
      },
      {
        company: 'Haven Education',
        title: 'Software Engineer',
        start: '2016-07',
        end: '2018-02',
        responsibilities: ['Built Python backend services.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Automated student roster sync.'],
      },
    ],
    education: [
      {
        institution: 'Arizona State University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2012',
        end: '2016',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'STRONG_MATCH', score: 90, confidence: 0.9 },
      aws: { status: 'MATCH', score: 78, confidence: 0.7 },
      rest: { status: 'STRONG_MATCH', score: 90, confidence: 0.9 },
      postgres: { status: 'MATCH', score: 86, confidence: 0.86 },
      backend5yrs: { status: 'MATCH', score: 90, confidence: 0.9 },
      leadership: { status: 'MATCH', score: 80, confidence: 0.78 },
      cloudNative: { status: 'MATCH', score: 82, confidence: 0.78 },
      csDegree: { status: 'MATCH', score: 85, confidence: 0.85 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'MATCH', score: 85, confidence: 0.82 },
    },
    matchStatus: 'REVIEWED',
    matchSummary:
      'Strong Python, REST APIs, and PostgreSQL with 7 years; AWS experience is basic. No Kubernetes or Terraform.',
    areasToClarify: ['Depth of AWS experience', 'Kubernetes and Terraform'],
  },
  {
    slug: 'ryan-kim',
    fullName: 'Ryan Kim',
    email: 'ryan.kim@example.test',
    phone: '503-555-0133',
    location: 'Portland, OR',
    linkedinUrl: 'https://linkedin.com/in/ryankim',
    currentTitle: 'Backend Engineer',
    currentEmployer: 'Cascade Mobility',
    yearsOfExperience: 5,
    skills: ['Python', 'AWS', 'REST APIs', 'Docker', 'Redis', 'CI/CD'],
    experience: [
      {
        company: 'Cascade Mobility',
        title: 'Backend Engineer',
        start: '2021-10',
        end: 'Present',
        responsibilities: [
          'Build Python REST APIs on AWS for mobility platform.',
          'Light PostgreSQL usage.',
        ],
        technologies: ['Python', 'AWS', 'REST APIs', 'Docker'],
        achievements: ['Shipped routing API improving ETA accuracy.'],
      },
      {
        company: 'Pinnacle Logistics',
        title: 'Software Engineer',
        start: '2019-06',
        end: '2021-09',
        responsibilities: ['Developed Python services and REST integrations on AWS.'],
        technologies: ['Python', 'AWS', 'REST APIs'],
        achievements: ['Built shipment tracking API.'],
      },
      {
        company: 'Beacon Data',
        title: 'Junior Software Engineer',
        start: '2018-01',
        end: '2019-05',
        responsibilities: ['Maintained Python backend services.'],
        technologies: ['Python'],
        achievements: ['Fixed long-standing data sync bugs.'],
      },
    ],
    education: [
      {
        institution: 'Oregon State University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2014',
        end: '2018',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'STRONG_MATCH', score: 91, confidence: 0.9 },
      aws: { status: 'MATCH', score: 88, confidence: 0.85 },
      rest: { status: 'STRONG_MATCH', score: 91, confidence: 0.9 },
      postgres: { status: 'PARTIAL_MATCH', score: 68, confidence: 0.65 },
      backend5yrs: { status: 'MATCH', score: 87, confidence: 0.88 },
      leadership: { status: 'MATCH', score: 78, confidence: 0.72 },
      cloudNative: { status: 'MATCH', score: 84, confidence: 0.8 },
      csDegree: { status: 'MATCH', score: 85, confidence: 0.85 },
      kubernetes: { status: 'PARTIAL_MATCH', score: 55, confidence: 0.55 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'MATCH', score: 78, confidence: 0.75 },
    },
    matchStatus: 'REVIEWED',
    matchSummary:
      'Good Python, AWS, and REST APIs with 5 years; PostgreSQL depth is limited. Some Kubernetes exposure, no Terraform.',
    areasToClarify: ['PostgreSQL depth at scale', 'Terraform experience'],
  },
  {
    slug: 'sophia-martinez',
    fullName: 'Sophia Martinez',
    email: 'sophia.martinez@example.test',
    phone: '305-555-0166',
    location: 'Miami, FL',
    linkedinUrl: 'https://linkedin.com/in/sophiamartinez',
    currentTitle: 'Senior Developer',
    currentEmployer: 'Apex Fintech',
    yearsOfExperience: 8,
    skills: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Docker', 'Redis'],
    experience: [
      {
        company: 'Apex Fintech',
        title: 'Senior Developer',
        start: '2020-09',
        end: 'Present',
        responsibilities: [
          'Build Python REST APIs on AWS with PostgreSQL.',
          'Individual contributor; no direct reports.',
        ],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Redis'],
        achievements: ['Optimized PostgreSQL queries saving 30% on infra.'],
      },
      {
        company: 'Summit Insurance',
        title: 'Software Engineer',
        start: '2017-04',
        end: '2020-08',
        responsibilities: ['Developed Python services on AWS.'],
        technologies: ['Python', 'AWS', 'PostgreSQL'],
        achievements: ['Built policy rating engine.'],
      },
      {
        company: 'Haven Education',
        title: 'Software Engineer',
        start: '2015-06',
        end: '2017-03',
        responsibilities: ['Maintained Python backend services.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Migrated reporting to async jobs.'],
      },
    ],
    education: [
      {
        institution: 'Florida International University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2011',
        end: '2015',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'STRONG_MATCH', score: 91, confidence: 0.9 },
      aws: { status: 'MATCH', score: 88, confidence: 0.85 },
      rest: { status: 'MATCH', score: 84, confidence: 0.82 },
      postgres: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      backend5yrs: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      leadership: { status: 'PARTIAL_MATCH', score: 55, confidence: 0.55 },
      cloudNative: { status: 'MATCH', score: 82, confidence: 0.78 },
      csDegree: { status: 'MATCH', score: 86, confidence: 0.86 },
      kubernetes: { status: 'PARTIAL_MATCH', score: 50, confidence: 0.5 },
      terraform: { status: 'PARTIAL_MATCH', score: 50, confidence: 0.5 },
      saas: { status: 'MATCH', score: 82, confidence: 0.8 },
    },
    matchStatus: 'REVIEWED',
    matchSummary:
      'Experienced senior developer with strong Python, AWS, and PostgreSQL. Lacks formal technical leadership.',
    areasToClarify: [
      'Formal technical leadership experience',
      'Kubernetes and Terraform depth',
    ],
  },
  {
    slug: 'kevin-nguyen',
    fullName: 'Kevin Nguyen',
    email: 'kevin.nguyen@example.test',
    phone: '213-555-0108',
    location: 'Los Angeles, CA',
    linkedinUrl: 'https://linkedin.com/in/kevinnguyen',
    currentTitle: 'Platform Engineer',
    currentEmployer: 'Lumina Cloud',
    yearsOfExperience: 6,
    skills: ['AWS', 'Python', 'Kubernetes', 'Terraform', 'Docker', 'Prometheus', 'gRPC'],
    experience: [
      {
        company: 'Lumina Cloud',
        title: 'Platform Engineer',
        start: '2021-05',
        end: 'Present',
        responsibilities: [
          'Operate Kubernetes platform on AWS with Terraform.',
          'Build internal services in Python; limited REST API design.',
        ],
        technologies: ['AWS', 'Kubernetes', 'Terraform', 'Python', 'Docker'],
        achievements: ['Standardized Terraform modules across 12 teams.'],
      },
      {
        company: 'Cobalt Robotics',
        title: 'DevOps Engineer',
        start: '2018-07',
        end: '2021-04',
        responsibilities: ['Managed AWS infrastructure and Kubernetes clusters.'],
        technologies: ['AWS', 'Kubernetes', 'Terraform', 'Python'],
        achievements: ['Cut incident response time 40% with better observability.'],
      },
      {
        company: 'Forge Industrial',
        title: 'Software Engineer',
        start: '2016-08',
        end: '2018-06',
        responsibilities: ['Wrote Python automation and tooling.'],
        technologies: ['Python', 'AWS'],
        achievements: ['Automated factory data collection.'],
      },
    ],
    education: [
      {
        institution: 'University of California, Los Angeles',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2012',
        end: '2016',
      },
    ],
    certifications: [
      {
        name: 'Certified Kubernetes Administrator (CKA)',
        issuer: 'Cloud Native Computing Foundation',
        date: '2022-08',
      },
    ],
    results: {
      python: { status: 'MATCH', score: 88, confidence: 0.85 },
      aws: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      rest: { status: 'PARTIAL_MATCH', score: 65, confidence: 0.6 },
      postgres: { status: 'MATCH', score: 82, confidence: 0.8 },
      backend5yrs: { status: 'MATCH', score: 88, confidence: 0.88 },
      leadership: { status: 'MATCH', score: 80, confidence: 0.78 },
      cloudNative: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      csDegree: { status: 'MATCH', score: 84, confidence: 0.84 },
      kubernetes: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      terraform: { status: 'MATCH', score: 82, confidence: 0.82 },
      saas: { status: 'MATCH', score: 80, confidence: 0.78 },
    },
    matchStatus: 'REVIEWED',
    matchSummary:
      'Strong platform engineer with AWS, Kubernetes, and Terraform. Gaps in REST API design and product backend depth.',
    areasToClarify: ['REST API design experience', 'PostgreSQL depth'],
  },
  {
    slug: 'lisa-chang',
    fullName: 'Lisa Chang',
    email: 'lisa.chang@example.test',
    phone: '425-555-0155',
    location: 'Bellevue, WA',
    linkedinUrl: 'https://linkedin.com/in/lisachang',
    currentTitle: 'Senior Backend Developer',
    currentEmployer: 'Meridian Health',
    yearsOfExperience: 7,
    skills: ['Python', 'PostgreSQL', 'REST APIs', 'Docker', 'Redis', 'CI/CD'],
    experience: [
      {
        company: 'Meridian Health',
        title: 'Senior Backend Developer',
        start: '2021-02',
        end: 'Present',
        responsibilities: [
          'Build Python REST APIs backed by PostgreSQL.',
          'Light AWS usage; deployments mostly managed by platform team.',
        ],
        technologies: ['Python', 'PostgreSQL', 'REST APIs', 'Redis', 'Docker'],
        achievements: ['Redesigned patient scheduling API.'],
      },
      {
        company: 'Haven Education',
        title: 'Backend Developer',
        start: '2018-05',
        end: '2021-01',
        responsibilities: ['Developed Python services and REST APIs with PostgreSQL.'],
        technologies: ['Python', 'PostgreSQL', 'REST APIs'],
        achievements: ['Built gradebook API used district-wide.'],
      },
      {
        company: 'Solstice Media',
        title: 'Software Developer',
        start: '2016-09',
        end: '2018-04',
        responsibilities: ['Maintained Python backend services.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Migrated legacy reporting service.'],
      },
    ],
    education: [
      {
        institution: 'University of Washington',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2012',
        end: '2016',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'STRONG_MATCH', score: 91, confidence: 0.9 },
      aws: { status: 'PARTIAL_MATCH', score: 68, confidence: 0.6 },
      rest: { status: 'STRONG_MATCH', score: 90, confidence: 0.9 },
      postgres: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      backend5yrs: { status: 'MATCH', score: 89, confidence: 0.88 },
      leadership: { status: 'PARTIAL_MATCH', score: 72, confidence: 0.65 },
      cloudNative: { status: 'PARTIAL_MATCH', score: 72, confidence: 0.65 },
      csDegree: { status: 'MATCH', score: 85, confidence: 0.85 },
      kubernetes: { status: 'PARTIAL_MATCH', score: 50, confidence: 0.5 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'PARTIAL_MATCH', score: 68, confidence: 0.65 },
    },
    matchStatus: 'REVIEWED',
    matchSummary:
      'Strong Python, PostgreSQL, and REST APIs with 7 years. AWS experience is light; no Terraform and minimal Kubernetes.',
    areasToClarify: ['AWS depth', 'Kubernetes and Terraform', 'SaaS product experience'],
  },
  {
    slug: 'daniel-brooks',
    fullName: 'Daniel Brooks',
    email: 'daniel.brooks@example.test',
    phone: '312-555-0172',
    location: 'Chicago, IL',
    linkedinUrl: 'https://linkedin.com/in/danielbrooks',
    currentTitle: 'Software Engineer',
    currentEmployer: 'Pinnacle Logistics',
    yearsOfExperience: 6,
    skills: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Docker'],
    experience: [
      {
        company: 'Pinnacle Logistics',
        title: 'Software Engineer',
        start: '2021-07',
        end: 'Present',
        responsibilities: [
          'Build Python services; AWS and PostgreSQL appear in skills and tooling.',
          'Contribute to REST endpoints under tech lead direction.',
        ],
        technologies: ['Python', 'AWS', 'PostgreSQL', 'REST APIs', 'Docker'],
        achievements: ['Shipped carrier integration service.'],
      },
      {
        company: 'Forge Industrial',
        title: 'Software Engineer',
        start: '2018-08',
        end: '2021-06',
        responsibilities: ['Maintained Python backend services on AWS.'],
        technologies: ['Python', 'AWS', 'PostgreSQL'],
        achievements: ['Built equipment telemetry ingest.'],
      },
      {
        company: 'Beacon Data',
        title: 'Junior Software Engineer',
        start: '2016-10',
        end: '2018-07',
        responsibilities: ['Wrote Python data tooling.'],
        technologies: ['Python'],
        achievements: ['Automated weekly data exports.'],
      },
    ],
    education: [
      {
        institution: 'University of Illinois Urbana-Champaign',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2012',
        end: '2016',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'MATCH', score: 86, confidence: 0.82 },
      aws: { status: 'MATCH', score: 85, confidence: 0.8 },
      rest: { status: 'MATCH', score: 80, confidence: 0.75 },
      postgres: { status: 'MATCH', score: 78, confidence: 0.75 },
      backend5yrs: { status: 'MATCH', score: 87, confidence: 0.85 },
      leadership: { status: 'MATCH', score: 76, confidence: 0.7 },
      cloudNative: { status: 'MATCH', score: 78, confidence: 0.72 },
      csDegree: { status: 'MATCH', score: 84, confidence: 0.84 },
      kubernetes: { status: 'PARTIAL_MATCH', score: 45, confidence: 0.45 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'MATCH', score: 72, confidence: 0.68 },
    },
    matchStatus: 'REVIEWED',
    matchSummary:
      'Capable software engineer with Python and AWS across 6 years; skills are listed more than deeply demonstrated. No Terraform.',
    areasToClarify: [
      'Depth of PostgreSQL and REST API ownership',
      'Kubernetes and Terraform',
    ],
  },

  // ---- 5 Potential Matches (70-79) ---------------------------------------
  {
    slug: 'maria-garcia',
    fullName: 'Maria Garcia',
    email: 'maria.garcia@example.test',
    phone: '702-555-0149',
    location: 'Las Vegas, NV',
    linkedinUrl: 'https://linkedin.com/in/mariagarcia',
    currentTitle: 'Full Stack Developer',
    currentEmployer: 'Vantage Retail',
    yearsOfExperience: 5,
    skills: ['Python', 'JavaScript', 'React', 'PostgreSQL', 'AWS', 'Docker', 'REST APIs'],
    experience: [
      {
        company: 'Vantage Retail',
        title: 'Full Stack Developer',
        start: '2021-11',
        end: 'Present',
        responsibilities: [
          'Build React frontends and some Python back-end services.',
          'Basic AWS deployments; PostgreSQL for product catalog.',
        ],
        technologies: ['Python', 'React', 'PostgreSQL', 'AWS', 'REST APIs'],
        achievements: ['Shipped storefront search with Python back-end.'],
      },
      {
        company: 'Haven Education',
        title: 'Web Developer',
        start: '2019-05',
        end: '2021-10',
        responsibilities: ['Full stack work; occasional Python services.'],
        technologies: ['Python', 'JavaScript', 'PostgreSQL'],
        achievements: ['Built teacher portal front end.'],
      },
      {
        company: 'Solstice Media',
        title: 'Junior Web Developer',
        start: '2017-08',
        end: '2019-04',
        responsibilities: ['Frontend and light backend tasks.'],
        technologies: ['JavaScript', 'Python'],
        achievements: ['Maintained marketing site integrations.'],
      },
    ],
    education: [
      {
        institution: 'University of Nevada, Las Vegas',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2013',
        end: '2017',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'MATCH', score: 84, confidence: 0.78 },
      aws: { status: 'PARTIAL_MATCH', score: 74, confidence: 0.6 },
      rest: { status: 'MATCH', score: 82, confidence: 0.72 },
      postgres: { status: 'PARTIAL_MATCH', score: 76, confidence: 0.7 },
      backend5yrs: { status: 'MATCH', score: 85, confidence: 0.8 },
      leadership: { status: 'PARTIAL_MATCH', score: 66, confidence: 0.55 },
      cloudNative: { status: 'PARTIAL_MATCH', score: 70, confidence: 0.55 },
      csDegree: { status: 'MATCH', score: 84, confidence: 0.84 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'PARTIAL_MATCH', score: 62, confidence: 0.55 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'Full stack developer with 5 years and some Python back-end plus AWS basics. Backend depth and cloud-native experience are limited.',
    areasToClarify: [
      'Backend vs. frontend split',
      'AWS and cloud-native depth',
      'Kubernetes and Terraform',
    ],
  },
  {
    slug: 'tom-baker',
    fullName: 'Tom Baker',
    email: 'tom.baker@example.test',
    phone: '720-555-0117',
    location: 'Denver, CO',
    linkedinUrl: 'https://linkedin.com/in/tombaker',
    currentTitle: 'Backend Developer',
    currentEmployer: 'Summit Insurance',
    yearsOfExperience: 4,
    skills: ['Python', 'PostgreSQL', 'REST APIs', 'Docker', 'Redis'],
    experience: [
      {
        company: 'Summit Insurance',
        title: 'Backend Developer',
        start: '2022-01',
        end: 'Present',
        responsibilities: [
          'Build Python REST APIs backed by PostgreSQL.',
          'Limited AWS usage; no cloud-native ownership.',
        ],
        technologies: ['Python', 'PostgreSQL', 'REST APIs', 'Redis'],
        achievements: ['Shipped claims lookup API.'],
      },
      {
        company: 'Forge Industrial',
        title: 'Software Developer',
        start: '2019-09',
        end: '2021-12',
        responsibilities: ['Maintained Python backend services with PostgreSQL.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Built equipment status API.'],
      },
      {
        company: 'Beacon Data',
        title: 'Junior Developer',
        start: '2018-06',
        end: '2019-08',
        responsibilities: ['Wrote Python data tooling.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Automated monthly reconciliation.'],
      },
    ],
    education: [
      {
        institution: 'Colorado State University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2014',
        end: '2018',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'MATCH', score: 88, confidence: 0.85 },
      aws: { status: 'PARTIAL_MATCH', score: 66, confidence: 0.55 },
      rest: { status: 'MATCH', score: 82, confidence: 0.8 },
      postgres: { status: 'STRONG_MATCH', score: 90, confidence: 0.88 },
      backend5yrs: { status: 'PARTIAL_MATCH', score: 74, confidence: 0.7 },
      leadership: { status: 'PARTIAL_MATCH', score: 55, confidence: 0.5 },
      cloudNative: { status: 'PARTIAL_MATCH', score: 70, confidence: 0.55 },
      csDegree: { status: 'MATCH', score: 85, confidence: 0.85 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'PARTIAL_MATCH', score: 60, confidence: 0.5 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'Backend developer with strong Python and PostgreSQL but only 4 years. Limited AWS, no leadership, no Kubernetes or Terraform.',
    areasToClarify: [
      'Years of experience toward the 5-year requirement',
      'AWS depth',
      'Leadership and cloud-native experience',
    ],
  },
  {
    slug: 'rachel-green',
    fullName: 'Rachel Green',
    email: 'rachel.green@example.test',
    phone: '646-555-0183',
    location: 'New York, NY',
    linkedinUrl: 'https://linkedin.com/in/rachelgreen',
    currentTitle: 'Software Engineer',
    currentEmployer: 'Driftwave',
    yearsOfExperience: 3,
    skills: ['Python', 'REST APIs', 'PostgreSQL', 'Docker', 'JavaScript'],
    experience: [
      {
        company: 'Driftwave',
        title: 'Software Engineer',
        start: '2022-06',
        end: 'Present',
        responsibilities: [
          'Build Python REST APIs; early-career contributor.',
          'Some PostgreSQL work under senior guidance.',
        ],
        technologies: ['Python', 'REST APIs', 'PostgreSQL', 'Docker'],
        achievements: ['Shipped webhook receiver service.'],
      },
      {
        company: 'Haven Education',
        title: 'Junior Software Engineer',
        start: '2020-07',
        end: '2022-05',
        responsibilities: ['Maintained Python services and REST integrations.'],
        technologies: ['Python', 'REST APIs'],
        achievements: ['Fixed recurring sync failures.'],
      },
    ],
    education: [
      {
        institution: 'New York University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2017',
        end: '2020',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'MATCH', score: 90, confidence: 0.82 },
      aws: { status: 'PARTIAL_MATCH', score: 70, confidence: 0.5 },
      rest: { status: 'STRONG_MATCH', score: 88, confidence: 0.82 },
      postgres: { status: 'PARTIAL_MATCH', score: 76, confidence: 0.65 },
      backend5yrs: { status: 'PARTIAL_MATCH', score: 72, confidence: 0.6 },
      leadership: { status: 'PARTIAL_MATCH', score: 56, confidence: 0.45 },
      cloudNative: { status: 'PARTIAL_MATCH', score: 68, confidence: 0.5 },
      csDegree: { status: 'MATCH', score: 86, confidence: 0.86 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'PARTIAL_MATCH', score: 60, confidence: 0.5 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'Early-career software engineer (3 years) with good Python and REST APIs. Gaps in AWS, cloud-native, leadership, and seniority.',
    areasToClarify: [
      'Years of experience toward the 5-year requirement',
      'AWS and cloud-native depth',
      'Leadership experience',
    ],
  },
  {
    slug: 'amir-hassan',
    fullName: 'Amir Hassan',
    email: 'amir.hassan@example.test',
    phone: '469-555-0129',
    location: 'Dallas, TX',
    linkedinUrl: 'https://linkedin.com/in/amirhassan',
    currentTitle: 'DevOps Engineer',
    currentEmployer: 'Lumina Cloud',
    yearsOfExperience: 6,
    skills: ['AWS', 'Kubernetes', 'Terraform', 'Python', 'Docker', 'Prometheus', 'CI/CD'],
    experience: [
      {
        company: 'Lumina Cloud',
        title: 'DevOps Engineer',
        start: '2021-03',
        end: 'Present',
        responsibilities: [
          'Operate AWS and Kubernetes platform with Terraform.',
          'Some Python automation; limited product backend development.',
        ],
        technologies: ['AWS', 'Kubernetes', 'Terraform', 'Python', 'Docker'],
        achievements: ['Built self-service deploy pipeline adopted by 8 teams.'],
      },
      {
        company: 'Cobalt Robotics',
        title: 'Site Reliability Engineer',
        start: '2018-08',
        end: '2021-02',
        responsibilities: ['Managed Kubernetes clusters and AWS infrastructure.'],
        technologies: ['AWS', 'Kubernetes', 'Terraform', 'Python'],
        achievements: ['Reduced cluster sprawl 30%.'],
      },
      {
        company: 'Forge Industrial',
        title: 'Systems Engineer',
        start: '2016-09',
        end: '2018-07',
        responsibilities: ['Wrote Python automation and provisioning scripts.'],
        technologies: ['Python', 'AWS'],
        achievements: ['Automated server provisioning.'],
      },
    ],
    education: [
      {
        institution: 'University of Texas at Dallas',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2012',
        end: '2016',
      },
    ],
    certifications: [
      {
        name: 'AWS Certified DevOps Engineer – Professional',
        issuer: 'Amazon Web Services',
        date: '2022-10',
      },
      {
        name: 'Certified Kubernetes Administrator (CKA)',
        issuer: 'Cloud Native Computing Foundation',
        date: '2023-01',
      },
    ],
    results: {
      python: { status: 'PARTIAL_MATCH', score: 68, confidence: 0.6 },
      aws: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      rest: { status: 'PARTIAL_MATCH', score: 64, confidence: 0.5 },
      postgres: { status: 'PARTIAL_MATCH', score: 62, confidence: 0.55 },
      backend5yrs: { status: 'PARTIAL_MATCH', score: 70, confidence: 0.6 },
      leadership: { status: 'MATCH', score: 80, confidence: 0.75 },
      cloudNative: { status: 'STRONG_MATCH', score: 92, confidence: 0.9 },
      csDegree: { status: 'MATCH', score: 82, confidence: 0.82 },
      kubernetes: { status: 'STRONG_MATCH', score: 94, confidence: 0.93 },
      terraform: { status: 'STRONG_MATCH', score: 92, confidence: 0.92 },
      saas: { status: 'MATCH', score: 78, confidence: 0.7 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'Strong DevOps engineer with AWS, Kubernetes, and Terraform. Less Python product-backend and REST API development experience.',
    areasToClarify: [
      'Python backend development depth',
      'REST API design',
      'PostgreSQL depth',
    ],
  },
  {
    slug: 'olivia-white',
    fullName: 'Olivia White',
    email: 'olivia.white@example.test',
    phone: '602-555-0104',
    location: 'Phoenix, AZ',
    linkedinUrl: 'https://linkedin.com/in/oliviawhite',
    currentTitle: 'Junior Backend Engineer',
    currentEmployer: 'Haven Education',
    yearsOfExperience: 2,
    skills: ['Python', 'PostgreSQL', 'Docker', 'REST APIs'],
    experience: [
      {
        company: 'Haven Education',
        title: 'Junior Backend Engineer',
        start: '2023-01',
        end: 'Present',
        responsibilities: [
          'Build Python REST APIs backed by PostgreSQL.',
          'Early-career; works under senior engineer guidance.',
        ],
        technologies: ['Python', 'PostgreSQL', 'REST APIs', 'Docker'],
        achievements: ['Shipped assignment submission API.'],
      },
      {
        company: 'Beacon Data',
        title: 'Software Engineering Intern',
        start: '2022-05',
        end: '2022-12',
        responsibilities: ['Wrote Python data tooling and tests.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Added test coverage to ingest service.'],
      },
    ],
    education: [
      {
        institution: 'Arizona State University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2019',
        end: '2022',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'MATCH', score: 90, confidence: 0.78 },
      aws: { status: 'PARTIAL_MATCH', score: 58, confidence: 0.4 },
      rest: { status: 'MATCH', score: 78, confidence: 0.7 },
      postgres: { status: 'MATCH', score: 88, confidence: 0.8 },
      backend5yrs: { status: 'PARTIAL_MATCH', score: 72, confidence: 0.55 },
      leadership: { status: 'PARTIAL_MATCH', score: 60, confidence: 0.4 },
      cloudNative: { status: 'PARTIAL_MATCH', score: 68, confidence: 0.45 },
      csDegree: { status: 'MATCH', score: 90, confidence: 0.9 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'PARTIAL_MATCH', score: 52, confidence: 0.4 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'Junior backend engineer (2 years) with solid Python and PostgreSQL and a CS degree. Too junior for a senior role; no AWS, Kubernetes, or Terraform.',
    areasToClarify: [
      'Years of experience toward the 5-year requirement',
      'AWS, Kubernetes, and Terraform',
      'Leadership experience',
    ],
  },

  // ---- 4 Review Required (<70) -------------------------------------------
  {
    slug: 'jake-miller',
    fullName: 'Jake Miller',
    email: 'jake.miller@example.test',
    phone: '317-555-0161',
    location: 'Indianapolis, IN',
    linkedinUrl: 'https://linkedin.com/in/jakemiller',
    currentTitle: 'Frontend Developer',
    currentEmployer: 'Solstice Media',
    yearsOfExperience: 7,
    skills: ['JavaScript', 'React', 'TypeScript', 'Python', 'AWS', 'HTML', 'CSS'],
    experience: [
      {
        company: 'Solstice Media',
        title: 'Frontend Developer',
        start: '2020-04',
        end: 'Present',
        responsibilities: [
          'Build React/TypeScript frontends.',
          'Minimal backend work; some Python tooling.',
        ],
        technologies: ['JavaScript', 'React', 'TypeScript', 'Python'],
        achievements: ['Led frontend redesign of media platform.'],
      },
      {
        company: 'Orbit Commerce',
        title: 'Frontend Developer',
        start: '2017-06',
        end: '2020-03',
        responsibilities: ['Built storefront frontends in React.'],
        technologies: ['JavaScript', 'React', 'AWS'],
        achievements: ['Improved Lighthouse scores across storefront.'],
      },
      {
        company: 'Haven Education',
        title: 'Web Developer',
        start: '2015-08',
        end: '2017-05',
        responsibilities: ['Built marketing and portal frontends.'],
        technologies: ['JavaScript', 'HTML', 'CSS'],
        achievements: ['Shipped responsive portal redesign.'],
      },
    ],
    education: [
      {
        institution: 'Purdue University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2011',
        end: '2015',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'PARTIAL_MATCH', score: 60, confidence: 0.45 },
      aws: { status: 'PARTIAL_MATCH', score: 35, confidence: 0.35 },
      rest: { status: 'PARTIAL_MATCH', score: 55, confidence: 0.4 },
      postgres: { status: 'PARTIAL_MATCH', score: 40, confidence: 0.35 },
      backend5yrs: { status: 'PARTIAL_MATCH', score: 60, confidence: 0.4 },
      leadership: { status: 'MATCH', score: 65, confidence: 0.6 },
      cloudNative: { status: 'PARTIAL_MATCH', score: 30, confidence: 0.3 },
      csDegree: { status: 'MATCH', score: 86, confidence: 0.86 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.85 },
      saas: { status: 'PARTIAL_MATCH', score: 52, confidence: 0.4 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'Frontend developer (7 years) with minimal backend experience. Does not meet core backend, AWS, PostgreSQL, or cloud-native requirements.',
    areasToClarify: [
      'Backend development experience',
      'AWS, PostgreSQL, and cloud-native depth',
      'Kubernetes and Terraform',
    ],
  },
  {
    slug: 'fatima-aziz',
    fullName: 'Fatima Aziz',
    email: 'fatima.aziz@example.test',
    phone: '571-555-0136',
    location: 'Arlington, VA',
    linkedinUrl: 'https://linkedin.com/in/fatimaaziz',
    currentTitle: 'Data Scientist',
    currentEmployer: 'Foundry AI',
    yearsOfExperience: 5,
    skills: ['Python', 'Machine Learning', 'AI', 'PostgreSQL', 'Pandas', 'NumPy'],
    experience: [
      {
        company: 'Foundry AI',
        title: 'Data Scientist',
        start: '2021-02',
        end: 'Present',
        responsibilities: [
          'Build ML models and analysis pipelines in Python.',
          'No web API or cloud infrastructure work.',
        ],
        technologies: ['Python', 'Machine Learning', 'PostgreSQL'],
        achievements: ['Shipped churn-prediction model improving retention 12%.'],
      },
      {
        company: 'Lattice Bio',
        title: 'Data Analyst',
        start: '2018-09',
        end: '2021-01',
        responsibilities: ['Analyzed datasets in Python; queried PostgreSQL.'],
        technologies: ['Python', 'PostgreSQL'],
        achievements: ['Built cohort analysis dashboard.'],
      },
      {
        company: 'Beacon Data',
        title: 'Junior Data Analyst',
        start: '2016-07',
        end: '2018-08',
        responsibilities: ['Wrote Python analysis scripts.'],
        technologies: ['Python'],
        achievements: ['Automated weekly reporting.'],
      },
    ],
    education: [
      {
        institution: 'University of Maryland',
        degree: 'M.S.',
        field: 'Data Science',
        start: '2014',
        end: '2016',
      },
      {
        institution: 'George Mason University',
        degree: 'B.S.',
        field: 'Statistics',
        start: '2010',
        end: '2014',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'STRONG_MATCH', score: 90, confidence: 0.85 },
      aws: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      rest: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      postgres: { status: 'PARTIAL_MATCH', score: 62, confidence: 0.5 },
      backend5yrs: { status: 'PARTIAL_MATCH', score: 62, confidence: 0.45 },
      leadership: { status: 'PARTIAL_MATCH', score: 60, confidence: 0.45 },
      cloudNative: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      csDegree: { status: 'MATCH', score: 90, confidence: 0.85 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      saas: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'Data scientist with strong Python but no web API, AWS, or cloud experience. Background does not match a backend engineering role.',
    areasToClarify: [
      'Web API and backend development experience',
      'AWS and cloud-native experience',
      'Kubernetes and Terraform',
    ],
  },
  {
    slug: 'chris-johnson',
    fullName: 'Chris Johnson',
    email: 'chris.johnson@example.test',
    phone: '614-555-0145',
    location: 'Columbus, OH',
    linkedinUrl: 'https://linkedin.com/in/chrisjohnson',
    currentTitle: 'IT Support Engineer',
    currentEmployer: 'Pinnacle Logistics',
    yearsOfExperience: 8,
    skills: ['Python', 'Bash', 'Windows Server', 'AWS', 'PowerShell', 'Networking'],
    experience: [
      {
        company: 'Pinnacle Logistics',
        title: 'IT Support Engineer',
        start: '2019-09',
        end: 'Present',
        responsibilities: [
          'Support end-user IT and on-prem systems.',
          'Some scripting; no production backend development.',
        ],
        technologies: ['Python', 'Bash', 'Windows Server'],
        achievements: ['Automated ticket triage with Python scripts.'],
      },
      {
        company: 'Forge Industrial',
        title: 'IT Support Specialist',
        start: '2015-10',
        end: '2019-08',
        responsibilities: ['Desktop support and light scripting.'],
        technologies: ['PowerShell', 'Python'],
        achievements: ['Standardized imaging process.'],
      },
      {
        company: 'Summit Insurance',
        title: 'Help Desk Technician',
        start: '2013-06',
        end: '2015-09',
        responsibilities: ['Resolved help desk tickets.'],
        technologies: ['Windows Server'],
        achievements: ['Improved first-response time.'],
      },
    ],
    education: [
      {
        institution: 'Ohio State University',
        degree: 'A.S.',
        field: 'Information Technology',
        start: '2011',
        end: '2013',
      },
    ],
    certifications: [{ name: 'CompTIA A+', issuer: 'CompTIA', date: '2014-05' }],
    results: {
      python: { status: 'PARTIAL_MATCH', score: 58, confidence: 0.4 },
      aws: { status: 'PARTIAL_MATCH', score: 48, confidence: 0.35 },
      rest: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      postgres: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      backend5yrs: { status: 'NOT_FOUND', score: 40, confidence: 0.3 },
      leadership: { status: 'PARTIAL_MATCH', score: 55, confidence: 0.4 },
      cloudNative: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      csDegree: { status: 'PARTIAL_MATCH', score: 65, confidence: 0.5 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      saas: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'IT support engineer (8 years) with some scripting but no production backend, web API, or cloud-native experience.',
    areasToClarify: [
      'Production backend development experience',
      'Web APIs, PostgreSQL, AWS, and cloud-native',
      'Kubernetes and Terraform',
    ],
  },
  {
    slug: 'wei-zhang',
    fullName: 'Wei Zhang',
    email: 'wei.zhang@example.test',
    phone: '408-555-0198',
    location: 'San Jose, CA',
    linkedinUrl: 'https://linkedin.com/in/weizhang',
    currentTitle: 'Mobile Developer',
    currentEmployer: 'Northwind Apps',
    yearsOfExperience: 6,
    skills: ['Swift', 'iOS', 'Objective-C', 'Python', 'REST APIs', 'Xcode'],
    experience: [
      {
        company: 'Northwind Apps',
        title: 'Mobile Developer',
        start: '2020-08',
        end: 'Present',
        responsibilities: [
          'Build iOS apps in Swift.',
          'No backend development; consumes REST APIs only.',
        ],
        technologies: ['Swift', 'iOS', 'REST APIs'],
        achievements: ['Shipped flagship iOS app redesign.'],
      },
      {
        company: 'Cascade Mobility',
        title: 'Mobile Developer',
        start: '2017-07',
        end: '2020-07',
        responsibilities: ['Built iOS features in Swift and Objective-C.'],
        technologies: ['Swift', 'Objective-C', 'iOS'],
        achievements: ['Improved app startup time 40%.'],
      },
      {
        company: 'Haven Education',
        title: 'Mobile Developer',
        start: '2015-09',
        end: '2017-06',
        responsibilities: ['Built iOS app features.'],
        technologies: ['Swift', 'iOS'],
        achievements: ['Added offline mode to student app.'],
      },
    ],
    education: [
      {
        institution: 'San Jose State University',
        degree: 'B.S.',
        field: 'Computer Science',
        start: '2011',
        end: '2015',
      },
    ],
    certifications: [],
    results: {
      python: { status: 'PARTIAL_MATCH', score: 35, confidence: 0.3 },
      aws: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      rest: { status: 'PARTIAL_MATCH', score: 30, confidence: 0.3 },
      postgres: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      backend5yrs: { status: 'NOT_FOUND', score: 40, confidence: 0.3 },
      leadership: { status: 'MATCH', score: 70, confidence: 0.6 },
      cloudNative: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      csDegree: { status: 'MATCH', score: 85, confidence: 0.85 },
      kubernetes: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      terraform: { status: 'NOT_FOUND', score: 0, confidence: 0.9 },
      saas: { status: 'PARTIAL_MATCH', score: 45, confidence: 0.35 },
    },
    matchStatus: 'NEW',
    matchSummary:
      'Mobile developer (6 years) focused on iOS/Swift with no backend, AWS, PostgreSQL, or cloud-native experience.',
    areasToClarify: [
      'Backend development experience',
      'AWS, PostgreSQL, and cloud-native',
      'Kubernetes and Terraform',
    ],
  },
];

// ---------------------------------------------------------------------------
// Job description for the Senior Backend Engineer posting
// ---------------------------------------------------------------------------

const JOB_DESCRIPTION = `# Senior Backend Engineer

Northstar Technologies is hiring a Senior Backend Engineer to build and scale the cloud-native services that power our SaaS platform. You will design fault-tolerant distributed systems, own Python services end to end, and provide technical leadership to a growing engineering team.

## What you'll do
- Design, build, and operate backend services in Python exposed via REST APIs.
- Own PostgreSQL data models and query performance for high-throughput workloads.
- Deploy and operate services on AWS using Kubernetes and Terraform.
- Drive technical decisions and mentor engineers across the backend team.
- Build for a multi-tenant SaaS environment with reliability and observability as first-class concerns.

## What we're looking for
- Strong Python and REST API design experience.
- Deep AWS experience (EC2, ECS, RDS, S3, IAM) and comfort with infrastructure as code (Terraform).
- PostgreSQL expertise, including schema design, indexing, and tuning.
- 5+ years of backend development experience.
- Technical leadership experience — you have mentored engineers and set technical direction.
- Experience with cloud-native distributed systems.
- A computer science degree or equivalent practical experience.

## Nice to have
- Kubernetes experience operating production workloads.
- Terraform at scale across multiple environments.
- SaaS experience building multi-tenant platforms.`;

// ---------------------------------------------------------------------------
// Resume text + duration helpers
// ---------------------------------------------------------------------------

function parseDatePart(value: string): Date | null {
  if (/^\d{4}-\d{2}$/.test(value)) return new Date(`${value}-01T00:00:00Z`);
  if (/^\d{4}$/.test(value)) return new Date(`${value}-01-01T00:00:00Z`);
  return null;
}

function durationMonths(start: string, end: string): number | null {
  const startDate = parseDatePart(start);
  const endDate = end === 'Present' ? DEMO_AS_OF : parseDatePart(end);
  if (!startDate || !endDate) return null;
  return Math.max(
    0,
    Math.round((endDate.getTime() - startDate.getTime()) / (86_400_000 * 30.44)),
  );
}

/** Build a short, resume-like extracted-text blob for a candidate's document. */
function buildResumeText(c: CandidateDef): string {
  const exp = c.experience
    .map(
      (e) =>
        `${e.title} — ${e.company} (${e.start}–${e.end})\n- ${e.responsibilities.join('; ')}`,
    )
    .join('\n\n');
  const edu = c.education
    .map((e) => `${e.degree} ${e.field}, ${e.institution} (${e.end})`)
    .join('\n');
  return `${c.fullName}\n${c.currentTitle} · ${c.currentEmployer}\n${c.location} · ${c.phone} · ${c.email}\n${c.linkedinUrl}\n\nSkills: ${c.skills.join(', ')}\n\nExperience\n${exp}\n\nEducation\n${edu}`;
}

// ---------------------------------------------------------------------------
// seedNorthstar — the exported, idempotent seed entry point
// ---------------------------------------------------------------------------

/**
 * Seed the Northstar Technologies recruiting demo: one owner, one active job
 * with six weighted requirement categories, and 22 ranked fictional candidates
 * (with parsed profiles, documents, experience, education, skills,
 * certifications, pre-calculated match scores, and per-requirement evidence).
 *
 * Every row uses a deterministic ID and is written via an upsert, so the seed
 * is safe to run repeatedly. Writes are scoped through the tenant RLS context
 * via {@link inTenant}.
 */
export async function seedNorthstar(prisma: PrismaClient): Promise<void> {
  // Users are global (not tenant-scoped), so the owner is upserted directly.
  await prisma.user.upsert({
    where: { email: DEMO_OWNER_EMAIL },
    update: { name: 'Jordan Reeves', passwordHash: DEMO_PASSWORD_HASH },
    create: {
      id: DEMO_OWNER_ID,
      email: DEMO_OWNER_EMAIL,
      name: 'Jordan Reeves',
      passwordHash: DEMO_PASSWORD_HASH,
    },
  });

  await inTenant(prisma, DEMO_OWNER_ID, DEMO_ORGANIZATION_ID, async (db) => {
    // Organization + owner membership + completed onboarding.
    await db.organization.upsert({
      where: { id: DEMO_ORGANIZATION_ID },
      create: {
        id: DEMO_ORGANIZATION_ID,
        slug: 'northstar-technologies',
        name: 'Northstar Technologies',
        timezone: 'America/Los_Angeles',
        website: 'https://northstartech.example.test',
        industry: 'Technology',
      },
      update: {
        slug: 'northstar-technologies',
        name: 'Northstar Technologies',
        timezone: 'America/Los_Angeles',
        website: 'https://northstartech.example.test',
        industry: 'Technology',
      },
    });
    await db.membership.upsert({
      where: {
        organizationId_userId: {
          organizationId: DEMO_ORGANIZATION_ID,
          userId: DEMO_OWNER_ID,
        },
      },
      create: {
        id: OWNER_MEMBERSHIP_ID,
        organizationId: DEMO_ORGANIZATION_ID,
        userId: DEMO_OWNER_ID,
        role: 'OWNER',
        status: 'ACTIVE',
      },
      update: { role: 'OWNER', status: 'ACTIVE' },
    });
    await db.onboardingProgress.upsert({
      where: { organizationId: DEMO_ORGANIZATION_ID },
      create: {
        id: deterministicId('northstar:onboarding'),
        organizationId: DEMO_ORGANIZATION_ID,
        currentStep: 6,
        completedSteps: [1, 2, 3, 4, 5, 6],
        completedAt: DEMO_AS_OF,
      },
      update: {
        currentStep: 6,
        completedSteps: [1, 2, 3, 4, 5, 6],
        completedAt: DEMO_AS_OF,
      },
    });

    // Active job posting.
    await db.job.upsert({
      where: { organizationId_id: { organizationId: DEMO_ORGANIZATION_ID, id: JOB_ID } },
      create: {
        id: JOB_ID,
        organizationId: DEMO_ORGANIZATION_ID,
        title: 'Senior Backend Engineer',
        department: 'Engineering',
        location: 'San Francisco, CA',
        workLocation: 'HYBRID',
        employmentType: 'FULL_TIME',
        descriptionRaw: JOB_DESCRIPTION,
        status: 'ACTIVE',
        scoringVersion: 1,
      },
      update: {
        title: 'Senior Backend Engineer',
        department: 'Engineering',
        location: 'San Francisco, CA',
        workLocation: 'HYBRID',
        employmentType: 'FULL_TIME',
        descriptionRaw: JOB_DESCRIPTION,
        status: 'ACTIVE',
        scoringVersion: 1,
      },
    });

    // Job requirements — 11 rows across 6 categories.
    for (const [index, requirement] of REQUIREMENTS.entries()) {
      await db.jobRequirement.upsert({
        where: {
          organizationId_id: {
            organizationId: DEMO_ORGANIZATION_ID,
            id: requirementId(requirement.slug),
          },
        },
        create: {
          id: requirementId(requirement.slug),
          organizationId: DEMO_ORGANIZATION_ID,
          jobId: JOB_ID,
          category: requirement.category,
          requirementText: requirement.text,
          priority: requirement.priority,
          weight: 1.0,
          isCustom: false,
          extractedByAI: true,
          sortOrder: index,
        },
        update: {
          jobId: JOB_ID,
          category: requirement.category,
          requirementText: requirement.text,
          priority: requirement.priority,
          weight: 1.0,
          isCustom: false,
          extractedByAI: true,
          sortOrder: index,
        },
      });
    }

    // Candidates + all child rows + matches + per-requirement evidence.
    for (const candidate of CANDIDATES) {
      const candidateId = deterministicId(`northstar:candidate:${candidate.slug}`);
      const matchId = deterministicId(`northstar:match:${candidate.slug}`);
      const fileKey = `${DEMO_ORGANIZATION_ID}/resumes/${candidate.slug}.pdf`;

      await db.candidate.upsert({
        where: {
          organizationId_id: { organizationId: DEMO_ORGANIZATION_ID, id: candidateId },
        },
        create: {
          id: candidateId,
          organizationId: DEMO_ORGANIZATION_ID,
          fullName: candidate.fullName,
          email: candidate.email,
          phone: candidate.phone,
          location: candidate.location,
          linkedinUrl: candidate.linkedinUrl,
          currentTitle: candidate.currentTitle,
          currentEmployer: candidate.currentEmployer,
          yearsOfExperience: candidate.yearsOfExperience,
          skills: candidate.skills,
          parsedProfile: buildParsedProfile(candidate),
          resumeFileKey: fileKey,
          parseStatus: 'COMPLETED',
        },
        update: {
          fullName: candidate.fullName,
          email: candidate.email,
          phone: candidate.phone,
          location: candidate.location,
          linkedinUrl: candidate.linkedinUrl,
          currentTitle: candidate.currentTitle,
          currentEmployer: candidate.currentEmployer,
          yearsOfExperience: candidate.yearsOfExperience,
          skills: candidate.skills,
          parsedProfile: buildParsedProfile(candidate),
          resumeFileKey: fileKey,
          parseStatus: 'COMPLETED',
        },
      });

      // Resume document.
      await db.candidateDocument.upsert({
        where: {
          organizationId_id: {
            organizationId: DEMO_ORGANIZATION_ID,
            id: deterministicId(`northstar:document:${candidate.slug}`),
          },
        },
        create: {
          id: deterministicId(`northstar:document:${candidate.slug}`),
          organizationId: DEMO_ORGANIZATION_ID,
          candidateId,
          originalFilename: `${candidate.slug}-resume.pdf`,
          fileKey,
          fileType: 'application/pdf',
          extractedText: buildResumeText(candidate),
          parseStatus: 'COMPLETED',
        },
        update: {
          candidateId,
          originalFilename: `${candidate.slug}-resume.pdf`,
          fileKey,
          fileType: 'application/pdf',
          extractedText: buildResumeText(candidate),
          parseStatus: 'COMPLETED',
        },
      });

      // Experience entries.
      for (const [expIndex, exp] of candidate.experience.entries()) {
        await db.candidateExperience.upsert({
          where: {
            organizationId_id: {
              organizationId: DEMO_ORGANIZATION_ID,
              id: deterministicId(`northstar:experience:${candidate.slug}:${expIndex}`),
            },
          },
          create: {
            id: deterministicId(`northstar:experience:${candidate.slug}:${expIndex}`),
            organizationId: DEMO_ORGANIZATION_ID,
            candidateId,
            company: exp.company,
            title: exp.title,
            startDate: exp.start,
            endDate: exp.end,
            durationMonths: durationMonths(exp.start, exp.end),
            responsibilities: exp.responsibilities,
            technologies: exp.technologies,
            achievements: exp.achievements,
            sortOrder: expIndex,
          },
          update: {
            candidateId,
            company: exp.company,
            title: exp.title,
            startDate: exp.start,
            endDate: exp.end,
            durationMonths: durationMonths(exp.start, exp.end),
            responsibilities: exp.responsibilities,
            technologies: exp.technologies,
            achievements: exp.achievements,
            sortOrder: expIndex,
          },
        });
      }

      // Education entries.
      for (const [eduIndex, edu] of candidate.education.entries()) {
        await db.candidateEducation.upsert({
          where: {
            organizationId_id: {
              organizationId: DEMO_ORGANIZATION_ID,
              id: deterministicId(`northstar:education:${candidate.slug}:${eduIndex}`),
            },
          },
          create: {
            id: deterministicId(`northstar:education:${candidate.slug}:${eduIndex}`),
            organizationId: DEMO_ORGANIZATION_ID,
            candidateId,
            institution: edu.institution,
            degree: edu.degree,
            field: edu.field,
            startDate: edu.start,
            endDate: edu.end,
            sortOrder: eduIndex,
          },
          update: {
            candidateId,
            institution: edu.institution,
            degree: edu.degree,
            field: edu.field,
            startDate: edu.start,
            endDate: edu.end,
            sortOrder: eduIndex,
          },
        });
      }

      // Skills detail (one row per normalized skill).
      for (const skill of candidate.skills) {
        await db.candidateSkill.upsert({
          where: {
            organizationId_id: {
              organizationId: DEMO_ORGANIZATION_ID,
              id: deterministicId(`northstar:skill:${candidate.slug}:${skill}`),
            },
          },
          create: {
            id: deterministicId(`northstar:skill:${candidate.slug}:${skill}`),
            organizationId: DEMO_ORGANIZATION_ID,
            candidateId,
            skillName: skill,
            normalizedSkill: skill,
            sourceContext: 'skills_list',
            evidenceText: 'Listed in skills section.',
          },
          update: {
            candidateId,
            skillName: skill,
            normalizedSkill: skill,
            sourceContext: 'skills_list',
            evidenceText: 'Listed in skills section.',
          },
        });
      }

      // Certifications.
      for (const [certIndex, cert] of candidate.certifications.entries()) {
        await db.candidateCertification.upsert({
          where: {
            organizationId_id: {
              organizationId: DEMO_ORGANIZATION_ID,
              id: deterministicId(`northstar:cert:${candidate.slug}:${certIndex}`),
            },
          },
          create: {
            id: deterministicId(`northstar:cert:${candidate.slug}:${certIndex}`),
            organizationId: DEMO_ORGANIZATION_ID,
            candidateId,
            name: cert.name,
            issuer: cert.issuer,
            dateObtained: cert.date,
          },
          update: {
            candidateId,
            name: cert.name,
            issuer: cert.issuer,
            dateObtained: cert.date,
          },
        });
      }

      // Candidate-job match with pre-calculated category + overall scores.
      const skillsScore =
        Math.round(categoryScore(candidate.results, 'skills') * 100) / 100;
      const experienceScore =
        Math.round(categoryScore(candidate.results, 'experience') * 100) / 100;
      const seniorityScore =
        Math.round(categoryScore(candidate.results, 'seniority') * 100) / 100;
      const domainScore =
        Math.round(categoryScore(candidate.results, 'domain') * 100) / 100;
      const educationScore =
        Math.round(categoryScore(candidate.results, 'education') * 100) / 100;
      const preferredScore =
        Math.round(categoryScore(candidate.results, 'preferred') * 100) / 100;
      const overall = overallScore(candidate.results);

      await db.candidateJobMatch.upsert({
        where: {
          organizationId_id: {
            organizationId: DEMO_ORGANIZATION_ID,
            id: matchId,
          },
        },
        create: {
          id: matchId,
          organizationId: DEMO_ORGANIZATION_ID,
          candidateId,
          jobId: JOB_ID,
          overallScore: overall,
          skillsScore,
          experienceScore,
          seniorityScore,
          domainScore,
          educationScore,
          preferredScore,
          matchLabel: matchLabelFromOverall(overall),
          matchSummary: candidate.matchSummary,
          status: candidate.matchStatus,
          scoringVersion: 1,
          weightsUsed: { ...CATEGORY_WEIGHTS },
          areasToClarify: candidate.areasToClarify,
        },
        update: {
          overallScore: overall,
          skillsScore,
          experienceScore,
          seniorityScore,
          domainScore,
          educationScore,
          preferredScore,
          matchLabel: matchLabelFromOverall(overall),
          matchSummary: candidate.matchSummary,
          status: candidate.matchStatus,
          scoringVersion: 1,
          weightsUsed: { ...CATEGORY_WEIGHTS },
          areasToClarify: candidate.areasToClarify,
        },
      });

      // Per-requirement matches with evidence.
      for (const requirement of REQUIREMENTS) {
        const result = candidate.results[requirement.slug];
        const evidence = evidenceFor(candidate, requirement.slug, result);
        await db.requirementMatch.upsert({
          where: {
            organizationId_id: {
              organizationId: DEMO_ORGANIZATION_ID,
              id: deterministicId(
                `northstar:reqmatch:${candidate.slug}:${requirement.slug}`,
              ),
            },
          },
          create: {
            id: deterministicId(
              `northstar:reqmatch:${candidate.slug}:${requirement.slug}`,
            ),
            organizationId: DEMO_ORGANIZATION_ID,
            candidateJobMatchId: matchId,
            requirementId: requirementId(requirement.slug),
            matchStatus: result.status,
            score: result.score,
            confidence: result.confidence,
            evidence: evidence.evidence,
            evidenceSource: evidence.evidenceSource,
            explanation: evidence.explanation,
          },
          update: {
            candidateJobMatchId: matchId,
            requirementId: requirementId(requirement.slug),
            matchStatus: result.status,
            score: result.score,
            confidence: result.confidence,
            evidence: evidence.evidence,
            evidenceSource: evidence.evidenceSource,
            explanation: evidence.explanation,
          },
        });
      }
    }

    // Shortlist of the top (strong-match) candidates for a compelling demo.
    await db.shortlist.upsert({
      where: {
        organizationId_id: { organizationId: DEMO_ORGANIZATION_ID, id: SHORTLIST_ID },
      },
      create: {
        id: SHORTLIST_ID,
        organizationId: DEMO_ORGANIZATION_ID,
        jobId: JOB_ID,
        name: 'Senior Backend Engineer — Top Picks',
      },
      update: { jobId: JOB_ID, name: 'Senior Backend Engineer — Top Picks' },
    });
    for (const candidate of CANDIDATES.filter((c) => c.matchStatus === 'SHORTLISTED')) {
      const candidateId = deterministicId(`northstar:candidate:${candidate.slug}`);
      await db.shortlistCandidate.upsert({
        where: {
          organizationId_shortlistId_candidateId: {
            organizationId: DEMO_ORGANIZATION_ID,
            shortlistId: SHORTLIST_ID,
            candidateId,
          },
        },
        create: {
          id: deterministicId(`northstar:shortlist-candidate:${candidate.slug}`),
          organizationId: DEMO_ORGANIZATION_ID,
          shortlistId: SHORTLIST_ID,
          candidateId,
        },
        update: { candidateId },
      });
    }

    // A recruiter note on the top-ranked candidate.
    const topCandidate = CANDIDATES[5]; // Elena Rodriguez — highest overall
    const topCandidateId = deterministicId(`northstar:candidate:${topCandidate.slug}`);
    await db.candidateNote.upsert({
      where: {
        organizationId_id: {
          organizationId: DEMO_ORGANIZATION_ID,
          id: deterministicId('northstar:note:elena-rodriguez'),
        },
      },
      create: {
        id: deterministicId('northstar:note:elena-rodriguez'),
        organizationId: DEMO_ORGANIZATION_ID,
        candidateId: topCandidateId,
        authorMembershipId: OWNER_MEMBERSHIP_ID,
        body: 'Standout principal-level candidate. Move to final round — strong across every requirement including Kubernetes and Terraform.',
      },
      update: {
        candidateId: topCandidateId,
        authorMembershipId: OWNER_MEMBERSHIP_ID,
        body: 'Standout principal-level candidate. Move to final round — strong across every requirement including Kubernetes and Terraform.',
      },
    });

    // Audit log entries for the key recruiting actions.
    const auditEvents: Array<{
      id: string;
      action: string;
      resourceType: string;
      resourceId: string;
      createdAt: Date;
    }> = [
      {
        id: deterministicId('northstar:audit:created-job'),
        action: 'CREATED_JOB',
        resourceType: 'Job',
        resourceId: JOB_ID,
        createdAt: new Date(DEMO_AS_OF.getTime() - 14 * 86_400_000),
      },
      {
        id: deterministicId('northstar:audit:scored-candidates'),
        action: 'SCORED_CANDIDATES',
        resourceType: 'Job',
        resourceId: JOB_ID,
        createdAt: new Date(DEMO_AS_OF.getTime() - 7 * 86_400_000),
      },
    ];
    for (const event of auditEvents) {
      await db.auditLog.upsert({
        where: {
          organizationId_id: { organizationId: DEMO_ORGANIZATION_ID, id: event.id },
        },
        create: {
          id: event.id,
          organizationId: DEMO_ORGANIZATION_ID,
          actorId: DEMO_OWNER_ID,
          action: event.action,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          metadata: { seeded: true },
          createdAt: event.createdAt,
        },
        update: {
          actorId: DEMO_OWNER_ID,
          action: event.action,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          metadata: { seeded: true },
          createdAt: event.createdAt,
        },
      });
    }
  });
}
