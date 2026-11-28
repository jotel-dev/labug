import { expect, test } from '@playwright/test';

test('developer installation stays publication-pending, copies real local commands and never submits work', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const apiCalls: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/'))
      apiCalls.push(request.url());
  });
  await page.goto('http://127.0.0.1:3000/?mode=fixture#developers');
  const installation = page.getByRole('region', {
    name: 'One workflow. Your preferred interface.',
  });
  await expect(
    installation.getByText('npm publication pending.', { exact: true }),
  ).toBeVisible();
  await expect(
    installation.getByText('not a verified release', { exact: false }),
  ).toBeVisible();
  await installation
    .getByRole('button', { name: 'Copy local installation', exact: true })
    .click();
  const setup = await page.evaluate(() => navigator.clipboard.readText());
  expect(setup).toContain('pnpm install --frozen-lockfile --ignore-scripts');
  expect(setup).toContain('pnpm build');
  await installation
    .getByRole('button', { name: 'Copy project initialization', exact: true })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'node apps/cli/dist/bin.js init',
  );
  await expect(
    installation.getByRole('link', { name: 'Developer CLI documentation' }),
  ).toHaveAttribute(
    'href',
    'https://github.com/jotel-dev/labug/blob/main/docs/engine/CLI.md',
  );
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      `installation at ${width}px`,
    ).toBe(true);
  }
  expect(apiCalls).toEqual([]);
});
