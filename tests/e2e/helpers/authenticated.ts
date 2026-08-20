import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

export const demoOwner = {
  email: 'demo.owner@evergreenhomes.test',
  password: 'EvergreenDemo!2026',
  organizationSlug: 'evergreen-home-services',
} as const;

export const routes = {
  dashboard: `/app/${demoOwner.organizationSlug}/dashboard`,
  inbox: `/app/${demoOwner.organizationSlug}/inbox`,
  supporting: (path: string) => `/app/${demoOwner.organizationSlug}/${path}`,
} as const;

export async function signInAsDemoOwner(page: Page) {
  await page.goto('/sign-in');
  await page.getByLabel('Work email').fill(demoOwner.email);
  await page.getByLabel('Password').fill(demoOwner.password);
  await page.getByRole('button', { name: 'Sign in to your workspace' }).click();
  await page.waitForURL(/\/(onboarding|app\/[^/]+\/dashboard)$/);

  // The seeded owner has completed onboarding. This route also proves its session cookie
  // can reach a protected page before each scenario starts.
  await page.goto('/workspace');
  await expect(page).toHaveURL(new RegExp(`${routes.dashboard}$`));
}

export const test = base.extend<{ authenticatedPage: Page }>({
  authenticatedPage: async ({ page }, run) => {
    await signInAsDemoOwner(page);
    await run(page);
  },
});

export { expect };

export async function expectNoAccessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();

  expect(results.violations).toEqual([]);
}
