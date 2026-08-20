import {
  expect,
  expectNoAccessibilityViolations,
  routes,
  test,
} from './helpers/authenticated';

test.describe('authenticated release coverage', () => {
  // These scenarios update deterministic demo records. Keeping them serial prevents a
  // stale optimistic-lock version or published response from leaking between journeys.
  test.describe.configure({ mode: 'serial' });

  test('shows the dashboard KPIs and score, then navigates supporting location pages', async ({
    authenticatedPage: page,
  }) => {
    await page.goto(routes.dashboard);

    await expect(
      page.getByRole('heading', { name: 'Reputation overview' }),
    ).toBeVisible();
    await expect(page.getByLabel('Eight key reputation metrics')).toHaveCount(1);
    await expect(
      page.getByLabel('Eight key reputation metrics').locator('[class*="min-h-40"]'),
    ).toHaveCount(8);
    await expect(
      page.getByRole('heading', { name: 'Rolling reputation score' }),
    ).toBeVisible();
    await expect(page.getByText('out of 100')).toBeVisible();
    await expectNoAccessibilityViolations(page);

    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Locations' })
      .click();
    await expect(page.getByRole('heading', { name: 'Locations' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Seattle' })).toBeVisible();
    await page.getByRole('link', { name: 'View details' }).first().click();
    await expect(
      page.getByRole('heading', { name: /Seattle|Bellevue|Redmond/ }),
    ).toBeVisible();
    await expect(page.getByText('Recent average rating')).toBeVisible();
  });

  test('filters social comments and completes the reviewed negative-feedback response journey', async ({
    authenticatedPage: page,
  }) => {
    await page.goto(`${routes.inbox}?source=FACEBOOK&type=SOCIAL_COMMENT`);

    await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
    await expect(page.getByLabel('Source')).toHaveValue('FACEBOOK');
    await expect(page.getByLabel('Type')).toHaveValue('SOCIAL_COMMENT');
    await expect(page.getByText(/Facebook Neighbor/).first()).toBeVisible();
    await expectNoAccessibilityViolations(page);

    await page.goto(`${routes.inbox}?search=Ethan%20Ross`);
    await page.getByRole('link', { name: /Ethan Ross/ }).click();
    await expect(page.getByRole('heading', { name: 'Ethan Ross' })).toBeVisible();

    await page.getByLabel('Feedback assignee').selectOption({ label: 'Manager' });
    await expect(page.getByText('Feedback assigned.')).toBeVisible();

    const note = `Release verification note ${Date.now()}`;
    await page.getByLabel('Add internal note').fill(note);
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.getByText('Internal note added.')).toBeVisible();
    await expect(page.getByText(note)).toBeVisible();

    const composer = page.getByLabel('Editable response draft').locator('..');
    for (const variant of ['Professional', 'Friendly', 'Short']) {
      await composer.getByRole('button', { name: variant, exact: true }).first().click();
      await expect(
        page.getByText(`${variant.toLowerCase()} draft generated.`),
      ).toBeVisible();
    }

    for (const transform of ['Shorten', 'Friendlier', 'Professional', 'Add Empathy']) {
      const savedDraftNotices = page.getByText('Draft saved.');
      const noticeCount = await savedDraftNotices.count();
      await composer.getByRole('button', { name: transform, exact: true }).last().click();
      await expect(savedDraftNotices).toHaveCount(noticeCount + 1);
    }

    const safetyAcknowledgement = page.getByText(
      'I reviewed these safety flags and approve a human-authored response.',
    );
    if (await safetyAcknowledgement.isVisible()) {
      const checkbox = safetyAcknowledgement.locator('xpath=..').getByRole('checkbox');
      await expect(checkbox).toBeEnabled();
      await checkbox.check();
      await expect(checkbox).toBeChecked();
    }

    await composer.getByRole('button', { name: 'Submit approval' }).click();
    await expect(page.getByText('Draft sent for approval.')).toBeVisible();
    await composer.getByRole('button', { name: 'Publish Demo Response' }).click();
    await expect(page.getByText('Demo response published.')).toBeVisible();
  });

  test('keeps tenant URLs isolated and exercises integrations and automations safely', async ({
    authenticatedPage: page,
  }) => {
    await page.goto('/app/outsider-corp/inbox');
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();

    await page.goto('/app/outsider-corp/integrations');
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();

    await page.goto(routes.supporting('integrations'));
    await expect(page.getByRole('heading', { name: 'Integrations' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sync history' })).toBeVisible();
    const manualSync = page.getByRole('button', { name: 'Manual sync' }).first();
    if (await manualSync.isVisible()) {
      await manualSync.click();
      await expect(page.getByText(/Fetched \d+ reviews and \d+ comments/)).toBeVisible();
    }

    await page.goto(routes.supporting('automations'));
    await expect(page.getByRole('heading', { name: 'Automations' })).toBeVisible();
    await expect(
      page.getByText('Manual runs are previews and never publish responses.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Run preview' }).first().click();
    await expect(
      page
        .locator('[aria-live="polite"]')
        .getByText(/Created|already ran|No recent feedback/),
    ).toBeVisible();
    await expect(page.getByText('no response published').first()).toBeVisible();
  });

  test('covers canonical insights, alert read and dismiss actions, and team labels', async ({
    authenticatedPage: page,
  }) => {
    await page.goto(routes.supporting('ai-insights'));
    await expect(page.getByRole('heading', { name: 'AI Insights' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Emerging issues' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Employee praise' })).toBeVisible();

    await page.goto(routes.supporting('alerts'));
    await expect(page.getByRole('heading', { name: 'Alerts' })).toBeVisible();
    await page.getByRole('button', { name: 'Mark read' }).first().click();
    await expect(page.getByText('Mark read complete.')).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss' }).first().click();
    await expect(page.getByText('Dismiss complete.')).toBeVisible();

    await page.goto(routes.supporting('team'));
    await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible();
    await expect(
      page.locator('p').filter({ hasText: 'Team Member' }).first(),
    ).toBeVisible();
    await expect(
      page.locator('p').filter({ hasText: 'Read Only' }).first(),
    ).toBeVisible();
  });

  test('covers canonical review requests, reports CSV export, and settings save', async ({
    authenticatedPage: page,
  }) => {
    await page.goto(routes.supporting('review-requests'));
    await expect(page.getByRole('heading', { name: 'Review Requests' })).toBeVisible();
    await page.getByRole('button', { name: 'Create request' }).click();
    await page.getByPlaceholder('Customer name').fill(`E2E Customer ${Date.now()}`);
    await page.getByPlaceholder('Email or phone').fill(`e2e-${Date.now()}@example.test`);
    await page.getByRole('checkbox', { name: 'Customer consent confirmed' }).check();
    await page.getByRole('button', { name: 'Record demo request' }).click();
    await expect(
      page.getByText('Demo request recorded; nothing was sent.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Advance demo state' }).first().click();
    await expect(page.getByText('Advance demo state complete.')).toBeVisible();

    await page.goto(routes.supporting('reports'));
    await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
    await page.locator('select[name="days"]').selectOption('180');
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page).toHaveURL(
      new RegExp(`${routes.supporting('reports')}\\?days=180`),
    );
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Export safe CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^reputeai-location-report-180d\.csv$/);
    expect(await download.createReadStream()).not.toBeNull();

    await page.goto(routes.supporting('settings'));
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.getByLabel('Business name').fill('Evergreen Home Services');
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Settings saved.')).toBeVisible();
  });

  test('keeps authenticated navigation usable on a mobile viewport', async ({
    authenticatedPage: page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(routes.dashboard);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(navigation).toBeVisible();
    await navigation.getByRole('link', { name: 'Inbox' }).click();
    await expect(page).toHaveURL(new RegExp(`${routes.inbox}$`));
    await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
  });
});
