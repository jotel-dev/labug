import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ApiErrorSchema,
  AttestableManifestSchema,
  BugReportSchema,
  EvidenceManifestSchema,
  HealthResponseSchema,
  ProofReceiptSchema,
  RepositoryUrlSchema,
  SafePathSchema,
  ScanEventsResponseSchema,
  ScanJobSchema,
  ScanRequestSchema,
  SCHEMA_VERSION,
  StellarTransactionEvidenceSchema,
  VerificationResultSchema,
  canTransition,
} from '../dist/index.js';
import { base, digest, manifest, request, run, time } from './helpers.mjs';

test('request requires positive authorization and the exact local exception', () => {
  assert.equal(ScanRequestSchema.safeParse(request()).success, true);
  const value = request();
  value.authorization.confirmed = false;
  assert.equal(ScanRequestSchema.safeParse(value).success, false);
  const noException = request();
  noException.authorization.localDemoOrigin = null;
  assert.equal(ScanRequestSchema.safeParse(noException).success, false);
  const wrongScope = request();
  wrongScope.authorization.allowedOrigins = ['https://example.invalid'];
  assert.equal(ScanRequestSchema.safeParse(wrongScope).success, false);
});
test('malformed URLs return validation errors, never parser exceptions', () => {
  for (const invalid of [
    'invalid',
    'file:///etc/passwd',
    'https://user:secret@example.invalid/',
  ]) {
    assert.equal(RepositoryUrlSchema.safeParse(invalid).success, false);
    assert.equal(
      ScanRequestSchema.safeParse({ ...request(), targetUrl: invalid }).success,
      false,
    );
  }
});
test('non-demo literals and internal aliases cannot use the local exception', () => {
  for (const origin of [
    'http://127.0.0.1:3002',
    'http://169.254.169.254',
    'http://localhost:3001',
    'http://[::1]:3001',
  ]) {
    const value = request();
    value.targetUrl = origin + '/';
    value.authorization.allowedOrigins = [origin];
    value.authorization.localDemoOrigin = null;
    assert.equal(ScanRequestSchema.safeParse(value).success, false, origin);
  }
});
test('resource bounds and authorization expiry are part of the contract', () => {
  const value = request();
  value.limits.maxRetries = 3;
  assert.equal(ScanRequestSchema.safeParse(value).success, false);
  const expired = request();
  expired.authorization.expiresAt = time;
  assert.equal(ScanRequestSchema.safeParse(expired).success, false);
});
test('job lifecycle fields and transitions agree', () => {
  const job = {
    schemaVersion: SCHEMA_VERSION,
    id: 'scan_fixture_v1',
    request: request(),
    status: 'queued',
    createdAt: time,
    startedAt: null,
    finishedAt: null,
    error: null,
    phase: 'authorization',
    bugCount: 0,
    confirmedBugCount: 0,
  };
  assert.equal(ScanJobSchema.safeParse(job).success, true);
  assert.equal(
    ScanJobSchema.safeParse({ ...job, status: 'running' }).success,
    false,
  );
  assert.equal(
    ScanJobSchema.safeParse({ ...job, status: 'completed', finishedAt: time })
      .success,
    false,
  );
  assert.equal(
    ScanJobSchema.safeParse({ ...job, status: 'failed', finishedAt: time })
      .success,
    false,
  );
  assert.equal(canTransition('queued', 'running'), true);
  assert.equal(canTransition('running', 'cancelled'), true);
  for (const terminal of ['completed', 'failed', 'cancelled'])
    assert.equal(canTransition(terminal, 'running'), false);
});
test('only an assertion failure can confirm a bug', () => {
  const bug = {
    schemaVersion: SCHEMA_VERSION,
    id: 'bug_fixture_v1',
    scanId: 'scan_fixture_v1',
    title: 'Synthetic finding',
    severity: 'low',
    impact: 'Fixture only',
    discoveredAt: time,
    status: 'suspected',
    reproduction: null,
  };
  assert.equal(BugReportSchema.safeParse(bug).success, true);
  assert.equal(
    BugReportSchema.safeParse({ ...bug, status: 'confirmed' }).success,
    false,
  );
  const reproduction = manifest().reproduction;
  assert.equal(
    BugReportSchema.safeParse({ ...bug, status: 'confirmed', reproduction })
      .success,
    true,
  );
  reproduction.baseline = run('error');
  assert.equal(
    BugReportSchema.safeParse({ ...bug, status: 'confirmed', reproduction })
      .success,
    false,
  );
});
test('simulated evidence cannot carry on-chain fields or become attestable', () => {
  const value = manifest();
  assert.equal(EvidenceManifestSchema.safeParse(value).success, true);
  assert.equal(AttestableManifestSchema.safeParse(value).success, false);
  assert.equal(
    StellarTransactionEvidenceSchema.safeParse({
      ...value.stellarTransactions[0],
      transactionHash: 'not-a-real-transaction',
    }).success,
    false,
  );
  assert.equal(
    ProofReceiptSchema.safeParse({
      schemaVersion: SCHEMA_VERSION,
      kind: 'stellar-testnet',
      manifestKind: 'simulated',
      proofId: digest,
    }).success,
    false,
  );
  assert.equal(
    VerificationResultSchema.safeParse({
      schemaVersion: SCHEMA_VERSION,
      status: 'integrity-verified',
      kind: 'simulated',
      proofId: digest,
    }).success,
    false,
  );
});
test('patch and every reproduction stage preserve the test identity', () => {
  const value = manifest();
  value.patch.changedPaths.push(value.reproduction.test.path);
  assert.equal(EvidenceManifestSchema.safeParse(value).success, false);
  const sabotage = manifest();
  sabotage.sabotage.restored.testSha256 = 'b'.repeat(64);
  assert.equal(EvidenceManifestSchema.safeParse(sabotage).success, false);
  const commit = manifest();
  commit.validation.reproduction.commit = base;
  assert.equal(EvidenceManifestSchema.safeParse(commit).success, false);
});
test('success labels cannot conceal failed validation or sabotage', () => {
  const validation = manifest();
  validation.validation.reproduction = run('failed');
  assert.equal(EvidenceManifestSchema.safeParse(validation).success, false);
  const sabotage = manifest();
  sabotage.sabotage.removed = run('passed');
  assert.equal(EvidenceManifestSchema.safeParse(sabotage).success, false);
  const noRegression = manifest();
  noRegression.validation.regressions = [];
  assert.equal(EvidenceManifestSchema.safeParse(noRegression).success, false);
});
test('not-run phases remain explicit and cannot be attestable', () => {
  const value = manifest();
  value.bisect = {
    status: 'not-run',
    reason: 'Fixture example has no executed history.',
  };
  value.fuzz = { status: 'not-run', reason: 'Fixture example only.' };
  assert.equal(EvidenceManifestSchema.safeParse(value).success, true);
  assert.equal(AttestableManifestSchema.safeParse(value).success, false);
});
test('artifact and patch paths reject traversal, secrets and platform escapes', () => {
  assert.equal(SafePathSchema.safeParse('src/fixture.ts').success, true);
  for (const path of [
    '../secret',
    '/absolute',
    'C:/secret',
    'src\\file.ts',
    '.GIT/config',
    '.env',
    '.ENV.local',
    'src/NUL.txt',
    'src/file.',
  ])
    assert.equal(SafePathSchema.safeParse(path).success, false, path);
});
test('event pages reject gaps, duplicates, cursor drift and foreign scans', () => {
  const event = {
    schemaVersion: SCHEMA_VERSION,
    scanId: 'scan_fixture_v1',
    sequence: 1,
    occurredAt: time,
    type: 'phase.changed',
    data: { phase: 'authorization' },
  };
  const page = {
    schemaVersion: SCHEMA_VERSION,
    scanId: 'scan_fixture_v1',
    after: 0,
    items: [event],
    nextAfter: 1,
    terminal: false,
  };
  assert.equal(ScanEventsResponseSchema.safeParse(page).success, true);
  for (const invalid of [
    { ...page, items: [event, event] },
    { ...page, nextAfter: 2 },
    { ...page, items: [{ ...event, sequence: 2 }] },
    { ...page, items: [{ ...event, scanId: 'scan_other' }] },
  ])
    assert.equal(ScanEventsResponseSchema.safeParse(invalid).success, false);
});
test('health and errors do not falsely report unavailable components as ready', () => {
  const health = {
    schemaVersion: SCHEMA_VERSION,
    status: 'degraded',
    components: {
      engine: 'unavailable',
      browser: 'unavailable',
      stellar: 'unavailable',
    },
  };
  assert.equal(HealthResponseSchema.safeParse(health).success, true);
  assert.equal(
    HealthResponseSchema.safeParse({ ...health, status: 'ok' }).success,
    false,
  );
  assert.equal(
    ApiErrorSchema.safeParse({
      schemaVersion: SCHEMA_VERSION,
      requestId: 'fixture-request',
      error: {
        code: 'COMPONENT_UNAVAILABLE',
        message: 'Not implemented',
        retryable: false,
        details: [],
        stack: 'private',
      },
    }).success,
    false,
  );
});
