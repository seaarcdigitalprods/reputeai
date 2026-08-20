export type DemoSource = 'GOOGLE' | 'FACEBOOK' | 'YELP';
type TenantAuth = Readonly<{ userId: string; organizationId: string }>;

/**
 * The reputation-management demo source import (Google/Facebook/Yelp review
 * feedback) was removed during the recruiting pivot. These stubs preserve the
 * public API consumed by the onboarding flow so the module compiles; the
 * connector-driven onboarding steps will be rebuilt for the recruiting
 * experience in a later phase.
 */
export async function configureOnboardingDemoSource(
  _auth: TenantAuth,
  _source: DemoSource,
): Promise<void> {
  throw new Error(
    'Demo source import is no longer available in the recruiting experience.',
  );
}

export async function syncOnboardingDemoSource(
  _auth: TenantAuth,
  _source: DemoSource,
): Promise<{
  importedCount: number;
  skippedCount: number;
  fetchedReviews: number;
  fetchedComments: number;
}> {
  throw new Error(
    'Demo source import is no longer available in the recruiting experience.',
  );
}
