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

test('validates onboarding completion server-side then redirects to the canonical dashboard', async ({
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
    page.getByRole('heading', { name: 'Tell us about your business' }),
  ).toBeVisible();

  await page.getByLabel('Website').fill('https://launch.example.test');
  await page.getByRole('button', { name: /Save and continue/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Add complete locations' }),
  ).toBeVisible();

  await page.getByLabel('Name').fill('Launch office');
  await page.getByLabel('Street address').fill('100 Launch Avenue');
  await page.getByLabel('City').fill('Seattle');
  await page.getByLabel('Region').fill('WA');
  await page.getByLabel('Postal code').fill('98101');
  await page.getByRole('button', { name: /Confirm locations/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Connect review sources' }),
  ).toBeVisible();

  await page
    .locator('label')
    .filter({ hasText: 'Google Business Profile' })
    .getByRole('checkbox')
    .check();
  await page.getByRole('button', { name: /Save sources and continue/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Complete your AI brand' }),
  ).toBeVisible();

  await page
    .getByLabel('Response guidelines')
    .fill('Acknowledge concerns and offer a clear, helpful next step.');
  await page.getByRole('button', { name: /Save tone and continue/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Configure alerts and invite your team' }),
  ).toBeVisible();

  await page.getByRole('button', { name: /Save team and continue/ }).click();
  await expect(page.getByRole('heading', { name: 'Import and launch' })).toBeVisible();
  await expect(page.getByText(/0 feedback items imported/)).toBeVisible();
  await page
    .getByRole('button', { name: 'Import feedback and launch workspace' })
    .click();
  await expect(page).toHaveURL(/\/app\/[^/]+\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Reputation overview' })).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Primary navigation' })
    .getByRole('link', { name: 'Inbox', exact: true })
    .click();
  await expect(page).toHaveURL(/\/app\/[^/]+\/inbox$/);
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
});

test('has no foundational accessibility violations', async ({ page }) => {
  await page.goto('/');

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
