import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ApiErrorSchema,
  EvidenceManifestSchema,
  ProofBundleSchema,
  ScanEventsResponseSchema,
  ScanJobSchema,
  ScanRequestSchema,
  StellarTransactionEvidenceSchema,
  canonicalManifestBytes,
  SCHEMA_VERSION,
  TESTNET_PASSPHRASE,
} from '../../packages/shared/dist/index.js';
const origin = 'http://127.0.0.1:3000';
const fixture = JSON.parse(
  readFileSync(
    new URL(
      '../../packages/shared/fixtures/development.fixtures.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
function unavailable(
  code = 'COMPONENT_UNAVAILABLE',
  message = 'Controlled HTTP adapter test: backend unavailable.',
) {
  return ApiErrorSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    requestId: 'browser-http-test',
    error: { code, message, retryable: false, details: [] },
  });
}

test('HTTP adapter integration: authorized submission renders controlled events without AI or target access', async ({
  page,
}) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(origin + '/')) external.push(request.url());
  });
  let submitted: ReturnType<typeof ScanRequestSchema.parse> | null = null;
  let posts = 0;
  await page.route('**/api/health', (route) =>
    route.fulfill({
      json: {
        schemaVersion: SCHEMA_VERSION,
        status: 'ok',
        components: { engine: 'ready', browser: 'ready', stellar: 'ready' },
      },
    }),
  );
  await page.route('**/api/scans', async (route) => {
    posts++;
    submitted = ScanRequestSchema.parse(route.request().postDataJSON());
    expect(route.request().headers()['idempotency-key']).toMatch(
      /^[a-f0-9-]{36}$/,
    );
    await route.fulfill({
      status: 202,
      json: ScanJobSchema.parse({ ...fixture.scanJob, request: submitted }),
    });
  });
  await page.route('**/api/scans/scan_fixture_v1', (route) =>
    route.fulfill({
      json: ScanJobSchema.parse({
        ...fixture.scanJob,
        request: submitted ?? fixture.scanRequest,
      }),
    }),
  );
  await page.route('**/api/scans/scan_fixture_v1/bugs', (route) =>
    route.fulfill({ json: { ...fixture.bugs, items: [] } }),
  );
  await page.route('**/api/scans/scan_fixture_v1/events?after=*', (route) =>
    route.fulfill({
      json: ScanEventsResponseSchema.parse(fixture.events),
    }),
  );
  await page.goto(origin + '/scans/new?mode=api');
  await page
    .getByLabel('Target URL', { exact: true })
    .fill('https://authorized.example/');
  await page
    .getByLabel('Repository URL', { exact: true })
    .fill('https://example.invalid/http-adapter-test.git');
  await page.getByLabel('Pinned commit', { exact: true }).fill('1'.repeat(40));
  await page
    .getByLabel('Owner identifier', { exact: true })
    .fill('adapter-test-owner');
  await page.getByRole('checkbox').check();
  await page
    .getByRole('button', { name: 'Submit authorized scan', exact: true })
    .click();
  await expect(page).toHaveURL(/\/scans\/scan_fixture_v1\?mode=api$/);
  await expect(page.getByText('Scan queued', { exact: true })).toHaveCount(1);
  await expect(page.getByLabel('Simulated experience')).toHaveCount(0);
  expect(posts).toBe(1);
  expect(external).toEqual([]);
});

test('HTTP adapter integration: fix request failures remain failures and are not retried', async ({
  page,
}) => {
  let attempts = 0;
  await page.route('**/api/bugs/bug_fixture_v1', (route) =>
    route.fulfill({ json: fixture.bugs.items[0] }),
  );
  await page.route('**/api/bugs/bug_fixture_v1/fix', (route) => {
    attempts++;
    expect(route.request().postDataJSON()).toMatchObject({
      reproductionTestSha256: fixture.bugs.items[0].reproduction.test.sha256,
      baseCommit: fixture.scanRequest.repository.baseCommit,
    });
    return route.fulfill({
      status: 409,
      json: unavailable(
        'STATE_CONFLICT',
        'Controlled HTTP adapter test: immutable reproduction precondition failed.',
      ),
    });
  });
  await page.goto(origin + '/bugs/bug_fixture_v1?mode=api');
  await expect(
    page.getByText('Confirmed · fixture', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Request isolated fix', exact: true })
    .click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'immutable reproduction precondition failed' }),
  ).toContainText('immutable reproduction precondition failed');
  expect(attempts).toBe(1);
});

for (const defect of ['duplicate', 'gap']) {
  test(`HTTP adapter integration: ${defect} events disconnect without rewriting history, then resume`, async ({
    page,
  }) => {
    let valid = false;
    const cursors: string[] = [];
    await page.route('**/api/scans/scan_fixture_v1', (route) =>
      route.fulfill({
        json: valid
          ? ScanJobSchema.parse({
              ...fixture.scanJob,
              status: 'cancelled',
              finishedAt: '2026-11-28T00:00:01.000Z',
            })
          : fixture.scanJob,
      }),
    );
    await page.route('**/api/scans/scan_fixture_v1/bugs', (route) =>
      route.fulfill({ json: { ...fixture.bugs, items: [] } }),
    );
    await page.route('**/api/scans/scan_fixture_v1/events?after=*', (route) => {
      const after = new URL(route.request().url()).searchParams.get('after')!;
      cursors.push(after);
      if (after === '0') return route.fulfill({ json: fixture.events });
      if (valid)
        return route.fulfill({
          json: {
            ...fixture.events,
            after: 1,
            items: [
              {
                ...fixture.events.items[0],
                sequence: 2,
                occurredAt: '2026-11-28T00:00:01.000Z',
                data: { previous: 'queued', status: 'cancelled', error: null },
              },
            ],
            nextAfter: 2,
            terminal: true,
          },
        });
      // Deliberately invalid protocol response: rejected by the shared schema, never normalized into a competing protocol.
      const sequence = defect === 'duplicate' ? 1 : 3;
      return route.fulfill({
        json: {
          ...fixture.events,
          after: 1,
          items: [{ ...fixture.events.items[0], sequence }],
          nextAfter: sequence,
        },
      });
    });
    await page.goto(origin + '/scans/scan_fixture_v1?mode=api');
    await expect(
      page.getByText('Activity disconnected.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Scan queued', { exact: true })).toHaveCount(1);
    valid = true;
    await page
      .getByRole('button', { name: 'Reconnect activity', exact: true })
      .click();
    await expect(
      page.getByText('Activity disconnected.', { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText('Scan queued', { exact: true })).toHaveCount(1);
    await expect(page.getByText('Scan cancelled', { exact: true })).toHaveCount(
      1,
    );
    expect(cursors).toEqual(['0', '1', '1']);
    await expect(page.getByLabel('Simulated experience')).toHaveCount(0);
  });
}

test('HTTP adapter integration: leaving a workspace aborts the pending event request', async ({
  page,
}) => {
  let release: () => void = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    '**/api/scans/scan_fixture_v1/events?after=*',
    async (route) => {
      await waiting;
      await route.fulfill({ json: fixture.events }).catch(() => {});
    },
  );
  try {
    await page.goto(origin + '/scans/scan_fixture_v1?mode=api');
    await expect(
      page.getByText('Loading scan and recorded activity…'),
    ).toBeVisible();
    const aborted = page.waitForEvent('requestfailed', (request) =>
      request.url().includes('/events?after=0'),
    );
    await page.getByRole('link', { name: 'Overview', exact: true }).click();
    const request = await aborted;
    expect(request.failure()?.errorText).toMatch(/ABORTED|abort/i);
    await expect(
      page.getByRole('heading', { name: 'Your testing workspace.' }),
    ).toBeVisible();
  } finally {
    release();
  }
});

test('HTTP adapter integration: configured API origin and fixture default work across a real CORS boundary', async ({
  page,
}) => {
  test.setTimeout(35_000);
  const webOrigin = 'http://127.0.0.1:3012';
  const calls: string[] = [];
  const api = createServer((request, response) => {
    calls.push(`${request.method} ${request.url}`);
    expect(request.headers.origin).toBe(webOrigin);
    response.writeHead(503, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': webOrigin,
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
      'Cache-Control': 'no-store',
    });
    response.end(JSON.stringify(fixture.health));
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const address = api.address();
  if (!address || typeof address === 'string')
    throw new Error('Controlled API did not bind a loopback port');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const child = spawn(
    process.execPath,
    [
      resolve(root, 'apps/web/node_modules/next/dist/bin/next'),
      'start',
      '--hostname',
      '127.0.0.1',
      '--port',
      '3012',
    ],
    {
      cwd: resolve(root, 'apps/web'),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        LABUG_API_URL: `http://127.0.0.1:${address.port}/api`,
        LABUG_WEB_MODE: 'fixture',
        LABUG_API_READ_RETRIES: '0',
        LABUG_API_TIMEOUT_MS: '10000',
        ANTHROPIC_API_KEY: 'TEST_SENTINEL_NOT_A_CREDENTIAL',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  );
  try {
    await new Promise<void>((ready, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Controlled frontend startup timed out')),
        12_000,
      );
      let output = '';
      const collect = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-4096);
        if (/Ready in/.test(output)) {
          clearTimeout(timer);
          ready();
        }
      };
      child.stdout?.on('data', collect);
      child.stderr?.on('data', collect);
      child.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Controlled frontend exited ${code}: ${output}`));
      });
    });
    await page.goto(webOrigin);
    await expect(
      page
        .getByRole('navigation', { name: 'Main navigation', exact: true })
        .getByRole('link', { name: 'Workspace', exact: true }),
    ).toHaveAttribute('href', '/dashboard?mode=fixture');
    await page
      .getByRole('navigation', { name: 'Main navigation', exact: true })
      .getByRole('link', { name: 'Workspace', exact: true })
      .click();
    await expect(page.getByLabel('Simulated experience')).toBeVisible();
    await expect(page.getByRole('table')).toContainText('scan_fixture_v1');
    expect(calls).toEqual([]);
    await page
      .getByRole('link', {
        name: 'Exit simulation · use API mode',
        exact: true,
      })
      .click();
    await expect(
      page.getByRole('button', { name: 'Retry connection', exact: true }),
    ).toBeVisible();
    expect(calls).toEqual(['GET /api/health']);
    await expect(page.getByLabel('Simulated experience')).toHaveCount(0);
    await expect(page.getByRole('table')).toHaveCount(0);
    expect(await page.content()).not.toContain(
      'TEST_SENTINEL_NOT_A_CREDENTIAL',
    );
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise<void>((done) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          done();
        }, 3000);
        child.once('exit', () => {
          clearTimeout(timer);
          done();
        });
        child.kill();
      });
    }
    api.closeAllConnections();
    await new Promise<void>((done, reject) =>
      api.close((error) => (error ? reject(error) : done())),
    );
  }
});

test('HTTP adapter integration: fixture and API sessions stay separate when the backend is unavailable', async ({
  page,
}) => {
  let apiRequests = 0;
  await page.route('**/api/**', (route) => {
    apiRequests++;
    return route.fulfill({ status: 503, json: unavailable() });
  });
  await page.goto(origin + '/dashboard?mode=fixture');
  await expect(page.getByRole('table')).toContainText('scan_fixture_v1');
  expect(apiRequests).toBe(0);
  await page
    .getByRole('link', { name: 'Exit simulation · use API mode', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Retry connection', exact: true }),
  ).toBeVisible();
  expect(apiRequests).toBeGreaterThan(0);
  await expect(page.getByLabel('Simulated experience')).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(
    page.getByText('No scans have run.', { exact: true }),
  ).toBeVisible();
});

test('HTTP adapter integration: supplied proof bytes expose hash mismatch and missing records', async ({
  page,
}) => {
  const proofId = '0'.repeat(64); // Test lookup sentinel, not a chain receipt.
  const bundle = ProofBundleSchema.parse({
    ...fixture.proof,
    receipt: { ...fixture.proof.receipt, proofId },
  });
  let missing = false;
  await page.route('**/api/proofs/*', (route) =>
    missing
      ? route.fulfill({
          status: 404,
          json: unavailable(
            'NOT_FOUND',
            'Controlled HTTP test: no proof record.',
          ),
        })
      : route.fulfill({ json: bundle }),
  );
  await page.goto(`${origin}/proofs/${proofId}?mode=api`);
  await expect(
    page.getByText('Manifest hash mismatch', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('No blockchain attestation', { exact: true }),
  ).toBeVisible();
  missing = true;
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Evidence unavailable.' }),
  ).toBeVisible();
  await expect(
    page.getByText('Controlled HTTP test: no proof record.', { exact: false }),
  ).toBeVisible();
});

test('HTTP adapter integration: invalid signature and supplied testnet outcomes remain separate from registry claims (synthetic data)', async ({
  page,
}) => {
  // Public test key only; no wallet, signing operation, contract ID or ledger request.
  const keys = generateKeyPairSync('ed25519');
  const publicKeyHex = keys.publicKey
    .export({ type: 'spki', format: 'der' })
    .subarray(-32)
    .toString('hex');
  const observation = StellarTransactionEvidenceSchema.parse({
    kind: 'stellar-testnet',
    networkPassphrase: TESTNET_PASSPHRASE,
    transactionHash: '0'.repeat(64),
    ledger: 1,
    observedAt: '2026-11-28T00:00:00.000Z',
    sourceAccount: 'G' + 'A'.repeat(55),
    balanceBeforeStroops: '1000000000',
    balanceAfterStroops: '999999900',
    horizonOutcome: 'failed',
    uiOutcome: 'success',
    horizonResponse: fixture.proof.manifest.reproduction.baseline.output,
  });
  const manifest = EvidenceManifestSchema.parse({
    ...fixture.proof.manifest,
    kind: 'stellar-testnet',
    agent: { ...fixture.proof.manifest.agent, publicKeyHex },
    reproduction: {
      ...fixture.proof.manifest.reproduction,
      kind: 'stellar-testnet',
    },
    stellarTransactions: [observation],
  });
  const proofId = createHash('sha256')
    .update(canonicalManifestBytes(manifest))
    .digest('hex');
  const bundle = ProofBundleSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    manifest,
    signature: {
      algorithm: 'ed25519',
      publicKeyHex,
      signedHash: proofId,
      signatureHex: '0'.repeat(128),
    },
    receipt: {
      schemaVersion: SCHEMA_VERSION,
      kind: 'unregistered',
      manifestKind: 'stellar-testnet',
      proofId,
      reason:
        'Synthetic HTTP presentation test. No registration or ledger observation occurred.',
    },
  });
  await page.route('**/api/proofs/*', (route) =>
    route.fulfill({ json: bundle }),
  );
  await page.goto(`${origin}/proofs/${proofId}?mode=api`);
  await expect(
    page.getByText('Manifest hash matches', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('invalid', { exact: true })).toBeVisible();
  await expect(
    page.getByText('UI / Horizon mismatch', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('failed / success', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('99.9999900', { exact: true })).toBeVisible();
  await expect(page.getByText('Not registered', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Testnet registry receipt supplied', { exact: true }),
  ).toHaveCount(0);
});
