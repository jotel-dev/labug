import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { SCHEMA_VERSION } from '@labug/shared/v1';
import {
  ArtifactStore,
  DeterministicTestAiProvider,
  DisabledExecutionSandbox,
} from '@labug/core';
import { buildApiServer } from '../dist/server.js';
import { loadApiConfig } from '../dist/config.js';
import { LabugSqliteStore } from '../dist/store.js';

async function makeServer() {
  const store = new LabugSqliteStore(':memory:');
  const artifacts = new ArtifactStore(
    mkdtempSync(join(tmpdir(), 'labug-orders-')),
  );
  const config = loadApiConfig({
    LABUG_DATABASE_PATH: ':memory:',
    LABUG_REQUIRE_PAID_REPAIR: 'true',
    LABUG_API_TOKENS: JSON.stringify({
      'token-owner-1-16ch': 'owner-1',
      'token-owner-2-16ch': 'owner-2',
    }),
    LABUG_SESSION_SECRET: 'test-session-secret-at-least-32-chars!!',
  });
  const app = await buildApiServer({
    config,
    store,
    artifacts,
    ai: new DeterministicTestAiProvider(),
    browser: {
      kind: 'disabled',
      isAvailable: async () => false,
      startSession: async () => {
        throw new Error('disabled');
      },
    },
    sandbox: new DisabledExecutionSandbox('test'),
    escrowVerifier: async ({ transactionHash }) =>
      transactionHash.startsWith('bad')
        ? { ok: false, reason: 'On-chain transaction not found or mismatched' }
        : { ok: true },
  });
  return { app, store };
}

test('Repair orders enforce lifecycle state machine, owner isolation, and reject duplicate funding/refunds', async () => {
  const { app, store } = await makeServer();
  const commit = '7919529f2a9205585e5d51e4f732c6d0acc2ed86';
  store.createScanWithIdempotency({
    actorId: 'owner-1',
    route: 'POST /api/scans',
    idempotencyKey: 'k1',
    requestDigest: 'd1'.repeat(32),
    job: {
      schemaVersion: SCHEMA_VERSION,
      id: 'scan_test_order_1',
      status: 'completed',
      phase: 'attestation',
      createdAt: '2026-11-30T16:00:00.000Z',
      startedAt: '2026-11-30T16:00:01.000Z',
      finishedAt: '2026-11-30T16:00:10.000Z',
      bugCount: 1,
      confirmedBugCount: 1,
      request: {
        schemaVersion: SCHEMA_VERSION,
        targetUrl: 'http://127.0.0.1:3001/',
        repository: {
          url: 'https://github.com/jotel-dev/labug.git',
          baseCommit: commit,
        },
        authorization: {
          confirmed: true,
          actorId: 'owner-1',
          grantedAt: '2026-11-30T15:59:00.000Z',
          expiresAt: '2026-11-30T17:00:00.000Z',
          allowedOrigins: ['http://127.0.0.1:3001'],
          localDemoOrigin: 'http://127.0.0.1:3001',
        },
        limits: {
          maxDurationMs: 60000,
          maxActions: 10,
          maxRetries: 0,
          memoryMiB: 512,
          cpuMillis: 30000,
          maxFuzzCases: 10,
          maxEvidenceBytes: 1000000,
        },
        seed: '0123456789abcdef',
      },
      error: null,
    },
  });
  store.upsertBug('owner-1', {
    schemaVersion: SCHEMA_VERSION,
    id: 'bug_test_order_1',
    scanId: 'scan_test_order_1',
    status: 'confirmed',
    severity: 'high',
    title: 'False success toast on failed payment',
    impact: 'Payment form reports success when transaction is rejected.',
    discoveredAt: '2026-11-30T16:00:05.000Z',
    reproduction: {
      kind: 'local',
      test: {
        path: 'tests/repro.spec.ts',
        sha256: 'aa'.repeat(32),
        bytes: 128,
        mediaType: 'text/x-typescript',
      },
      steps: ['Open payment lab', 'Submit invalid amount'],
      screenshot: null,
      baseline: {
        commit,
        testSha256: 'aa'.repeat(32),
        outcome: 'failed',
        exitCode: 1,
        assertionFailures: 1,
        durationMs: 120,
        output: {
          path: 'logs/baseline.txt',
          sha256: 'bb'.repeat(32),
          bytes: 64,
          mediaType: 'text/plain',
        },
      },
    },
  });

  // 1. Create repair order
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/orders',
    headers: { authorization: 'Bearer token-owner-1-16ch' },
    payload: {
      schemaVersion: SCHEMA_VERSION,
      bugId: 'bug_test_order_1',
      amountStroops: '50000000',
    },
  });
  assert.equal(createRes.statusCode, 201, createRes.body);
  const order = createRes.json();
  assert.equal(order.status, 'awaiting-funding');
  assert.equal(order.pricing.amountStroops, '50000000');

  // 2. Owner 2 cannot read or mutate Owner 1's order
  const crossOwner = await app.inject({
    method: 'GET',
    url: `/api/orders/${order.id}`,
    headers: { authorization: 'Bearer token-owner-2-16ch' },
  });
  assert.equal(crossOwner.statusCode, 404);

  // 3. Cannot bypass payment using original fix endpoint
  const unpaidFix = await app.inject({
    method: 'POST',
    url: '/api/bugs/bug_test_order_1/fix',
    headers: {
      authorization: 'Bearer token-owner-1-16ch',
      'idempotency-key': 'fix-unpaid-1',
    },
    payload: {
      schemaVersion: SCHEMA_VERSION,
      baseCommit: commit,
      reproductionTestSha256: 'aa'.repeat(32),
    },
  });
  assert.equal(unpaidFix.statusCode, 409);

  // 4. Cannot accept settlement before funding/evidence
  const prematureAccept = await app.inject({
    method: 'POST',
    url: `/api/orders/${order.id}/escrow`,
    headers: { authorization: 'Bearer token-owner-1-16ch' },
    payload: {
      schemaVersion: SCHEMA_VERSION,
      action: 'accept',
      transactionHash: 'cc'.repeat(32),
    },
  });
  assert.equal(prematureAccept.statusCode, 409);

  // 4. Fund order
  const fundRes = await app.inject({
    method: 'POST',
    url: `/api/orders/${order.id}/escrow`,
    headers: { authorization: 'Bearer token-owner-1-16ch' },
    payload: {
      schemaVersion: SCHEMA_VERSION,
      action: 'fund',
      transactionHash: 'dd'.repeat(32),
      developerAccount:
        'GARAMJV2YXED7GJYFVVFXAKBRI5X3CXY5FY26UCXH4MJMPGUXAN73I6R',
    },
  });
  assert.equal(fundRes.statusCode, 200);
  assert.equal(fundRes.json().status, 'funded');

  // 5. Duplicate funding rejected
  const dupFund = await app.inject({
    method: 'POST',
    url: `/api/orders/${order.id}/escrow`,
    headers: { authorization: 'Bearer token-owner-1-16ch' },
    payload: {
      schemaVersion: SCHEMA_VERSION,
      action: 'fund',
      transactionHash: 'ee'.repeat(32),
    },
  });
  assert.equal(dupFund.statusCode, 409);

  // 6. Refund funded order & reject double refund
  const refundRes = await app.inject({
    method: 'POST',
    url: `/api/orders/${order.id}/escrow`,
    headers: { authorization: 'Bearer token-owner-1-16ch' },
    payload: {
      schemaVersion: SCHEMA_VERSION,
      action: 'refund',
      transactionHash: 'ff'.repeat(32),
    },
  });
  assert.equal(refundRes.statusCode, 200);
  assert.equal(refundRes.json().status, 'refunded');

  const doubleRefund = await app.inject({
    method: 'POST',
    url: `/api/orders/${order.id}/escrow`,
    headers: { authorization: 'Bearer token-owner-1-16ch' },
    payload: {
      schemaVersion: SCHEMA_VERSION,
      action: 'refund',
      transactionHash: '11'.repeat(32),
    },
  });
  assert.equal(doubleRefund.statusCode, 409);

  await app.close();
});
