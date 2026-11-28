import { expect, test } from '@playwright/test';
test('dashboard keeps API failures separate from explicit fixture records', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:3000/dashboard');
  await expect(
    page.getByRole('heading', { name: 'Your testing workspace.' }),
  ).toBeVisible();
  await expect(
    page.getByText('No scans have run.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Retry connection' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Explore simulation' }).click();
  await expect(page.getByLabel('Simulated experience')).toBeVisible();
  await expect(page.getByRole('table')).toContainText('scan_fixture_v1');
  await expect(page.getByRole('table')).toContainText('1 suspected');
  await page.getByLabel('Status', { exact: true }).selectOption('running');
  await expect(
    page.getByRole('heading', { name: 'No matching scans.' }),
  ).toBeVisible();
});
test('schema-validated simulation requires permission and never contacts its target', async ({
  page,
}) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:3000/'))
      external.push(request.url());
  });
  await page.goto('http://127.0.0.1:3000/scans/new?mode=fixture');
  await expect(
    page.getByRole('button', { name: 'Start simulated scan', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('button', { name: 'Use explicit local fixture configuration' })
    .click();
  await page.getByRole('checkbox').check();
  await page.getByLabel('Pinned commit', { exact: true }).fill('main');
  await page
    .getByRole('button', { name: 'Start simulated scan', exact: true })
    .click();
  await expect(page.locator('#scan-errors')).toContainText('baseCommit');
  await page.getByLabel('Pinned commit', { exact: true }).fill('1'.repeat(40));
  await page
    .getByRole('button', { name: 'Start simulated scan', exact: true })
    .click();
  await expect(page).toHaveURL(/\/scans\/scan_preview_1\?mode=fixture$/);
  await expect(page.getByText('Current phase: authorization')).toBeVisible();
  await expect(page.getByLabel('Simulated experience')).toBeVisible();
  expect(external).toEqual([]);
});
