import { expect, test } from '@playwright/test';
test('demo requires authorization and labels every simulated outcome', async ({
  page,
}) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:3001/'))
      external.push(request.url());
  });
  await page.goto('http://127.0.0.1:3001');
  await expect(
    page.getByText('TESTNET DEMONSTRATION FIXTURE', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Send simulated payment' }),
  ).toBeDisabled();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Send simulated payment' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pending', exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId('payment-status')).toHaveText(
    'Simulated payment successful',
  );
  await expect(
    page.getByText('Not available — no Stellar transaction submitted', {
      exact: true,
    }),
  ).toBeVisible();
  expect(external).toEqual([]);
  await page.screenshot({
    path: test.info().outputPath('demo-desktop.png'),
    fullPage: true,
  });
});
test('mobile demo is contained and exposes no submission endpoint or inventory', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:3001');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  for (const path of [
    '/api/payments',
    '/api/submit',
    '/fixture-inventory',
    '/docs/frontend/fixture-inventory.md',
  ]) {
    const response = await request.get('http://127.0.0.1:3001' + path);
    expect(response.status()).toBe(404);
  }
  const response = await request.get('http://127.0.0.1:3001');
  expect(response.headers()['x-frame-options']).toBe('DENY');
});
