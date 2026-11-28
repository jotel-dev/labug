import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  AttestableManifestSchema,
  BugReportSchema,
  evidenceSigningMessage,
  ProofBundleSchema,
  SCHEMA_VERSION,
} from '@labug/shared/v1';
import { hashManifest, repositoryId } from '@labug/shared/node';
import {
  ArtifactStore,
  AutonomousBugExplorer,
  BoundedGitBisector,
  CanonicalEvidenceBuilder,
  DeterministicTestAiProvider,
  DisabledExecutionSandbox,
  FourStageSabotageValidator,
  ImmutableReproducer,
  IsolatedRepairEngine,
  loadEngineConfig,
  PlaywrightBrowserRunner,
  SeededFuzzRunner,
  verifyProofBundle,
} from '@labug/core';
import {
  buildApiServer,
  HttpLabugApiClient,
  LabugSqliteStore,
  loadApiConfig,
} from '@labug/api';
import { runCli } from '@labug/cli';

test('E7 end-to-end: authorized scan -> browser discovery -> reproduction -> repair -> sabotage -> bisect -> fuzz -> canonical proof -> API & CLI verification', async (t) => {
  const artifactDir = mkdtempSync(join(tmpdir(), 'labug-e2e-artifacts-'));
  const workspaceDir = mkdtempSync(join(tmpdir(), 'labug-e2e-ws-'));
  t.after(() => {
    rmSync(artifactDir, { recursive: true, force: true });
    rmSync(workspaceDir, { recursive: true, force: true });
  });

  const store = new LabugSqliteStore(':memory:');
  const artifacts = new ArtifactStore(artifactDir);
  const engineConfig = loadEngineConfig({
    LABUG_ALLOW_LOCAL_DEMO: 'true',
    LABUG_AI_PROVIDER: 'deterministic-test',
    LABUG_AGENT_ID: 'labug-e2e-agent',
    LABUG_BUILD_COMMIT: 'c'.repeat(40),
  });

  const baseCommit = 'a'.repeat(40);
  const goodCommit = '1'.repeat(40);
  const okMidCommit = '2'.repeat(40);
  const culpritCommit = '3'.repeat(40);
  const patchCommit = 'b'.repeat(40);

  let activeCommit = baseCommit;
  const controlledSandbox = {
    kind: 'docker',
    async isAvailable() {
      return true;
    },
    async run(options) {
      if (options.args[0]?.includes('regression')) {
        return {
          exitCode: 0,
          timedOut: false,
          durationMs: 12,
          stdout: 'ok 1 - regression passes\n# pass 1\n# fail 0',
          stderr: '',
        };
      }
      if (
        activeCommit === goodCommit ||
        activeCommit === okMidCommit ||
        activeCommit === patchCommit
      ) {
        return {
          exitCode: 0,
          timedOut: false,
          durationMs: 12,
          stdout: 'ok 1 - passes\n# pass 1\n# fail 0',
          stderr: '',
        };
      }
      return {
        exitCode: 1,
        timedOut: false,
        durationMs: 15,
        stdout:
          'not ok 1 - fails\nAssertionError: validation missing\n# fail 1',
        stderr: '',
      };
    },
  };

  const ai = new DeterministicTestAiProvider({
    actions: [
      {
        kind: 'click',
        selector: '#submit-btn',
        rationale: 'Submit empty form',
      },
      {
        kind: 'finish',
        summary: 'Exploration finished',
        suspectedIssue: null,
      },
    ],
    reproduction: {
      testFilePath: 'tests/repro.test.mjs',
      expectedBehavior: 'Empty input must be rejected',
      testSource:
        "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\ntest('e2e repro', () => assert.ok(true));\n",
    },
    patch: {
      summary: 'Reject empty input before submit',
      targetFiles: ['src/form.ts'],
      unifiedDiff:
        '--- a/src/form.ts\n+++ b/src/form.ts\n@@ -1 +1 @@\n-send();\n+if (valid) send();\n',
    },
  });

  // Use real Playwright Chromium if installed & port 3001 is free; otherwise explicit browser double.
  const realRunner = new PlaywrightBrowserRunner();
  let browserRunner = realRunner;
  let server = null;
  const canLaunchBrowser = await realRunner.isAvailable();
  if (canLaunchBrowser) {
    const httpServer = createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        `<!doctype html><html><head><title>E2E Target</title></head><body><button id="submit-btn">Pay</button><script>document.getElementById('submit-btn').addEventListener('click',()=>{throw new Error('E2E unhandled defect');});</script></body></html>`,
      );
    });
    const listening = await new Promise((resolve) => {
      httpServer.once('error', () => resolve(false));
      httpServer.listen(3001, '127.0.0.1', () => resolve(true));
    });
    if (listening) {
      server = httpServer;
      t.after(
        () => new Promise((resolve) => httpServer.close(() => resolve())),
      );
    }
  }

  if (!server) {
    browserRunner = {
      kind: 'test-double',
      async isAvailable() {
        return true;
      },
      async openSession() {
        let clicked = false;
        return {
          async observe() {
            return {
              url: 'http://127.0.0.1:3001/',
              title: 'E2E Target',
              interactiveElements: [],
              visibleTextExcerpt: 'Pay',
              consoleErrors: [],
              pageErrors: clicked ? ['E2E unhandled defect'] : [],
              failedResponses: [],
              screenshotPng: Uint8Array.from([
                0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
              ]),
            };
          },
          async execute(action) {
            if (action.kind === 'click') clicked = true;
            return {
              ok: true,
              action,
              observation: await this.observe(),
              errorMessage: null,
            };
          },
          async close() {},
        };
      },
    };
  }

  const explorer = new AutonomousBugExplorer(ai, browserRunner, 5);
  const reproducer = new ImmutableReproducer(ai, controlledSandbox, artifacts);
  const regSource = artifacts.writeText(
    'shared/regression.test.mjs',
    "import { test } from 'node:test'; test('reg', () => {});\n",
    'text/x-typescript',
    { redact: false },
  );

  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPubHex = Buffer.from(
    publicKey.export({ format: 'der', type: 'spki' }).subarray(-32),
  ).toString('hex');
  const agentAccount = 'G' + 'A'.repeat(55);
  const contractId = 'C' + 'B'.repeat(55);
  const txHash = 'e'.repeat(64);
  const repoUrl = 'https://example.invalid/labug-demo.git';
  const repoDigest = repositoryId(repoUrl);
  let storedProofId = '';

  const apiApp = await buildApiServer({
    config: loadApiConfig({
      LABUG_ALLOW_LOCAL_DEMO: 'true',
      LABUG_AI_PROVIDER: 'deterministic-test',
      LABUG_API_TOKENS: JSON.stringify({
        'tok-e2e-integration-123': 'e2e-actor',
      }),
    }),
    store,
    artifacts,
    ai,
    browser: browserRunner,
    sandbox: new DisabledExecutionSandbox(),
    explorer: {
      async explore(scanId, request, signal) {
        const res = await explorer.explore(scanId, request, signal);
        const confirmedReports = [];
        for (const bug of res.reports) {
          const finding = res.findings.find((f) => f.bugId === bug.id);
          const confirmed = await reproducer.reproduceAndConfirm({
            scanId,
            bug,
            request,
            workspaceDir,
            steps: finding?.steps ?? ['click #submit-btn'],
            observedError: finding?.observedError ?? bug.impact,
            screenshotPng: finding?.screenshotPng ?? null,
          });
          confirmedReports.push(confirmed ? confirmed.bug : bug);
        }
        return { ...res, reports: confirmedReports };
      },
    },
    patchEngine: {
      async repair(scanId, bug, request) {
        if (bug.status !== 'confirmed') return null;
        const repair = await new IsolatedRepairEngine(
          ai,
          controlledSandbox,
          artifacts,
        ).repairAndValidate({
          scanId,
          bugId: bug.id,
          bugTitle: bug.title,
          request,
          workspaceDir,
          reproduction: bug.reproduction,
          relevantFiles: { 'src/form.ts': 'send();\n' },
          regressionTestContainerPaths: ['tests/regression.test.mjs'],
          regressionSources: { 'tests/regression.test.mjs': regSource },
          applyAdapter: {
            async applyPatchInWorkspace() {
              activeCommit = patchCommit;
              return { patchCommit };
            },
          },
        });
        const switcher = {
          async checkoutRevision(_ws, commit) {
            activeCommit = commit;
          },
        };
        const sabotage = await new FourStageSabotageValidator(
          controlledSandbox,
          artifacts,
        ).validate({
          scanId,
          bugId: bug.id,
          request,
          workspaceDir,
          reproduction: bug.reproduction,
          patch: repair.patch,
          switcher,
        });
        const bisect = await new BoundedGitBisector(
          controlledSandbox,
          artifacts,
        ).bisect({
          scanId,
          bugId: bug.id,
          request,
          workspaceDir,
          reproduction: bug.reproduction,
          goodCommit,
          badCommit: baseCommit,
          historyProvider: {
            async listLinearCommits() {
              return [goodCommit, okMidCommit, culpritCommit, baseCommit];
            },
          },
          switcher,
        });
        const fuzz = await new SeededFuzzRunner(artifacts).run({
          scanId,
          bugId: bug.id,
          request,
          evaluator: {
            async evaluate() {
              return { passed: true };
            },
          },
        });
        const built = new CanonicalEvidenceBuilder(
          engineConfig,
          artifacts,
        ).build({
          scanId,
          request,
          bug,
          patch: repair.patch,
          validation: repair.validation,
          sabotage: sabotage.result,
          bisect,
          fuzz,
          stellarTransactions: [
            { kind: 'local', outcome: 'not-submitted', reason: 'Local E2E' },
          ],
          agentPublicKeyHex: rawPubHex,
        });
        assert.equal(
          AttestableManifestSchema.safeParse(built.manifest).success,
          true,
        );
        storedProofId = built.manifestSha256;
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
          'e2e-actor',
          ProofBundleSchema.parse({
            schemaVersion: SCHEMA_VERSION,
            manifest: built.manifest,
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
              ledger: 1200,
              registeredAt: new Date().toISOString(),
              agentAccount,
              signature,
            },
          }),
        );
        return { patch: repair.patch, validation: repair.validation };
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
          ledger: 1200,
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

  const apiUrl = await apiApp.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => apiApp.close());

  const client = new HttpLabugApiClient(apiUrl, 'tok-e2e-integration-123');
  const cliEnv = {
    LABUG_API_URL: apiUrl,
    LABUG_API_TOKEN: 'tok-e2e-integration-123',
  };

  // 1. CLI scan + wait
  const scanOut = [];
  const scanCode = await runCli(
    [
      '--json',
      'scan',
      '--target',
      'http://127.0.0.1:3001/',
      '--repo',
      repoUrl,
      '--commit',
      baseCommit,
      '--actor',
      'e2e-actor',
      '--confirm',
      '--local-demo',
      '--seed',
      '0123456789abcdef',
      '--wait',
    ],
    {
      env: cliEnv,
      io: { stdout: (l) => scanOut.push(l), stderr: () => {} },
    },
  );
  assert.equal(scanCode, 0);
  const scanResult = JSON.parse(scanOut.join('\n'));
  assert.equal(scanResult.job.status, 'completed');
  assert.equal(scanResult.bugs.length, 1);
  const confirmedBug = BugReportSchema.parse(scanResult.bugs[0]);
  assert.equal(confirmedBug.status, 'confirmed');

  // 2. CLI fix -> triggers reproduction validation, sabotage, bisect, fuzz, and proof creation
  const fixOut = [];
  const fixCode = await runCli(
    [
      '--json',
      'fix',
      confirmedBug.id,
      '--commit',
      baseCommit,
      '--repro-sha256',
      confirmedBug.reproduction.test.sha256,
    ],
    {
      env: cliEnv,
      io: { stdout: (l) => fixOut.push(l), stderr: () => {} },
    },
  );
  assert.equal(fixCode, 0);

  // Poll until proof.ready event is emitted
  let after = 0;
  let proofReady = false;
  for (let i = 0; i < 40 && !proofReady; i++) {
    const page = await client.getEvents(scanResult.job.id, after);
    after = page.nextAfter;
    proofReady = page.items.some((e) => e.type === 'proof.ready');
    if (!proofReady) {
      await sleep(25);
    }
  }
  assert.equal(proofReady, true);
  assert.ok(storedProofId.length === 64);

  // 3. CLI verify -> integrity-verified
  const verifyOut = [];
  const verifyCode = await runCli(['--json', 'verify', txHash], {
    env: cliEnv,
    io: { stdout: (l) => verifyOut.push(l), stderr: () => {} },
  });
  assert.equal(verifyCode, 0);
  const verifyResult = JSON.parse(verifyOut.join('\n'));
  assert.equal(verifyResult.status, 'integrity-verified');
  assert.equal(verifyResult.correctness, 'not-established');

  // 4. Artifact tamper detection -> unverified
  const reproPath = artifacts.resolvePath(confirmedBug.reproduction.test.path);
  writeFileSync(reproPath, '// tampered artifact\n');
  const bundle = await client.getProof(storedProofId);
  const tamperedVerify = await verifyProofBundle({ bundle, artifacts });
  assert.equal(tamperedVerify.status, 'unverified');
});
