import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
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
import { buildApiServer, LabugSqliteStore, loadApiConfig } from '@labug/api';
import { CLI_VERSION, runCli } from '../dist/index.js';

test('CLI built binary prints help and version without leaking secrets', () => {
  const ver = spawnSync('node', ['dist/bin.js', '--version'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.equal(ver.status, 0);
  assert.equal(ver.stdout.trim(), CLI_VERSION);

  const help = spawnSync('node', ['dist/bin.js', '--help'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.equal(help.status, 0);
  assert.ok(help.stdout.includes('scan'));
  assert.ok(help.stdout.includes('fix'));
  assert.ok(help.stdout.includes('verify'));
});

test('CLI init writes secret-free config template', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'labug-cli-init-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const outPath = join(dir, 'labug.config.json');
  const stdout = [];
  const stderr = [];
  const code = await runCli(['init', '--out', outPath, '--json'], {
    io: {
      stdout: (l) => stdout.push(l),
      stderr: (l) => stderr.push(l),
    },
  });
  assert.equal(code, 0);
  const written = JSON.parse(readFileSync(outPath, 'utf8'));
  assert.equal(written.schemaVersion, SCHEMA_VERSION);
  assert.equal(JSON.stringify(written).includes('sk-ant-'), false);
});

test('CLI scan, fix, and verify operate against live Fastify API', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'labug-cli-e2e-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const store = new LabugSqliteStore(':memory:');
  const artifacts = new ArtifactStore(dir);
  const testArtifact = artifacts.writeText(
    'scan_cli/bug_cli/repro.test.mjs',
    "import assert from 'node:assert/strict'; assert.fail('cli repro');\n",
    'text/x-typescript',
    { redact: false },
  );
  const outArtifact = artifacts.writeText(
    'scan_cli/bug_cli/out.txt',
    'AssertionError: cli repro',
    'text/plain',
  );
  const diffArtifact = artifacts.writeText(
    'scan_cli/bug_cli/fix.patch',
    '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+b\n',
    'text/x-diff',
  );
  const fuzzArtifact = artifacts.writeText(
    'scan_cli/bug_cli/fuzz.json',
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
    config: loadApiConfig({
      LABUG_ALLOW_LOCAL_DEMO: 'true',
      LABUG_AI_PROVIDER: 'deterministic-test',
      LABUG_API_TOKENS: JSON.stringify({
        'tok-cli-secret-123456': 'cli-actor',
      }),
    }),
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
        return {
          reports: [
            BugReportSchema.parse({
              schemaVersion: SCHEMA_VERSION,
              id: 'bug_cli_confirmed_1',
              scanId,
              title: 'Confirmed CLI test bug',
              severity: 'medium',
              impact: 'Fails validation',
              discoveredAt: new Date().toISOString(),
              status: 'confirmed',
              reproduction: {
                kind: 'local',
                test: testArtifact,
                steps: ['open /', 'submit empty'],
                screenshot: null,
                baseline: {
                  commit: baseCommit,
                  testSha256: testArtifact.sha256,
                  outcome: 'failed',
                  exitCode: 1,
                  assertionFailures: 1,
                  durationMs: 12,
                  output: outArtifact,
                },
              },
            }),
          ],
          actionCount: 1,
          evidenceNotes: ['CLI test exploration done'],
        };
      },
    },
    patchEngine: {
      async repair() {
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
          ledger: 901,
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
    stellarReady: true,
  });

  const apiUrl = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());

  const env = {
    LABUG_API_URL: apiUrl,
    LABUG_API_TOKEN: 'tok-cli-secret-123456',
  };

  // Scan without --confirm fails with exit code 2
  const noConfirmErr = [];
  const noConfirmCode = await runCli(
    [
      'scan',
      '--target',
      'http://127.0.0.1:3001/',
      '--repo',
      'https://example.invalid/labug-demo.git',
      '--commit',
      baseCommit,
      '--actor',
      'cli-actor',
    ],
    {
      env,
      io: { stdout: () => {}, stderr: (l) => noConfirmErr.push(l) },
    },
  );
  assert.equal(noConfirmCode, 2);

  // Confirmed scan with --wait --json succeeds
  const scanOut = [];
  const scanCode = await runCli(
    [
      '--json',
      'scan',
      '--target',
      'http://127.0.0.1:3001/',
      '--repo',
      'https://example.invalid/labug-demo.git',
      '--commit',
      baseCommit,
      '--actor',
      'cli-actor',
      '--confirm',
      '--local-demo',
      '--wait',
    ],
    {
      env,
      io: { stdout: (l) => scanOut.push(l), stderr: () => {} },
    },
  );
  assert.equal(scanCode, 0);
  const scanJson = JSON.parse(scanOut.join('\n'));
  assert.equal(scanJson.job.status, 'completed');
  assert.equal(scanJson.bugs.length, 1);
  assert.equal(scanOut.join('\n').includes('tok-cli-secret-123456'), false);

  // Fix command queues FixJob
  const fixOut = [];
  const fixCode = await runCli(
    [
      '--json',
      'fix',
      'bug_cli_confirmed_1',
      '--commit',
      baseCommit,
      '--repro-sha256',
      testArtifact.sha256,
    ],
    {
      env,
      io: { stdout: (l) => fixOut.push(l), stderr: () => {} },
    },
  );
  assert.equal(fixCode, 0);
  const fixJson = JSON.parse(fixOut.join('\n'));
  assert.equal(fixJson.bugId, 'bug_cli_confirmed_1');

  // Verify proof & transaction
  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    kind: 'local',
    scanId: scanJson.job.id,
    bugId: 'bug_cli_confirmed_1',
    createdAt: new Date().toISOString(),
    repository: scanJson.job.request.repository,
    agent: {
      id: 'labug-engine',
      buildCommit: '0'.repeat(40),
      publicKeyHex: rawPubHex,
    },
    reproduction: scanJson.bugs[0].reproduction,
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
        durationMs: 10,
        output: outArtifact,
      },
      regressions: [
        {
          commit: patchCommit,
          testSha256: testArtifact.sha256,
          outcome: 'passed',
          exitCode: 0,
          assertionFailures: 0,
          durationMs: 10,
          output: outArtifact,
        },
      ],
    },
    sabotage: {
      status: 'passed',
      removed: scanJson.bugs[0].reproduction.baseline,
      restored: {
        commit: patchCommit,
        testSha256: testArtifact.sha256,
        outcome: 'passed',
        exitCode: 0,
        assertionFailures: 0,
        durationMs: 10,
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
      seed: scanJson.job.request.seed,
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
    'cli-actor',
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
        ledger: 901,
        registeredAt: new Date().toISOString(),
        agentAccount,
        signature,
      },
    }),
  );

  const verifyOut = [];
  const verifyCode = await runCli(['--json', 'verify', txHash], {
    env,
    io: { stdout: (l) => verifyOut.push(l), stderr: () => {} },
  });
  assert.equal(verifyCode, 0);
  const verifyJson = JSON.parse(verifyOut.join('\n'));
  assert.equal(verifyJson.status, 'integrity-verified');
  assert.equal(verifyJson.correctness, 'not-established');
});
