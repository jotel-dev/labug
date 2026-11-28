import { expect, test } from '@playwright/test';
// These assertions describe correct behavior. Preserve this file unchanged across fixture commits.
test.beforeEach(async ({ page }) => {
  await page.goto('http://127.0.0.1:3001');
  await page.getByRole('checkbox').check();
});
test('rejected payments are displayed as failed', async ({ page }) => {
  await page.getByLabel('Amount (XLM)', { exact: false }).fill('101');
  await page.getByRole('button', { name: 'Send simulated payment' }).click();
  await expect(page.getByTestId('payment-status')).toHaveText(
    'Simulated payment failed',
  );
});
test('non-positive amounts are rejected before submission', async ({
  page,
}) => {
  await page.getByLabel('Amount (XLM)', { exact: false }).fill('-1');
  await page.getByRole('button', { name: 'Send simulated payment' }).click();
  await expect(page.locator('#form-error')).toContainText(
    'positive XLM amount',
  );
  await expect(page.getByTestId('submission-count')).toHaveText('0 submitted');
});
test('a rapid double click submits a single payment', async ({ page }) => {
  await page
    .getByRole('button', { name: 'Send simulated payment' })
    .dblclick({ delay: 50 });
  await expect(page.getByTestId('payment-status')).toBeVisible();
  await expect(page.getByTestId('submission-count')).toHaveText('1 submitted');
});
