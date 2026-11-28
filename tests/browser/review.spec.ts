import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
const shared = JSON.parse(
  readFileSync(
    new URL(
      '../../packages/shared/fixtures/development.fixtures.json',
      import.meta.url,
    ),
    'utf8',
  ),
);

test('workspace renders shared events and separates confirmed from suspected findings', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:3000/scans/scan_fixture_v1?mode=fixture');
  await expect(
    page.getByRole('heading', { name: 'Simulated activity' }),
  ).toBeVisible();
  await expect(page.getByText('Scan completed', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Findings · 1 confirmed / 1 suspected' }),
  ).toBeVisible();
  await expect(
    page.getByText('Screenshot was not supplied.', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('link', {
      name: 'Example: a control keeps its previous label',
      exact: true,
    })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Example: a control keeps its previous label',
  );
  await expect(
    page.getByRole('region', { name: 'Proposed patch diff', exact: true }),
  ).toContainText("+export const label = 'ready';");
  await page
    .getByRole('button', { name: 'Before / after', exact: true })
    .click();
  await expect(
    page.getByRole('region', { name: 'Before — supplied hunk', exact: true }),
  ).toContainText("label = 'pending'");
  await expect(
    page.getByRole('region', { name: 'After — supplied hunk', exact: true }),
  ).toContainText("label = 'ready'");
  await page
    .getByRole('button', { name: 'Request simulated fix', exact: true })
    .click();
  await expect(
    page.getByText(/No merge or deployment was requested/),
  ).toBeVisible();
});

test('a suspected fixture finding cannot request an isolated fix', async ({
  page,
}) => {
  await page.goto(
    'http://127.0.0.1:3000/bugs/bug_fixture_v1_suspected?mode=fixture',
  );
  await expect(
    page.getByText('Suspected · fixture', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Request simulated fix', exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText('A genuine assertion failure is required', { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Proposed patch diff', exact: true }),
  ).toHaveCount(0);
});

test('API polling disconnection keeps its snapshot and resumes after the last cursor (synthetic API fixture)', async ({
  page,
}) => {
  let requests = 0;
  let reconnect = false;
  const cursors: string[] = [];
  await page.route(
    '**/api/scans/scan_fixture_v1/events?after=*',
    async (route) => {
      cursors.push(
        new URL(route.request().url()).searchParams.get('after') ?? 'missing',
      );
      requests++;
      if (requests === 1)
        await route.fulfill({ json: { ...shared.events, terminal: false } });
      else if (!reconnect) await route.abort('failed');
      else
        await route.fulfill({
          json: {
            ...shared.events,
            after: 1,
            items: [],
            nextAfter: 1,
            terminal: true,
          },
        });
    },
  );
  await page.route('**/api/scans/scan_fixture_v1', (route) =>
    route.fulfill({ json: shared.scanJob }),
  );
  await page.route('**/api/scans/scan_fixture_v1/bugs', (route) =>
    route.fulfill({ json: { ...shared.bugs, items: [] } }),
  );
  await page.goto('http://127.0.0.1:3000/scans/scan_fixture_v1');
  await expect(
    page.getByText('Activity disconnected.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Current phase: authorization')).toBeVisible();
  reconnect = true;
  await page
    .getByRole('button', { name: 'Reconnect activity', exact: true })
    .click();
  await expect(
    page.getByText('Activity disconnected.', { exact: true }),
  ).toHaveCount(0);
  expect(cursors).toEqual(['0', '1', '1']);
  await expect(page.getByLabel('Simulated experience')).toHaveCount(0);
});
