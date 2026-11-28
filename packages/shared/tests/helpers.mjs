import { SCHEMA_VERSION } from '../dist/index.js';

// Synthetic schema-test values only. These are not executed test runs or chain observations.
export const time = '2026-11-28T00:00:00.000Z';
export const base = '1'.repeat(40);
export const patched = '2'.repeat(40);
export const digest = 'a'.repeat(64);
export const artifact = {
  path: 'fixtures/reproduction.test.ts',
  sha256: digest,
  bytes: 1,
  mediaType: 'text/x-typescript',
};
export function run(outcome, commit = base) {
  return {
    commit,
    testSha256: digest,
    outcome,
    exitCode: outcome === 'passed' ? 0 : 1,
    assertionFailures: outcome === 'failed' ? 1 : 0,
    durationMs: 1,
    output: {
      ...artifact,
      path: 'fixtures/SIMULATED-output.txt',
      mediaType: 'text/plain',
    },
  };
}
export function manifest() {
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'simulated',
    scanId: 'scan_fixture_v1',
    bugId: 'bug_fixture_v1',
    createdAt: time,
    repository: {
      url: 'https://example.invalid/labug-fixture.git',
      baseCommit: base,
    },
    agent: { id: 'fixture-agent', buildCommit: base, publicKeyHex: null },
    reproduction: {
      kind: 'simulated',
      test: { ...artifact },
      steps: ['Exercise a synthetic fixture control.'],
      screenshot: null,
      baseline: run('failed'),
    },
    patch: {
      baseCommit: base,
      patchCommit: patched,
      diff: {
        ...artifact,
        path: 'fixtures/SIMULATED.patch',
        mediaType: 'text/x-diff',
      },
      changedPaths: ['src/fixture.ts'],
      reproductionTestSha256: digest,
    },
    validation: {
      status: 'passed',
      reproduction: run('passed', patched),
      regressions: [run('passed', patched)],
    },
    sabotage: {
      status: 'passed',
      removed: run('failed'),
      restored: run('passed', patched),
    },
    bisect: {
      status: 'identified',
      goodCommit: '3'.repeat(40),
      badCommit: base,
      culpritCommit: base,
      reproductionTestSha256: digest,
    },
    fuzz: {
      status: 'passed',
      seed: '0000000000000001',
      casesExecuted: 1,
      failures: 0,
      durationMs: 1,
      output: {
        ...artifact,
        path: 'fixtures/SIMULATED-fuzz.json',
        mediaType: 'application/json',
      },
    },
    stellarTransactions: [
      {
        kind: 'simulated',
        label: 'fixture',
        requestId: 'fixture-request',
        outcome: 'simulated-failure',
        message: 'Synthetic schema example; no network activity.',
      },
    ],
  };
}
export function request() {
  return {
    schemaVersion: SCHEMA_VERSION,
    targetUrl: 'http://127.0.0.1:3001/',
    repository: {
      url: 'https://example.invalid/labug-fixture.git',
      baseCommit: base,
    },
    authorization: {
      confirmed: true,
      actorId: 'fixture-owner',
      grantedAt: time,
      expiresAt: '2026-11-28T01:00:00.000Z',
      allowedOrigins: ['http://127.0.0.1:3001'],
      localDemoOrigin: 'http://127.0.0.1:3001',
    },
    limits: {
      maxDurationMs: 30_000,
      maxActions: 20,
      maxRetries: 1,
      memoryMiB: 256,
      cpuMillis: 30_000,
      maxFuzzCases: 10,
      maxEvidenceBytes: 1_048_576,
    },
    seed: '0000000000000001',
  };
}
