import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('renders the application foundation', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { name: 'Your workspace is ready' }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Primary navigation' }),
  ).toContainText('Inbox');
});

test('redirects unauthenticated workspace and onboarding access to sign-in', async ({
  page,
}) => {
  await page.goto('/workspace');
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Fworkspace/);

  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Fonboarding/);
});

test('completes onboarding and redirects to the recruiting dashboard', async ({
  page,
}) => {
  const email = `launch-${randomUUID()}@example.test`;
  await page.setExtraHTTPHeaders({
    'x-forwarded-for': `192.0.2.${Math.floor(Math.random() * 200) + 1}`,
  });
  await page.goto('/sign-up');
  await page.getByLabel('First name').fill('Launch');
  await page.getByLabel('Last name').fill('Regression');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel(/^Password/).fill('a-secure-launch-password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tell us about your company' }),
  ).toBeVisible();

  // Step 1 — company profile (the company name is pre-filled from sign-up).
  await page.getByLabel('Website').fill('https://launch.example.test');
  await page.getByLabel('Industry').selectOption('Technology');
  await page.getByRole('button', { name: /Continue/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Create your first job' }),
  ).toBeVisible();

  // Step 2 — skip the first job for now.
  await page.getByRole('button', { name: /Skip/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Launch your workspace' }),
  ).toBeVisible();

  // Step 3 — launch into the dashboard.
  await page.getByRole('link', { name: 'Go to Dashboard' }).click();
  await expect(page).toHaveURL(/\/app\/[^/]+\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('has no foundational accessibility violations', async ({ page }) => {
  await page.goto('/');

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
