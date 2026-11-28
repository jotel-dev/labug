import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
import { ApiErrorSchema, SCHEMA_VERSION } from '@labug/shared/v1';
import { backendBridge, bridgeConfiguration } from './backend-bridge.ts';

const env = {
  LABUG_LOCAL_BRIDGE: 'enabled',
  LABUG_BACKEND_TOKEN: 'controlled-backend-token-not-real',
  LABUG_BRIDGE_PASSWORD: 'controlled-local-owner-password-not-real',
};
const config = bridgeConfiguration(env)!;
const credentials = `Basic ${Buffer.from(`${config.username}:${config.password}`).toString('base64')}`;
function request(path: string, options: RequestInit = {}) {
  return new Request(config.origin + path, {
    ...options,
    headers: {
      Host: '127.0.0.1:3000',
      Authorization: credentials,
      'Sec-Fetch-Site': 'same-origin',
      ...options.headers,
    },
  });
}
const json = (data: unknown, status = 200) => Response.json(data, { status });

test('local owner bridge configuration is opt-in, loopback-only and keeps distinct secrets', () => {
  assert.equal(bridgeConfiguration({}), null);
  for (const value of [
    'https://example.com',
    'http://localhost:3002',
    'http://127.0.0.1:3001',
    'http://127.0.0.1:3002/api',
    'http://127.0.0.1:3002?x=1',
    'http://user:pass@127.0.0.1:3002',
  ])
    assert.throws(() =>
      bridgeConfiguration({ ...env, LABUG_BACKEND_URL: value }),
    );
  assert.throws(() =>
    bridgeConfiguration({
      ...env,
      LABUG_BRIDGE_PASSWORD: env.LABUG_BACKEND_TOKEN,
    }),
  );
  assert.throws(() =>
    bridgeConfiguration({ ...env, LABUG_BRIDGE_PASSWORD: 'weak' }),
  );
  assert.throws(() =>
    bridgeConfiguration({ ...env, LABUG_BACKEND_TOKEN: '<placeholder>' }),
  );
  assert.equal(config.backend, 'http://127.0.0.1:3002');
});

test('unconfigured owner bridge returns a validated unavailable error without an upstream call', async () => {
  const result = await backendBridge(
    request('/api/health'),
    () => null,
    () => {
      throw new Error('Must not fetch');
    },
  );
  assert.equal(result.status, 503);
  const data = ApiErrorSchema.parse(await result.json());
  assert.equal(data.error.code, 'COMPONENT_UNAVAILABLE');
  assert.equal(result.headers.get('cache-control'), 'no-store');
});

test('private backend reads require local owner authentication and reject origin/host spoofing', async () => {
  let calls = 0;
  const upstream: typeof fetch = async () => {
    calls++;
    return json(fixtures.scanJob);
  };
  for (const headers of [
    { Authorization: '' },
    { Authorization: 'Bearer browser-supplied-token' },
    { Authorization: 'Basic !!!' },
    {
      Authorization: `Basic ${Buffer.from('member-1:wrong-password').toString('base64')}`,
    },
  ]) {
    const result = await backendBridge(
      request('/api/scans/scan_fixture_v1', { headers }),
      () => config,
      upstream,
    );
    assert.equal(result.status, 401);
    assert.match(result.headers.get('www-authenticate')!, /^Basic /);
  }
  for (const headers of [
    { Host: 'attacker.invalid' },
    { Origin: 'http://127.0.0.1:3001' },
    { Origin: 'null' },
    { 'Sec-Fetch-Site': 'same-site' },
    { 'Sec-Fetch-Site': 'cross-site' },
    { 'X-Forwarded-Host': 'attacker.invalid' },
    { 'X-Forwarded-Proto': 'https' },
    { Forwarded: 'host=attacker.invalid' },
  ]) {
    const result = await backendBridge(
      request('/api/scans/scan_fixture_v1', { headers }),
      () => config,
      upstream,
    );
    assert.equal(result.status, 403);
  }
  assert.equal(calls, 0);
});

test('read bridge replaces browser credentials, strips untrusted headers and validates shared payloads', async () => {
  const result = await backendBridge(
    request('/api/scans/scan_fixture_v1', {
      headers: {
        Cookie: 'private-browser-cookie',
        'X-Arbitrary-Header': 'do-not-forward',
        'X-Forwarded-Host': '127.0.0.1:3000',
        'X-Forwarded-Proto': 'http',
      },
    }),
    () => config,
    async (url, options) => {
      assert.equal(url, 'http://127.0.0.1:3002/api/scans/scan_fixture_v1');
      const headers = new Headers(options?.headers);
      assert.equal(headers.get('authorization'), `Bearer ${config.token}`);
      assert.equal(headers.get('cookie'), null);
      assert.equal(headers.get('x-arbitrary-header'), null);
      assert.equal(options?.redirect, 'error');
      assert.equal(options?.credentials, 'omit');
      return new Response(JSON.stringify(fixtures.scanJob), {
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': 'do-not-forward',
          Location: 'http://attacker.invalid',
        },
      });
    },
  );
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), fixtures.scanJob);
  assert.equal(result.headers.get('set-cookie'), null);
  assert.equal(result.headers.get('location'), null);
});

test('public health and verification do not receive the owner backend token', async () => {
  for (const path of ['/api/health', `/api/verify/${'f'.repeat(64)}`]) {
    const result = await backendBridge(
      request(path, { headers: { Authorization: '' } }),
      () => config,
      async (_url, options) => {
        assert.equal(new Headers(options?.headers).get('authorization'), null);
        return path.endsWith('/health')
          ? json(fixtures.health, 503)
          : json(
              {
                schemaVersion: SCHEMA_VERSION,
                requestId: 'controlled-missing-proof',
                error: {
                  code: 'COMPONENT_UNAVAILABLE',
                  message: 'No registry reader is installed.',
                  retryable: false,
                  details: [],
                },
              },
              503,
            );
      },
    );
    assert.equal(result.status, 503);
  }
});

test('scan and fix mutations cannot bypass missing verified execution isolation', async () => {
  for (const path of ['/api/scans', '/api/bugs/bug_fixture_v1/fix']) {
    const result = await backendBridge(
      request(path, {
        method: 'POST',
        headers: { Origin: config.origin },
        body: '{}',
      }),
      () => config,
      () => {
        throw new Error('Must not dispatch a job');
      },
    );
    assert.equal(result.status, 503);
    assert.match(
      ApiErrorSchema.parse(await result.json()).error.message,
      /No job was submitted/,
    );
    const noOrigin = await backendBridge(
      request(path, { method: 'POST' }),
      () => config,
    );
    assert.equal(noOrigin.status, 403);
  }
});

test('bridge rejects unsupported routes and ambiguous cursors before upstream access', async () => {
  for (const path of [
    '/api/admin',
    '/api/scans/invalid',
    '/api/health?token=secret',
    '/api/scans/scan_fixture_v1/events?after=1&after=2',
    '/api/scans/scan_fixture_v1/events?after=9007199254740992',
    '/api/scans/scan_fixture_v1/events?next=0',
    '/api/scans/scan_fixture_v1/events?after=-1',
    '/api/scans/scan_fixture_v1%2Fsecret',
  ]) {
    const result = await backendBridge(
      request(path),
      () => config,
      () => {
        throw new Error('Must not fetch');
      },
    );
    assert.equal(result.status, 404, path);
  }
});

test('invalid, oversized and credential-bearing upstream responses never become trusted evidence', async () => {
  const replies = [
    () => json({ invalid: true }),
    () =>
      new Response('{invalid', {
        headers: { 'Content-Type': 'application/json' },
      }),
    () =>
      new Response('x'.repeat(1_048_577), {
        headers: { 'Content-Type': 'application/json' },
      }),
    () => new Response('<html>upstream unavailable</html>'),
    () => json({ ...fixtures.scanJob, secret: config.token }),
    () => json({ ...fixtures.scanJob, secret: config.password }),
  ];
  for (const reply of replies) {
    const result = await backendBridge(
      request('/api/scans/scan_fixture_v1'),
      () => config,
      async () => reply(),
    );
    assert.equal(result.status, 502);
    const text = await result.text();
    assert.ok(!text.includes(config.token));
    assert.ok(!text.includes(config.password));
    assert.match(text, /No fixture data was substituted/);
  }
});

test('JSON escaping cannot leak a configured credential through a valid backend error', async () => {
  const escaped = { ...config, token: 'controlled-"quoted\\token-1234' };
  const result = await backendBridge(
    request('/api/scans/scan_fixture_v1'),
    () => escaped,
    async () =>
      json(
        {
          schemaVersion: SCHEMA_VERSION,
          requestId: 'controlled-error',
          error: {
            code: 'INTERNAL_ERROR',
            message: `Rejected token: ${escaped.token}`,
            retryable: false,
            details: [],
          },
        },
        500,
      ),
  );
  assert.equal(result.status, 502);
  const output = await result.text();
  assert.ok(!output.includes('quoted'));
  assert.equal(
    ApiErrorSchema.parse(JSON.parse(output)).error.code,
    'UPSTREAM_FAILED',
  );
});

test('connect challenges the local owner, then redirects only to the API dashboard', async () => {
  const result = await backendBridge(
    request('/connect'),
    () => config,
    () => {
      throw new Error('Connect is local');
    },
  );
  assert.equal(result.status, 303);
  assert.equal(result.headers.get('location'), '/dashboard?mode=api');
  const cancelled = await backendBridge(
    request('/api/scans/scan_fixture_v1', { signal: AbortSignal.abort() }),
    () => config,
    async (_url, options) => {
      options?.signal?.throwIfAborted();
      throw new Error('Cancelled');
    },
  );
  assert.equal(cancelled.status, 504);
});
