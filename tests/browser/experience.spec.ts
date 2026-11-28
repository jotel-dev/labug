import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  ScanJobSchema,
  SCHEMA_VERSION,
} from '../../packages/shared/dist/index.js';
const origin = 'http://127.0.0.1:3000';
const examples = JSON.parse(
  readFileSync(
    new URL(
      '../../packages/shared/fixtures/development.fixtures.json',
      import.meta.url,
    ),
    'utf8',
  ),
);

test('the complete fixture scan-to-proof journey advances only on explicit actions', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(origin + '/')) requests.push(request.url());
  });
  await page.goto(`${origin}/scans/new?mode=fixture`);
  await page
    .getByRole('button', { name: 'Use explicit local fixture configuration' })
    .click();
  await page.getByRole('checkbox').check();
  await page
    .getByRole('button', { name: 'Start simulated scan', exact: true })
    .click();
  await expect(page.getByText('Queued', { exact: true })).toBeVisible();
  const advance = page.getByRole('button', {
    name: 'Advance simulated step',
    exact: true,
  });
  for (const phase of [
    'exploration',
    'reproduction',
    'patching',
    'validation',
    'sabotage',
    'bisect',
    'fuzz',
    'evidence',
  ]) {
    await advance.click();
    await expect(
      page.getByText(`Current phase: ${phase}`, { exact: true }),
    ).toBeVisible();
  }
  await expect(advance).toBeDisabled();
  await page
    .getByRole('link', { name: 'Inspect evidence package', exact: true })
    .click();
  await expect(
    page.getByText('Manifest hash matches', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('No blockchain attestation', { exact: true }),
  ).toBeVisible();
  expect(requests).toEqual([]);
});

test('dashboard loading remains visible until its API response arrives (synthetic API fixture)', async ({
  page,
}) => {
  let release: () => void = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/health', async (route) => {
    await waiting;
    await route.abort('failed');
  });
  try {
    await page.goto(`${origin}/dashboard`);
    await expect(page.getByRole('status')).toHaveText('Loading scan history…');
    release();
    await expect(
      page.getByRole('button', { name: 'Retry connection', exact: true }),
    ).toBeVisible();
  } finally {
    release();
  }
});

for (const width of [320, 375, 390, 428, 768, 1024, 1440, 1920]) {
  test(`major product pages contain their content at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(75_000);
    await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
    await page.goto(`${origin}/dashboard?mode=fixture`);
    const proofLink = page.getByRole('link', {
      name: 'Fixture package',
      exact: true,
    });
    await expect(proofLink).toBeVisible();
    const proofPath = await proofLink.getAttribute('href');
    expect(proofPath).toMatch(/^\/proofs\/[0-9a-f]{64}\?mode=fixture$/);
    const routes = [
      ['landing', '/'],
      ['dashboard-api', '/dashboard'],
      ['dashboard-fixture', '/dashboard?mode=fixture'],
      ['authorization', '/scans/new?mode=fixture'],
      ['workspace', '/scans/scan_fixture_v1?mode=fixture'],
      ['bug-review', '/bugs/bug_fixture_v1?mode=fixture'],
      ['proof', proofPath!],
      ['verify-lookup', '/verify'],
      ['verify-unavailable', `/verify/${'0'.repeat(64)}`], // Synthetic lookup sentinel, never a claimed receipt.
      ['design-system', '/foundation'],
      ['payment-lab', 'http://127.0.0.1:3001'],
    ] as const;
    for (const [name, route] of routes) {
      await page.goto(route.startsWith('http') ? route : origin + route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      if (name === 'bug-review')
        await expect(
          page.getByRole('region', {
            name: 'Proposed patch diff',
            exact: true,
          }),
        ).toBeVisible();
      if (name === 'proof')
        await expect(
          page.getByText('Manifest hash matches', { exact: true }),
        ).toBeVisible();
      if (name === 'dashboard-fixture' && width < 1024) {
        const history = page.getByRole('region', {
          name: 'Scrollable scan history',
        });
        await expect(history).toHaveAttribute('tabindex', '0');
        expect(
          await history.evaluate((element) => {
            element.scrollLeft = element.scrollWidth;
            const actual = element.scrollLeft;
            element.scrollLeft = 0;
            return actual;
          }),
        ).toBeGreaterThan(0);
      }
      if (name === 'verify-unavailable')
        await expect(
          page.getByRole('heading', { name: 'Verification unavailable.' }),
        ).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
      }));
      expect(
        dimensions.page,
        `${name} has page overflow at ${width}px`,
      ).toBeLessThanOrEqual(dimensions.viewport);
      if (name !== 'payment-lab') {
        const undersized = await page
          .locator(
            'button:visible, input:not([type="checkbox"]):visible, select:visible',
          )
          .evaluateAll((elements) =>
            elements
              .filter((element) => element.getBoundingClientRect().height < 44)
              .map(
                (element) =>
                  element.getAttribute('aria-label') ?? element.textContent,
              ),
          );
        expect(
          undersized,
          `${name} interactive controls must be at least 44px tall`,
        ).toEqual([]);
      }
      if (width === 390 || width === 1440) {
        const path = test.info().outputPath(`${name}-${width}.png`);
        await page.screenshot({ path, fullPage: true, animations: 'disabled' });
        await test
          .info()
          .attach(`${name}-${width}`, { path, contentType: 'image/png' });
      }
    }
  });
}

test('keyboard navigation, reduced motion, copy and error focus remain usable', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(origin);
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused();
  const menu = page.getByRole('button', {
    name: 'Open navigation',
    exact: true,
  });
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('navigation', { name: 'Mobile navigation' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Mobile navigation' })
    .getByRole('link', { name: 'Workspace' })
    .focus();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(
    page.getByRole('navigation', { name: 'Mobile navigation' }),
  ).toHaveCount(0);
  expect(
    await page
      .locator('html')
      .evaluate((element) => getComputedStyle(element).scrollBehavior),
  ).toBe('auto');
  const outline = await menu.evaluate(
    (element) => getComputedStyle(element).outlineStyle,
  );
  expect(outline).not.toBe('none');
  await page.goto(`${origin}/scans/new?mode=fixture`);
  const contrast = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    function luminance(color: string) {
      const probe = document.createElement('span');
      probe.style.color = color;
      document.body.append(probe);
      const normalized = getComputedStyle(probe).color;
      probe.remove();
      const values = normalized
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map((channelText) => {
          const channel = Number(channelText) / 255;
          return channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4;
        });
      return values[0]! * 0.2126 + values[1]! * 0.7152 + values[2]! * 0.0722;
    }
    const background = luminance(style.getPropertyValue('--background'));
    const ratio = (value: string) => {
      const color = luminance(value);
      return (
        (Math.max(color, background) + 0.05) /
        (Math.min(color, background) + 0.05)
      );
    };
    return {
      text: ratio(style.getPropertyValue('--foreground')),
      muted: ratio(style.getPropertyValue('--muted-foreground')),
      accent: ratio(style.getPropertyValue('--primary')),
      input: ratio(
        getComputedStyle(document.getElementById('target-url')!).borderTopColor,
      ),
    };
  });
  expect(contrast.text).toBeGreaterThanOrEqual(4.5);
  expect(contrast.muted).toBeGreaterThanOrEqual(4.5);
  expect(contrast.accent).toBeGreaterThanOrEqual(4.5);
  expect(contrast.input).toBeGreaterThanOrEqual(3);
  await page
    .getByRole('button', { name: 'Use explicit local fixture configuration' })
    .click();
  await page.getByRole('checkbox').check();
  await page.getByLabel('Pinned commit', { exact: true }).fill('main');
  await page
    .getByRole('button', { name: 'Start simulated scan', exact: true })
    .click();
  await expect(page.locator('#scan-errors')).toBeFocused();
  await expect(page.locator('#scan-errors')).toContainText(
    'Branch names are not supported.',
  );
  await page.goto(`${origin}/scans/scan_fixture_v1?mode=fixture`);
  const copy = page.getByRole('button', {
    name: 'Copy pinned commit',
    exact: true,
  });
  await copy.focus();
  await page.keyboard.press('Enter');
  await expect(copy.locator('..').getByRole('status')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    '1'.repeat(40),
  );
});

for (const state of ['failed', 'cancelled'] as const) {
  test(`workspace preserves ${state} status and does not claim later phases passed (synthetic API fixture)`, async ({
    page,
  }) => {
    const error =
      state === 'failed'
        ? {
            code: 'TIMEOUT',
            message: 'Synthetic bounded runner timeout.',
            retryable: false,
          }
        : null;
    const job = ScanJobSchema.parse({
      ...examples.scanJob,
      status: state,
      startedAt: examples.scanJob.createdAt,
      finishedAt: '2026-11-28T00:00:01.000Z',
      phase: 'exploration',
      error,
    });
    await page.route('**/api/scans/scan_fixture_v1', (route) =>
      route.fulfill({ json: job }),
    );
    await page.route('**/api/scans/scan_fixture_v1/bugs', (route) =>
      route.fulfill({ json: { ...examples.bugs, items: [] } }),
    );
    await page.route('**/api/scans/scan_fixture_v1/events?after=*', (route) =>
      route.fulfill({
        json: {
          ...examples.events,
          terminal: true,
          items: [
            {
              ...examples.events.items[0],
              data: { previous: 'running', status: state, error },
            },
          ],
        },
      }),
    );
    await page.goto(`${origin}/scans/scan_fixture_v1`);
    await expect(
      page.getByText(state === 'failed' ? 'Failed' : 'Cancelled', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText('Current phase: exploration')).toBeVisible();
    await expect(page.getByText('Not recorded', { exact: true })).toHaveCount(
      9,
    );
    await expect(
      page.getByText('No findings have been supplied yet.', { exact: false }),
    ).toBeVisible();
    if (error)
      await expect(page.getByRole('main').getByRole('alert')).toContainText(
        error.message,
      );
    await expect(page.getByLabel('Simulated experience')).toHaveCount(0);
  });
}

test('public verifier keeps an API claim separate when the evidence package is private (synthetic API fixture)', async ({
  page,
}) => {
  const txHash = '0'.repeat(64);
  await page.route('**/api/verify/*', (route) =>
    route.fulfill({
      json: {
        schemaVersion: SCHEMA_VERSION,
        status: 'integrity-verified',
        kind: 'stellar-testnet',
        manifestKind: 'local',
        proofId: '1'.repeat(64),
        transactionHash: txHash,
        manifestHash: 'match',
        signature: 'valid',
        registry: 'match',
        replay: 'not-run',
        correctness: 'not-established',
      },
    }),
  );
  await page.route('**/api/proofs/*', (route) =>
    route.fulfill({
      status: 401,
      json: {
        schemaVersion: SCHEMA_VERSION,
        requestId: 'private-package-test',
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Evidence package is private in this test fixture.',
          retryable: false,
          details: [],
        },
      },
    }),
  );
  await page.goto(`${origin}/verify/${txHash}`);
  await expect(
    page.getByRole('heading', { name: 'Verifier reports a matching record.' }),
  ).toBeVisible();
  await expect(
    page.getByText('Evidence package is private in this test fixture.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Registered integrity matches.' }),
  ).toHaveCount(0);
});
