import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { once } from 'node:events';
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
import {
  ApiErrorSchema,
  FixJobSchema,
  ScanJobSchema,
  ScanRequestSchema,
  SCHEMA_VERSION,
} from '@labug/shared/v1';
import { httpApiClient, ProductError } from './product-api.ts';
import {
  apiBaseUrl,
  resolveSourceMode,
  webConfiguration,
} from './api-config.ts';
import { apiServices, scopeServices, sourceHref } from './product-services.ts';

// Controlled loopback HTTP responses only: no AI provider, runner, target, wallet or ledger.
async function server(
  t: TestContext,
  handle: (request: IncomingMessage, response: ServerResponse) => void,
) {
  const instance = createServer(handle);
  instance.listen(0, '127.0.0.1');
  await once(instance, 'listening');
  const address = instance.address();
  assert(address && typeof address !== 'string');
  t.after(async () => {
    instance.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      instance.close((error) => (error ? reject(error) : resolve())),
    );
  });
  return `http://127.0.0.1:${address.port}/api`;
}
function json(response: ServerResponse, value: unknown, status = 200) {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}
function apiError(code = 'COMPONENT_UNAVAILABLE', retryable = true) {
  return ApiErrorSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    requestId: 'controlled-http-test',
    error: {
      code,
      message: 'Controlled HTTP fixture: operation unavailable.',
      retryable,
      details: [],
    },
  });
}
const fixRequest = {
  schemaVersion: SCHEMA_VERSION,
  baseCommit: fixtures.scanRequest.repository.baseCommit,
  reproductionTestSha256: fixtures.proof.manifest.reproduction.test.sha256,
};
const scanRequest = ScanRequestSchema.parse(fixtures.scanRequest);

test('public API configuration rejects credentials, unsafe paths, mixed public HTTP and implicit fixture selection', () => {
  assert.equal(apiBaseUrl(), '/api');
  assert.equal(
    apiBaseUrl('https://backend.example/api/'),
    'https://backend.example/api',
  );
  assert.equal(
    apiBaseUrl('http://127.0.0.1:3002'),
    'http://127.0.0.1:3002/api',
  );
  for (const value of [
    'https://user:secret@backend.example/api',
    '//backend.example/api',
    'http://backend.example/api',
    'https://backend.example/v2',
    'https://backend.example/api?token=secret',
    'https://backend.example/api#token',
    'https://backend.example/x/../api',
    'https://backend.example/%61pi',
  ])
    assert.throws(() => apiBaseUrl(value), /LABUG_API_URL/);
  assert.equal(resolveSourceMode(undefined, 'fixture'), 'fixture');
  assert.equal(resolveSourceMode('api', 'fixture'), 'api');
  assert.equal(resolveSourceMode('unknown', 'fixture'), 'api');
  assert.equal(resolveSourceMode(['fixture', 'api'], 'fixture'), 'api');
  assert.equal(sourceHref('/dashboard', 'api'), '/dashboard?mode=api');
  const configuration = webConfiguration({
    ANTHROPIC_API_KEY: 'not-forwarded',
    STELLAR_SECRET: 'not-forwarded',
  });
  assert.deepEqual(Object.keys(configuration).sort(), [
    'apiBaseUrl',
    'defaultMode',
    'readRetries',
    'timeoutMs',
  ]);
  assert.equal(configuration.readRetries, 0);
  for (const env of [
    { LABUG_WEB_MODE: 'silent-fallback' },
    { LABUG_API_READ_RETRIES: '3' },
    { LABUG_API_TIMEOUT_MS: 'NaN' },
  ])
    assert.throws(() => webConfiguration(env));
});

test('HTTP adapter integration: all nine documented operations validate controlled shared responses', async (t) => {
  const calls: string[] = [];
  const submitted: unknown[] = [];
  const scan = ScanJobSchema.parse(fixtures.scanJob);
  const bug = fixtures.bugs.items[0]!;
  const fix = FixJobSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    id: 'fix_http_fixture',
    scanId: scan.id,
    bugId: bug.id,
    status: 'queued',
    createdAt: scan.createdAt,
    startedAt: null,
    finishedAt: null,
    error: null,
  });
  const operations = new Map<string, unknown>([
    ['POST /api/scans', scan],
    [`GET /api/scans/${scan.id}`, scan],
    [`GET /api/scans/${scan.id}/events?after=0`, fixtures.events],
    [`GET /api/scans/${scan.id}/bugs`, fixtures.bugs],
    [`GET /api/bugs/${bug.id}`, bug],
    [`POST /api/bugs/${bug.id}/fix`, fix],
    [`GET /api/proofs/${fixtures.proof.receipt.proofId}`, fixtures.proof],
    [`GET /api/verify/${'0'.repeat(64)}`, fixtures.verification],
    ['GET /api/health', fixtures.health],
  ]);
  const baseUrl = await server(t, (request, response) => {
    const key = `${request.method} ${request.url}`;
    calls.push(key);
    if (request.method === 'POST') {
      assert.match(String(request.headers['idempotency-key']), /http-/);
      const bytes: Buffer[] = [];
      request.on('data', (chunk: Buffer) => bytes.push(chunk));
      request.on('end', () => {
        submitted.push(JSON.parse(Buffer.concat(bytes).toString('utf8')));
        json(response, operations.get(key), 202);
      });
    } else
      json(
        response,
        operations.get(key),
        key === 'GET /api/health' ? 503 : 200,
      );
  });
  const client = httpApiClient(fetch, { baseUrl });
  assert.deepEqual(await client.createScan(scan.request, 'http-scan'), scan);
  assert.deepEqual(await client.getScan(scan.id), scan);
  assert.deepEqual(await client.getEvents(scan.id, 0), fixtures.events);
  assert.deepEqual(await client.getBugs(scan.id), fixtures.bugs);
  assert.deepEqual(await client.getBug(bug.id), bug);
  assert.deepEqual(await client.fixBug(bug.id, fixRequest, 'http-fix'), fix);
  assert.deepEqual(
    await client.getProof(fixtures.proof.receipt.proofId),
    fixtures.proof,
  );
  assert.deepEqual(
    await client.verifyTransaction('0'.repeat(64)),
    fixtures.verification,
  );
  assert.deepEqual(await client.health(), fixtures.health);
  assert.equal(calls.length, 9);
  assert.deepEqual(submitted, [scan.request, fixRequest]);
});

test('HTTP adapter integration: invalid schemas, malformed JSON, wrong identities and missing proofs are rejected', async (t) => {
  let responseMode = 'schema';
  const baseUrl = await server(t, (_request, response) => {
    if (responseMode === 'schema')
      json(response, { ...fixtures.scanJob, schemaVersion: 'unsupported' });
    else if (responseMode === 'identity')
      json(response, { ...fixtures.scanJob, id: 'scan_another' });
    else if (responseMode === 'request')
      json(
        response,
        {
          ...fixtures.scanJob,
          request: { ...fixtures.scanJob.request, seed: '2'.repeat(16) },
        },
        202,
      );
    else if (responseMode === 'json') {
      response.writeHead(200);
      response.end('<html>not JSON</html>');
    } else json(response, apiError('NOT_FOUND', false), 404);
  });
  const client = httpApiClient(fetch, { baseUrl, readRetries: 2 });
  await assert.rejects(client.getScan(fixtures.scanJob.id), /shared interface/);
  responseMode = 'identity';
  await assert.rejects(
    client.getScan(fixtures.scanJob.id),
    /identity mismatch/,
  );
  responseMode = 'request';
  await assert.rejects(
    client.createScan(scanRequest, 'http-changed'),
    /does not match/,
  );
  responseMode = 'json';
  await assert.rejects(client.getScan(fixtures.scanJob.id), /invalid JSON/);
  responseMode = 'missing';
  await assert.rejects(
    client.getProof('0'.repeat(64)),
    (error: unknown) =>
      error instanceof ProductError &&
      error.code === 'NOT_FOUND' &&
      error.status === 404 &&
      error.requestId === 'controlled-http-test',
  );
});

test('HTTP adapter integration: bounded GET retries honor retryability and never replay mutations', async (t) => {
  let calls = 0;
  let available = false;
  let retryable = true;
  const baseUrl = await server(t, (_request, response) => {
    calls++;
    if (available || calls === 2) json(response, fixtures.scanJob);
    else json(response, apiError('COMPONENT_UNAVAILABLE', retryable), 503);
  });
  const client = httpApiClient(fetch, { baseUrl, readRetries: 1 });
  await client.getScan(fixtures.scanJob.id);
  assert.equal(calls, 2);
  calls = 0;
  retryable = false;
  await assert.rejects(client.getScan(fixtures.scanJob.id));
  assert.equal(calls, 1);
  calls = 0;
  retryable = true;
  await assert.rejects(client.createScan(scanRequest, 'http-post'));
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(
    client.fixBug(fixtures.bugs.items[0]!.id, fixRequest, 'http-fix-failure'),
  );
  assert.equal(calls, 1);
  available = true;
});

test('HTTP adapter integration: unavailable backend exhausts a finite read budget without fixtures', async (t) => {
  let calls = 0;
  const baseUrl = await server(t, (_request, response) => {
    calls++;
    json(response, apiError(), 503);
  });
  const client = httpApiClient(fetch, { baseUrl, readRetries: 2 });
  await assert.rejects(
    client.getScan(fixtures.scanJob.id),
    /Controlled HTTP fixture/,
  );
  assert.equal(calls, 3);
});

test('HTTP adapter integration: caller cancellation and deadlines abort pending response bodies', async (t) => {
  let begun: () => void = () => {};
  const started = new Promise<void>((resolve) => {
    begun = resolve;
  });
  const baseUrl = await server(t, (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.write('{');
    begun();
  });
  const controller = new AbortController();
  const client = httpApiClient(fetch, {
    baseUrl,
    timeoutMs: 2000,
    readRetries: 2,
  });
  const cancelled = assert.rejects(
    client.withSignal(controller.signal).getScan(fixtures.scanJob.id),
    (error: unknown) => error instanceof Error && error.name === 'AbortError',
  );
  await started;
  controller.abort();
  await cancelled;
  await assert.rejects(
    httpApiClient(fetch, { baseUrl, timeoutMs: 40 }).getScan(
      fixtures.scanJob.id,
    ),
    (error: unknown) =>
      error instanceof ProductError && error.code === 'TIMEOUT',
  );
});

test('HTTP adapter integration: advertised and chunked oversized or invalid UTF-8 bodies are rejected', async (t) => {
  let mode = 'advertised';
  const baseUrl = await server(t, (_request, response) => {
    if (mode === 'advertised') {
      response.writeHead(200, { 'Content-Length': '1048577' });
      response.end('x');
    } else if (mode === 'chunked') {
      response.writeHead(200);
      response.end('x'.repeat(1_048_577));
    } else {
      response.writeHead(200);
      response.end(Buffer.from([0xff]));
    }
  });
  const client = httpApiClient(fetch, { baseUrl });
  await assert.rejects(client.getScan(fixtures.scanJob.id), /1 MiB/);
  mode = 'chunked';
  await assert.rejects(client.getScan(fixtures.scanJob.id), /1 MiB/);
  mode = 'utf8';
  await assert.rejects(client.getScan(fixtures.scanJob.id), /invalid UTF-8/);
});

test('HTTP adapter integration: scoped requests share session metadata and use credentialed explicit origins', async (t) => {
  const baseUrl = await server(t, (_request, response) =>
    json(response, fixtures.scanJob),
  );
  const services = apiServices(httpApiClient(fetch, { baseUrl }));
  await scopeServices(services, new AbortController().signal).api.getScan(
    fixtures.scanJob.id,
  );
  assert.equal((await services.history()).length, 1);
  let credentials: RequestCredentials | undefined;
  const client = httpApiClient(
    async (_input, init) => {
      credentials = init?.credentials;
      return new Response(JSON.stringify(fixtures.health));
    },
    { baseUrl: 'https://backend.example/api' },
  );
  await client.health();
  assert.equal(credentials, 'include');
});
