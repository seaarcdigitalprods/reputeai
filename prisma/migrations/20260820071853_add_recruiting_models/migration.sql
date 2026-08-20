-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'TEMPORARY');

-- CreateEnum
CREATE TYPE "WorkLocation" AS ENUM ('REMOTE', 'HYBRID', 'ONSITE');

-- CreateEnum
CREATE TYPE "RequirementPriority" AS ENUM ('REQUIRED', 'PREFERRED', 'NICE_TO_HAVE');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('STRONG_MATCH', 'MATCH', 'PARTIAL_MATCH', 'NOT_FOUND');

-- CreateEnum
CREATE TYPE "CandidateStatus" AS ENUM ('NEW', 'REVIEWED', 'SHORTLISTED');

-- AlterEnum
ALTER TYPE "MembershipRole" ADD VALUE 'RECRUITER';

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "industry" TEXT,
ADD COLUMN     "website" TEXT;

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "department" TEXT,
    "location" TEXT,
    "work_location" "WorkLocation",
    "employment_type" "EmploymentType",
    "description_raw" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "scoring_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_requirements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "requirement_text" TEXT NOT NULL,
    "priority" "RequirementPriority" NOT NULL DEFAULT 'REQUIRED',
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "is_custom" BOOLEAN NOT NULL DEFAULT false,
    "extracted_by_ai" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "job_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "full_name" TEXT,
    "email" CITEXT,
    "phone" TEXT,
    "location" TEXT,
    "linkedin_url" TEXT,
    "current_title" TEXT,
    "current_employer" TEXT,
    "years_of_experience" DOUBLE PRECISION,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "parsed_profile" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "original_filename" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "file_type" TEXT NOT NULL,
    "extracted_text" TEXT,
    "parse_status" TEXT NOT NULL DEFAULT 'PENDING',
    "parse_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "candidate_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_experience" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "company" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "start_date" TEXT,
    "end_date" TEXT,
    "duration_months" DOUBLE PRECISION,
    "responsibilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "technologies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "achievements" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_experience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_education" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "institution" TEXT NOT NULL,
    "degree" TEXT,
    "field" TEXT,
    "start_date" TEXT,
    "end_date" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_education_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_skills" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "skill_name" TEXT NOT NULL,
    "normalized_skill" TEXT NOT NULL,
    "source_context" TEXT NOT NULL,
    "evidence_text" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_certifications" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "issuer" TEXT,
    "date_obtained" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_certifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_job_matches" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "overall_score" DOUBLE PRECISION,
    "skills_score" DOUBLE PRECISION,
    "experience_score" DOUBLE PRECISION,
    "seniority_score" DOUBLE PRECISION,
    "domain_score" DOUBLE PRECISION,
    "education_score" DOUBLE PRECISION,
    "preferred_score" DOUBLE PRECISION,
    "match_label" TEXT,
    "match_summary" TEXT,
    "status" "CandidateStatus" NOT NULL DEFAULT 'NEW',
    "scoring_version" INTEGER NOT NULL DEFAULT 1,
    "weights_used" JSONB,
    "areas_to_clarify" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "candidate_job_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "requirement_matches" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_job_match_id" UUID NOT NULL,
    "requirement_id" UUID NOT NULL,
    "match_status" "MatchStatus" NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "evidence" TEXT,
    "evidence_source" TEXT,
    "explanation" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "requirement_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_notes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "author_membership_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shortlists" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "shortlists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shortlist_candidates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "shortlist_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "added_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shortlist_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" UUID NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "jobs_organization_id_status_created_at_idx" ON "jobs"("organization_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_organization_id_id_key" ON "jobs"("organization_id", "id");

-- CreateIndex
CREATE INDEX "job_requirements_organization_id_job_id_category_idx" ON "job_requirements"("organization_id", "job_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "job_requirements_organization_id_id_key" ON "job_requirements"("organization_id", "id");

-- CreateIndex
CREATE INDEX "candidates_organization_id_created_at_idx" ON "candidates"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "candidates_organization_id_email_idx" ON "candidates"("organization_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "candidates_organization_id_id_key" ON "candidates"("organization_id", "id");

-- CreateIndex
CREATE INDEX "candidate_documents_organization_id_candidate_id_idx" ON "candidate_documents"("organization_id", "candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_documents_organization_id_id_key" ON "candidate_documents"("organization_id", "id");

-- CreateIndex
CREATE INDEX "candidate_experience_organization_id_candidate_id_idx" ON "candidate_experience"("organization_id", "candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_experience_organization_id_id_key" ON "candidate_experience"("organization_id", "id");

-- CreateIndex
CREATE INDEX "candidate_education_organization_id_candidate_id_idx" ON "candidate_education"("organization_id", "candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_education_organization_id_id_key" ON "candidate_education"("organization_id", "id");

-- CreateIndex
CREATE INDEX "candidate_skills_organization_id_candidate_id_idx" ON "candidate_skills"("organization_id", "candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_skills_organization_id_id_key" ON "candidate_skills"("organization_id", "id");

-- CreateIndex
CREATE INDEX "candidate_certifications_organization_id_candidate_id_idx" ON "candidate_certifications"("organization_id", "candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_certifications_organization_id_id_key" ON "candidate_certifications"("organization_id", "id");

-- CreateIndex
CREATE INDEX "candidate_job_matches_organization_id_job_id_created_at_idx" ON "candidate_job_matches"("organization_id", "job_id", "created_at");

-- CreateIndex
CREATE INDEX "candidate_job_matches_organization_id_candidate_id_idx" ON "candidate_job_matches"("organization_id", "candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_job_matches_organization_id_id_key" ON "candidate_job_matches"("organization_id", "id");

-- CreateIndex
CREATE INDEX "requirement_matches_organization_id_candidate_job_match_id_idx" ON "requirement_matches"("organization_id", "candidate_job_match_id");

-- CreateIndex
CREATE UNIQUE INDEX "requirement_matches_organization_id_id_key" ON "requirement_matches"("organization_id", "id");

-- CreateIndex
CREATE INDEX "candidate_notes_organization_id_candidate_id_created_at_idx" ON "candidate_notes"("organization_id", "candidate_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_notes_organization_id_id_key" ON "candidate_notes"("organization_id", "id");

-- CreateIndex
CREATE INDEX "shortlists_organization_id_job_id_idx" ON "shortlists"("organization_id", "job_id");

-- CreateIndex
CREATE UNIQUE INDEX "shortlists_organization_id_id_key" ON "shortlists"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "shortlist_candidates_organization_id_shortlist_id_candidate_key" ON "shortlist_candidates"("organization_id", "shortlist_id", "candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "shortlist_candidates_organization_id_id_key" ON "shortlist_candidates"("organization_id", "id");

-- CreateIndex
CREATE INDEX "audit_logs_organization_id_created_at_idx" ON "audit_logs"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_organization_id_resource_type_resource_id_idx" ON "audit_logs"("organization_id", "resource_type", "resource_id");

-- CreateIndex
CREATE UNIQUE INDEX "audit_logs_organization_id_id_key" ON "audit_logs"("organization_id", "id");

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_requirements" ADD CONSTRAINT "job_requirements_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_documents" ADD CONSTRAINT "candidate_documents_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_experience" ADD CONSTRAINT "candidate_experience_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_education" ADD CONSTRAINT "candidate_education_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_skills" ADD CONSTRAINT "candidate_skills_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_certifications" ADD CONSTRAINT "candidate_certifications_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_job_matches" ADD CONSTRAINT "candidate_job_matches_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_job_matches" ADD CONSTRAINT "candidate_job_matches_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requirement_matches" ADD CONSTRAINT "requirement_matches_candidate_job_match_id_fkey" FOREIGN KEY ("candidate_job_match_id") REFERENCES "candidate_job_matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requirement_matches" ADD CONSTRAINT "requirement_matches_requirement_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "job_requirements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_notes" ADD CONSTRAINT "candidate_notes_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shortlists" ADD CONSTRAINT "shortlists_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shortlist_candidates" ADD CONSTRAINT "shortlist_candidates_shortlist_id_fkey" FOREIGN KEY ("shortlist_id") REFERENCES "shortlists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security for recruiting tables
-- Helper functions app_context_uuid and app_has_active_membership already exist
-- from the tenant_foundation migration. Each new table gets the standard
-- tenant isolation policy: rows are visible/writable only when their
-- organization_id matches the active session org AND the user has an active
-- membership in that organization.

ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "jobs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "jobs"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "job_requirements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_requirements" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "job_requirements"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "candidates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidates" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "candidates"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "candidate_documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_documents" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "candidate_documents"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "candidate_experience" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_experience" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "candidate_experience"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "candidate_education" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_education" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "candidate_education"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "candidate_skills" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_skills" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "candidate_skills"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "candidate_certifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_certifications" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "candidate_certifications"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "candidate_job_matches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_job_matches" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "candidate_job_matches"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "requirement_matches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "requirement_matches" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "requirement_matches"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "candidate_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_notes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "candidate_notes"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "shortlists" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shortlists" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "shortlists"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "shortlist_candidates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shortlist_candidates" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "shortlist_candidates"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "audit_logs"
  USING (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id))
  WITH CHECK (organization_id = app_context_uuid('app.organization_id') AND app_has_active_membership(organization_id));

-- Grant the application role DML on all new recruiting tables.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "jobs", "job_requirements", "candidates", "candidate_documents", "candidate_experience", "candidate_education", "candidate_skills", "candidate_certifications", "candidate_job_matches", "requirement_matches", "candidate_notes", "shortlists", "shortlist_candidates", "audit_logs" TO reputeai_app;
