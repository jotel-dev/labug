import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  BugReportSchema,
  evidenceSigningMessage,
  ProofBundleSchema,
  SCHEMA_VERSION,
} from '@labug/shared/v1';
import { hashManifest, repositoryId } from '@labug/shared/node';
import {
  ArtifactStore,
  DeterministicTestAiProvider,
  DisabledExecutionSandbox,
} from '@labug/core';
import {
  buildApiServer,
  HttpLabugApiClient,
  LabugHttpError,
  LabugSqliteStore,
  loadApiConfig,
  signSessionCookieValue,
} from '../dist/index.js';

function makeScanRequest(overrides = {}) {
  const now = Date.now();
  return {
    schemaVersion: SCHEMA_VERSION,
    targetUrl: 'http://127.0.0.1:3001/',
    repository: {
      url: 'https://example.invalid/labug-demo.git',
      baseCommit: 'a'.repeat(40),
    },
    authorization: {
      confirmed: true,
      actorId: 'member-1',
      grantedAt: new Date(now - 60_000).toISOString(),
      expiresAt: new Date(now + 3_600_000).toISOString(),
      allowedOrigins: ['http://127.0.0.1:3001'],
      localDemoOrigin: 'http://127.0.0.1:3001',
    },
    limits: {
      maxDurationMs: 60_000,
      maxActions: 10,
      maxRetries: 1,
      memoryMiB: 512,
      cpuMillis: 30_000,
      maxFuzzCases: 20,
      maxEvidenceBytes: 1_048_576,
    },
    seed: '0123456789abcdef',
    ...overrides,
  };
}

test('Fastify API enforces auth, idempotency, cursor polling, fix preconditions, proofs, and verification', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'labug-api-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const store = new LabugSqliteStore(':memory:');
  const artifacts = new ArtifactStore(dir);
  const config = loadApiConfig({
    LABUG_ALLOW_LOCAL_DEMO: 'true',
    LABUG_AI_PROVIDER: 'deterministic-test',
    LABUG_CORS_ORIGINS: 'http://127.0.0.1:3000',
    LABUG_API_TOKENS: JSON.stringify({
      'tok-member-1-secret-1234': 'member-1',
      'tok-member-2-secret-5678': 'member-2',
    }),
  });

  const testArtifact = artifacts.writeText(
    'scan_seed/bug_seed/repro.test.mjs',
    "import assert from 'node:assert/strict'; assert.fail('boom');\n",
    'text/x-typescript',
    { redact: false },
  );
  const outArtifact = artifacts.writeText(
    'scan_seed/bug_seed/out.txt',
    'AssertionError: boom',
    'text/plain',
  );
  const diffArtifact = artifacts.writeText(
    'scan_seed/bug_seed/fix.patch',
    '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+b\n',
    'text/x-diff',
  );
  const fuzzArtifact = artifacts.writeText(
    'scan_seed/bug_seed/fuzz.json',
    '{"seed":"0123456789abcdef"}',
    'application/json',
  );

  const baseCommit = 'a'.repeat(40);
  const patchCommit = 'b'.repeat(40);
  const culpritCommit = 'c'.repeat(40);
  const goodCommit = 'd'.repeat(40);

  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPubHex = Buffer.from(
    publicKey.export({ format: 'der', type: 'spki' }).subarray(-32),
  ).toString('hex');
  const agentAccount = 'G' + 'A'.repeat(55);
  const contractId = 'C' + 'B'.repeat(55);
  const txHash = 'f'.repeat(64);
  const repoDigest = repositoryId('https://example.invalid/labug-demo.git');

  let storedProofId = '';

  const app = await buildApiServer({
    config,
    store,
    artifacts,
    ai: new DeterministicTestAiProvider(),
    browser: {
      kind: 'test-double',
      async isAvailable() {
        return true;
      },
      async openSession() {
        throw new Error('unused');
      },
    },
    sandbox: new DisabledExecutionSandbox(),
    explorer: {
      async explore(scanId) {
        const confirmed = BugReportSchema.parse({
          schemaVersion: SCHEMA_VERSION,
          id: `bug_${scanId.slice(5, 25)}`,
          scanId,
          title: 'Confirmed empty submit defect',
          severity: 'high',
          impact: 'Uncaught crash on empty submit',
          discoveredAt: new Date().toISOString(),
          status: 'confirmed',
          reproduction: {
            kind: 'local',
            test: testArtifact,
            steps: ['open /', 'click #submit'],
            screenshot: null,
            baseline: {
              commit: baseCommit,
              testSha256: testArtifact.sha256,
              outcome: 'failed',
              exitCode: 1,
              assertionFailures: 1,
              durationMs: 25,
              output: outArtifact,
            },
          },
        });
        return {
          reports: [confirmed],
          actionCount: 2,
          evidenceNotes: ['Explorer confirmed defect'],
        };
      },
    },
    patchEngine: {
      async repair() {
        await sleep(40);
        return null;
      },
    },
    registryReader: {
      async getRecord(recordId) {
        return {
          recordId,
          agentAccount,
          repoId: repoDigest,
          commit: baseCommit,
          proofHash: storedProofId,
          ledger: 777,
          timestampSeconds: '1764324000',
        };
      },
      async verify(recordId, rId, commit) {
        return (
          recordId === storedProofId &&
          rId === repoDigest &&
          commit === baseCommit
        );
      },
      async agentStats() {
        return '1';
      },
    },
    stellarReady: false,
  });

  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());

  const client1 = new HttpLabugApiClient(address, 'tok-member-1-secret-1234');
  const client2 = new HttpLabugApiClient(address, 'tok-member-2-secret-5678');
  const unauthClient = new HttpLabugApiClient(address, null);

  // Health reports degraded when stellarReady=false
  const health = await client1.health();
  assert.equal(health.status, 'degraded');
  assert.equal(health.components.engine, 'ready');
  assert.equal(health.components.stellar, 'unavailable');

  // Unauthenticated access rejected with 401
  await assert.rejects(
    () => unauthClient.createScan(makeScanRequest(), 'idem-unauth'),
    (err) => err instanceof LabugHttpError && err.statusCode === 401,
  );

  // Idempotent scan creation
  const reqPayload = makeScanRequest();
  const created1 = await client1.createScan(reqPayload, 'idem-scan-1');
  const created2 = await client1.createScan(reqPayload, 'idem-scan-1');
  assert.equal(created1.id, created2.id);

  // Idempotency conflict with different body
  await assert.rejects(
    () =>
      client1.createScan(
        makeScanRequest({ seed: 'fedcba9876543210' }),
        'idem-scan-1',
      ),
    (err) => err instanceof LabugHttpError && err.statusCode === 409,
  );

  // Wait for background scan completion
  let current = created1;
  for (let i = 0; i < 40; i++) {
    current = await client1.getScan(created1.id);
    if (current.status === 'completed' || current.status === 'failed') break;
    await sleep(15);
  }
  assert.equal(current.status, 'completed');
  assert.equal(current.confirmedBugCount, 1);

  // Foreign user cannot access member-1's scan
  await assert.rejects(
    () => client2.getScan(created1.id),
    (err) => err instanceof LabugHttpError && err.statusCode === 404,
  );

  // Cursor polling returns contiguous events and detects out-of-range cursor
  const page1 = await client1.getEvents(created1.id, 0);
  assert.ok(page1.items.length >= 4);
  assert.ok(
    page1.items.some(
      (e) =>
        e.type === 'log' && e.data.message.includes('Timing: exploration='),
    ),
  );
  assert.equal(page1.terminal, true);
  assert.equal(page1.nextAfter, page1.items.at(-1)?.sequence);
  const emptyPage = await client1.getEvents(created1.id, page1.nextAfter);
  assert.equal(emptyPage.items.length, 0);
  assert.equal(emptyPage.nextAfter, page1.nextAfter);
  await assert.rejects(
    () => client1.getEvents(created1.id, page1.nextAfter + 5),
    (err) => err instanceof LabugHttpError && err.statusCode === 409,
  );

  // Bugs list & detail
  const bugList = await client1.getBugs(created1.id);
  assert.equal(bugList.items.length, 1);
  const bug = await client1.getBug(bugList.items[0].id);
  assert.equal(bug.status, 'confirmed');

  // Fix preconditions mismatch -> 409
  await assert.rejects(
    () =>
      client1.fixBug(
        bug.id,
        {
          schemaVersion: SCHEMA_VERSION,
          baseCommit,
          reproductionTestSha256: 'e'.repeat(64),
        },
        'idem-fix-bad',
      ),
    (err) => err instanceof LabugHttpError && err.statusCode === 409,
  );

  // Valid fix queued -> 202, duplicate active fix -> 409
  const fixJob = await client1.fixBug(
    bug.id,
    {
      schemaVersion: SCHEMA_VERSION,
      baseCommit,
      reproductionTestSha256: testArtifact.sha256,
    },
    'idem-fix-1',
  );
  assert.equal(fixJob.status, 'queued');
  await assert.rejects(
    () =>
      client1.fixBug(
        bug.id,
        {
          schemaVersion: SCHEMA_VERSION,
          baseCommit,
          reproductionTestSha256: testArtifact.sha256,
        },
        'idem-fix-2',
      ),
    (err) => err instanceof LabugHttpError && err.statusCode === 409,
  );

  // Save a real proof bundle and verify via GET /api/proofs/:proofId & GET /api/verify/:txHash
  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    kind: 'local',
    scanId: created1.id,
    bugId: bug.id,
    createdAt: new Date().toISOString(),
    repository: reqPayload.repository,
    agent: {
      id: 'labug-engine',
      buildCommit: '0'.repeat(40),
      publicKeyHex: rawPubHex,
    },
    reproduction: bug.reproduction,
    patch: {
      baseCommit,
      patchCommit,
      diff: diffArtifact,
      changedPaths: ['src/a.ts'],
      reproductionTestSha256: testArtifact.sha256,
    },
    validation: {
      status: 'passed',
      reproduction: {
        commit: patchCommit,
        testSha256: testArtifact.sha256,
        outcome: 'passed',
        exitCode: 0,
        assertionFailures: 0,
        durationMs: 12,
        output: outArtifact,
      },
      regressions: [
        {
          commit: patchCommit,
          testSha256: testArtifact.sha256,
          outcome: 'passed',
          exitCode: 0,
          assertionFailures: 0,
          durationMs: 12,
          output: outArtifact,
        },
      ],
    },
    sabotage: {
      status: 'passed',
      removed: bug.reproduction.baseline,
      restored: {
        commit: patchCommit,
        testSha256: testArtifact.sha256,
        outcome: 'passed',
        exitCode: 0,
        assertionFailures: 0,
        durationMs: 12,
        output: outArtifact,
      },
    },
    bisect: {
      status: 'identified',
      goodCommit,
      badCommit: baseCommit,
      culpritCommit,
      reproductionTestSha256: testArtifact.sha256,
    },
    fuzz: {
      status: 'passed',
      seed: reqPayload.seed,
      casesExecuted: 20,
      durationMs: 15,
      output: fuzzArtifact,
      failures: 0,
    },
    stellarTransactions: [
      { kind: 'local', outcome: 'not-submitted', reason: 'Local execution' },
    ],
  };
  storedProofId = hashManifest(manifest);
  const sigHex = cryptoSign(
    null,
    evidenceSigningMessage(storedProofId),
    privateKey,
  ).toString('hex');
  const signature = {
    algorithm: 'ed25519',
    publicKeyHex: rawPubHex,
    signatureHex: sigHex,
    signedHash: storedProofId,
  };
  store.saveProof(
    'member-1',
    ProofBundleSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      manifest,
      signature,
      receipt: {
        schemaVersion: SCHEMA_VERSION,
        kind: 'stellar-testnet',
        manifestKind: 'local',
        proofId: storedProofId,
        recordId: storedProofId,
        transactionHash: txHash,
        contractId,
        networkPassphrase: 'Test SDF Network ; September 2015',
        ledger: 777,
        registeredAt: new Date().toISOString(),
        agentAccount,
        signature,
      },
    }),
  );

  const fetchedProof = await client1.getProof(storedProofId);
  assert.equal(fetchedProof.receipt.proofId, storedProofId);

  const verification = await client1.verifyTransaction(txHash);
  assert.equal(verification.status, 'integrity-verified');
  assert.equal(verification.correctness, 'not-established');
});

test('Fastify API supports credentialed F4-A CORS, tilde idempotency keys, and HMAC session cookies', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'labug-api-cors-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const secret = 'session-secret-at-least-16-chars';
  const app = await buildApiServer({
    config: loadApiConfig({
      LABUG_ALLOW_LOCAL_DEMO: 'true',
      AI_PROVIDER: 'deterministic-test',
      LABUG_CORS_ORIGINS: 'http://127.0.0.1:3000',
      LABUG_SESSION_SECRET: secret,
    }),
    store: new LabugSqliteStore(':memory:'),
    artifacts: new ArtifactStore(dir),
    ai: new DeterministicTestAiProvider(),
    browser: {
      kind: 'test-double',
      async isAvailable() {
        return true;
      },
      async openSession() {
        throw new Error('unused');
      },
    },
    sandbox: new DisabledExecutionSandbox(),
    explorer: {
      async explore() {
        return { reports: [], actionCount: 0, evidenceNotes: [] };
      },
    },
  });

  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());

  const allowedCors = await globalThis.fetch(`${address}/api/health`, {
    headers: { Origin: 'http://127.0.0.1:3000' },
  });
  assert.equal(
    allowedCors.headers.get('access-control-allow-origin'),
    'http://127.0.0.1:3000',
  );
  assert.equal(
    allowedCors.headers.get('access-control-allow-credentials'),
    'true',
  );

  const cookieValue = signSessionCookieValue('member-1', secret);
  const res = await globalThis.fetch(`${address}/api/scans`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'f4a~scan~key-1',
      Cookie: `labug_session=${cookieValue}`,
      Origin: 'http://127.0.0.1:3000',
    },
    body: JSON.stringify(makeScanRequest()),
  });
  assert.equal(res.status, 202);
  const job = await res.json();
  assert.ok(job.id.startsWith('scan_'));
});
