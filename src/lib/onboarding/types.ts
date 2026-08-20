/**
 * Recruiting onboarding state.
 *
 * The flow is a three-step wizard: company profile → first job → launch. Each
 * server action persists its slice and returns the refreshed {@link OnboardingState}
 * so the client component stays a thin view over server-truth.
 *
 * `organizationSlug` and `jobId` are carried alongside the recruiting fields so
 * the final "Launch" step can link into the app (dashboard / job detail) without
 * a second round-trip.
 */
export type OnboardingState = Readonly<{
  step: number; // 1, 2, or 3
  companyName: string;
  website: string;
  industry: string;
  jobTitle: string;
  jobDepartment: string;
  jobLocation: string;
  jobWorkLocation: 'REMOTE' | 'HYBRID' | 'ONSITE';
  jobEmploymentType:
    | 'FULL_TIME'
    | 'PART_TIME'
    | 'CONTRACT'
    | 'INTERNSHIP'
    | 'TEMPORARY';
  jobDescription: string;
  skipJobCreation: boolean;
  /** Resolved tenant slug for the post-onboarding redirect targets. */
  organizationSlug: string;
  /** The job created in step 2, or `null` when skipped / not yet created. */
  jobId: string | null;
}>;

export type OnboardingActions = Readonly<{
  /** Step 1: save organization name, website, and industry; advance to step 2. */
  saveCompanyProfile(input: unknown): Promise<OnboardingState>;
  /** Step 2: create the first job and advance to step 3. */
  saveJob(input: unknown): Promise<OnboardingState>;
  /** Step 2: skip job creation and advance to step 3. */
  skipJobCreation(input?: unknown): Promise<OnboardingState>;
}>;
