import { expect, test, type BrowserContext } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ScanJobSchema } from '../../packages/shared/dist/index.js';

// Actual Fastify + SQLite + Next HTTP transport with explicitly seeded synthetic records.
// No AI inference, target browser exploration, sandbox job, signing, or ledger operation.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const web = 'http://127.0.0.1:3014';
const fixtures = JSON.parse(
  readFileSync(
    resolve(root, 'packages/shared/fixtures/development.fixtures.json'),
    'utf8',
  ),
);
const username = 'fixture-owner';
const password = `owner-${randomBytes(24).toString('hex')}`;
const backendToken = `backend-${randomBytes(24).toString('hex')}`;
const calls: { method: string; url: string; authorized: boolean }[] = [];
let child: ChildProcess;
let directory: string;
let stopApi: () => Promise<void>;
let context: BrowserContext;
let logs = '';

test.beforeAll(async ({ browser }) => {
  // Dynamic paths allow clean CI typechecking before the engine's generated build exists.
  const apiModule = pathToFileURL(resolve(root, 'apps/api/dist/index.js')).href;
  const coreModule = pathToFileURL(
    resolve(root, 'packages/core/dist/index.js'),
  ).href;
  const { buildApiServer, LabugSqliteStore, loadApiConfig } = await import(
    apiModule
  );
  const {
    ArtifactStore,
    DeterministicTestAiProvider,
    DisabledExecutionSandbox,
  } = await import(coreModule);
  directory = mkdtempSync(join(tmpdir(), 'labug-real-api-bridge-'));
  const store = new LabugSqliteStore(':memory:');
  store.createScanWithIdempotency({
    job: ScanJobSchema.parse(fixtures.scanJob),
    actorId: username,
    route: 'POST /api/scans',
    idempotencyKey: 'seeded-control-not-a-live-scan',
    requestDigest: '0'.repeat(64),
  });
  store.upsertBug(username, fixtures.bugs.items[0]);
  store.saveProof(username, fixtures.proof);
  const app = await buildApiServer({
    config: loadApiConfig({
      LABUG_API_TOKENS: JSON.stringify({ [backendToken]: username }),
      LABUG_AI_PROVIDER: 'deterministic-test',
      AI_PROVIDER: 'deterministic-test',
    }),
    store,
    artifacts: new ArtifactStore(directory),
    ai: new DeterministicTestAiProvider(),
    browser: {
      kind: 'playwright',
      isAvailable: async () => false,
      openSession: async () => {
        throw new Error(
          'Target browser is not provided by this transport test',
        );
      },
    },
    sandbox: new DisabledExecutionSandbox(),
    // Deliberately no explorer, patch engine, signer or registry; health must be degraded.
  });
  app.addHook(
    'onRequest',
    async (request: {
      method: string;
      url: string;
      headers: Record<string, string | undefined>;
    }) => {
      calls.push({
        method: request.method,
        url: request.url,
        authorized:
          request.headers['authorization'] === `Bearer ${backendToken}`,
      });
    },
  );
  const backend: string = await app.listen({ host: '127.0.0.1', port: 0 });
  stopApi = () => app.close();
  const environment: Record<string, string> = {};
  for (const key of [
    'PATH',
    'Path',
    'SystemRoot',
    'WINDIR',
    'TEMP',
    'TMP',
    'USERPROFILE',
    'LOCALAPPDATA',
  ]) {
    const value = process.env[key];
    if (value !== undefined) environment[key] = value;
  }
  child = spawn(
    process.execPath,
    [
      resolve(root, 'apps/web/node_modules/next/dist/bin/next'),
      'start',
      '--hostname',
      '127.0.0.1',
      '--port',
      '3014',
    ],
    {
      cwd: resolve(root, 'apps/web'),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...environment,
        NODE_ENV: 'production',
        LABUG_WEB_MODE: 'api',
        LABUG_LOCAL_BRIDGE: 'enabled',
        LABUG_BRIDGE_ORIGIN: web,
        LABUG_BACKEND_URL: backend,
        LABUG_BACKEND_TOKEN: backendToken,
        LABUG_BRIDGE_USERNAME: username,
        LABUG_BRIDGE_PASSWORD: password,
      },
    },
  );
  child.stdout?.on('data', (chunk: Buffer) => {
    logs = (logs + chunk.toString()).slice(-4000);
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    logs = (logs + chunk.toString()).slice(-4000);
  });
  await expect
    .poll(
      async () => {
        if (child.exitCode !== null)
          throw new Error(
            `Local web failed: ${logs.replaceAll(password, '[redacted]').replaceAll(backendToken, '[redacted]')}`,
          );
        try {
          return (
            await fetch(`${web}/api/health`, {
              signal: AbortSignal.timeout(1500),
            })
          ).status;
        } catch {
          return 0;
        }
      },
      { timeout: 25_000 },
    )
    .toBe(503);
  context = await browser.newContext({
    httpCredentials: { username, password, origin: web },
  });
});

test.afterAll(async () => {
  await context?.close();
  if (child && child.exitCode === null && child.signalCode === null) {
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
  await stopApi?.();
  if (directory) rmSync(directory, { recursive: true, force: true });
});

test('real Fastify bridge: public degraded health and owner authentication preserve backend credentials', async ({
  request,
}) => {
  const health = await request.get(`${web}/api/health`);
  expect(health.status()).toBe(503);
  expect((await health.json()).components).toEqual({
    engine: 'unavailable',
    browser: 'unavailable',
    stellar: 'unavailable',
  });
  expect(
    calls
      .filter((call) => call.url === '/api/health')
      .every((call) => !call.authorized),
  ).toBe(true);
  const unauthorized = await request.get(`${web}/api/scans/scan_fixture_v1`);
  expect(unauthorized.status()).toBe(401);
  expect(unauthorized.headers()['www-authenticate']).toContain('Basic');
  const page = await context.newPage();
  const browserHeaders: string[] = [];
  page.on('request', (request) => {
    browserHeaders.push(request.headers()['authorization'] ?? '');
  });
  await page.goto(`${web}/connect`);
  await expect(page).toHaveURL(`${web}/dashboard?mode=api`);
  await expect(
    page.getByRole('link', { name: 'Connect local backend' }),
  ).toBeVisible();
  expect(browserHeaders.some((value) => value.includes(backendToken))).toBe(
    false,
  );
  const markup = await page.content();
  expect(markup).not.toContain(backendToken);
  expect(markup).not.toContain(password);
  // Build-time secret leakage is also checked across every served browser chunk.
  const sources = await page
    .locator('script[src]')
    .evaluateAll((elements) =>
      elements.map((element) => (element as HTMLScriptElement).src),
    );
  for (const source of sources) {
    const chunk = await context.request.get(source);
    const text = await chunk.text();
    expect(text).not.toContain(backendToken);
    expect(text).not.toContain(password);
    expect(text).not.toContain('LABUG_BACKEND_TOKEN');
  }
  await page.close();
});

test('real Fastify bridge: seeded SQLite scan, events, bug and proof render through unchanged shared schemas', async () => {
  const page = await context.newPage();
  await page.goto(`${web}/connect`);
  await page.goto(`${web}/scans/scan_fixture_v1?mode=api`);
  await expect(page.getByText('Scan queued', { exact: true })).toHaveCount(1);
  await expect(page.getByLabel('Simulated experience')).toHaveCount(0);
  await page.goto(`${web}/bugs/bug_fixture_v1?mode=api`);
  await expect(
    page.getByText('Confirmed · fixture', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Request isolated fix', exact: true })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'No job was submitted.' }),
  ).toBeVisible();
  await page.goto(`${web}/proofs/${fixtures.proof.receipt.proofId}?mode=api`);
  await expect(
    page.getByText('Manifest hash matches', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('No blockchain attestation', { exact: true }),
  ).toBeVisible();
  expect(
    calls.some(
      (call) =>
        call.url.startsWith('/api/scans/scan_fixture_v1/events?after=') &&
        call.authorized,
    ),
  ).toBe(true);
  expect(
    calls.some(
      (call) => call.url === '/api/bugs/bug_fixture_v1' && call.authorized,
    ),
  ).toBe(true);
  expect(
    calls.some(
      (call) => call.url.startsWith('/api/proofs/') && call.authorized,
    ),
  ).toBe(true);
  expect(calls.some((call) => call.method === 'POST')).toBe(false);
  await page.close();
});

test('real Fastify bridge: absent proof/registry stay unavailable and mutations cannot launch host execution', async () => {
  const page = await context.newPage();
  await page.goto(`${web}/connect`);
  const absent = await context.request.get(
    `${web}/api/proofs/${'0'.repeat(64)}`,
  );
  expect(absent.status()).toBe(404);
  const verify = await context.request.get(
    `${web}/api/verify/${'0'.repeat(64)}`,
  );
  expect(verify.status()).toBe(503);
  expect((await verify.json()).error.code).toBe('COMPONENT_UNAVAILABLE');
  const rejected = await context.request.post(`${web}/api/scans`, {
    headers: {
      Origin: web,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'controlled-test-no-job',
    },
    data: fixtures.scanRequest,
  });
  expect(rejected.status()).toBe(503);
  expect((await rejected.json()).error.message).toContain(
    'No job was submitted.',
  );
  const forged = await context.request.get(`${web}/api/health`, {
    headers: { Origin: 'http://127.0.0.1:3001' },
  });
  expect(forged.status()).toBe(403);
  expect(calls.some((call) => call.method === 'POST')).toBe(false);
  await page.close();
});
