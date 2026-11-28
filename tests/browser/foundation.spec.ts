import { expect, test } from '@playwright/test';
test('workspace is honest about the engine and evidence', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Find it.Fix it.Prove it.',
  );
  await expect(
    page.getByText('No scans have run.', { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText('Blockchain records evidence integrity.', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('body')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
  const font = await page
    .locator('body')
    .evaluate((element) => getComputedStyle(element).fontFamily);
  expect(font).toMatch(/Geist/i);
  await page.screenshot({
    path: test.info().outputPath('workspace-desktop.png'),
    fullPage: true,
  });
});
test('mobile navigation and keyboard focus are usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:3000');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('navigation', { name: 'Mobile navigation' })
    .getByRole('link', { name: 'Design system' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Clarity is a design decision.' }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByText('Critical', { exact: true })).toBeVisible();
  await expect(page.getByText('Suspected', { exact: true })).toBeVisible();
});
test('preparing an authorized draft never contacts the target', async ({
  page,
}) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:3000/'))
      external.push(request.url());
  });
  await page.goto('http://127.0.0.1:3000/scans/new');
  await expect(
    page.getByRole('button', { name: 'Review local draft' }),
  ).toBeDisabled();
  await page
    .getByLabel('Target URL', { exact: true })
    .fill('https://example.com');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Review local draft' }).click();
  await expect(page.getByRole('status')).toContainText('No scan has started.');
  expect(external).toEqual([]);
});

test('the draft boundary rejects credential-bearing URLs without contacting them', async ({
  page,
}) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:3000/'))
      external.push(request.url());
  });
  await page.goto('http://127.0.0.1:3000/scans/new');
  await page
    .getByLabel('Target URL', { exact: true })
    .fill('https://fixture-user:fixture-only@example.com/');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Review local draft' }).click();
  await expect(page.locator('#target-error')).toContainText(
    'without credentials',
  );
  await expect(page.getByRole('status')).toHaveCount(0);
  expect(external).toEqual([]);
});
