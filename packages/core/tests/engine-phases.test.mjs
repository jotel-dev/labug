import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  AttestableManifestSchema,
  BisectResultSchema,
  BugReportSchema,
  EvidenceManifestSchema,
  evidenceSigningMessage,
  FuzzResultSchema,
  ProofBundleSchema,
  SabotageResultSchema,
  SCHEMA_VERSION,
  VerificationResultSchema,
} from '@labug/shared/v1';
import { repositoryId, sha256Hex } from '@labug/shared/node';
import {
  ArtifactStore,
  AutonomousBugExplorer,
  BoundedGitBisector,
  CanonicalEvidenceBuilder,
  classifyTestExecution,
  DeterministicTestAiProvider,
  EngineError,
  FourStageSabotageValidator,
  generateFuzzCases,
  ImmutableReproducer,
  IsolatedRepairEngine,
  loadEngineConfig,
  PlaywrightBrowserRunner,
  SeededFuzzRunner,
  validatePatchScope,
  verifyProofBundle,
} from '../dist/index.js';

function makeRequest(overrides = {}) {
  const now = Date.now();
  return {
    schemaVersion: SCHEMA_VERSION,
    targetUrl: 'http://127.0.0.1:3001/',
    repository: {
      url: 'https://example.invalid/labug-demo.git',
      baseCommit: 'd'.repeat(40),
    },
    authorization: {
      confirmed: true,
      actorId: 'member-3',
      grantedAt: new Date(now - 60_000).toISOString(),
      expiresAt: new Date(now + 3_600_000).toISOString(),
      allowedOrigins: ['http://127.0.0.1:3001'],
      localDemoOrigin: 'http://127.0.0.1:3001',
    },
    limits: {
      maxDurationMs: 60_000,
      maxActions: 15,
      maxRetries: 1,
      memoryMiB: 512,
      cpuMillis: 30_000,
      maxFuzzCases: 20,
      maxEvidenceBytes: 2_097_152,
    },
    seed: '1234567890abcdef',
    ...overrides,
  };
}

test('E1: real Playwright Chromium explores local demo target, captures PNG, and detects runtime error', async (t) => {
  const runner = new PlaywrightBrowserRunner();
  if (!(await runner.isAvailable())) {
    t.skip(
      'Playwright Chromium executable is not installed in this environment',
    );
    return;
  }

  const html = `<!doctype html>
  <html>
    <head><title>Labug Demo Probe</title></head>
    <body>
      <h1>Payment Form</h1>
      <form id="pay-form">
        <input id="amount" name="amount" type="text" />
        <button id="submit-btn" type="submit">Pay</button>
      </form>
      <script>
        document.getElementById('pay-form').addEventListener('submit', function (e) {
          e.preventDefault();
          const val = document.getElementById('amount').value;
          if (!val) {
            throw new Error('Unhandled empty amount crash');
          }
        });
      </script>
    </body>
  </html>`;

  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  const started = await new Promise((resolve) => {
    server.once('error', () => resolve(false));
    server.listen(3001, '127.0.0.1', () => resolve(true));
  });
  if (!started) {
    t.skip('Port 127.0.0.1:3001 is already in use');
    return;
  }
  t.after(() => new Promise((resolve) => server.close(() => resolve())));

  const ai = new DeterministicTestAiProvider({
    actions: [
      {
        kind: 'set-viewport',
        width: 375,
        height: 812,
        rationale: 'Verify mobile viewport rendering',
      },
      {
        kind: 'navigate',
        url: 'https://unauthorized.example.invalid/',
        rationale: 'Policy test: should be blocked before navigation',
      },
      {
        kind: 'click',
        selector: '#submit-btn',
        rationale: 'Probe empty form submission',
      },
      {
        kind: 'finish',
        summary: 'Completed bounded browser exploration',
        suspectedIssue: null,
      },
    ],
  });

  const explorer = new AutonomousBugExplorer(ai, runner, 10);
  const result = await explorer.explore('scan_e1_real', makeRequest());

  assert.equal(result.plannerKind, 'deterministic-test');
  assert.ok(result.actionTrace.length >= 2);
  assert.ok(
    result.evidenceNotes.some((n) => n.includes('Blocked unauthorized')),
  );
  assert.equal(result.reports.length, 1);
  assert.equal(result.reports[0]?.status, 'suspected');
  assert.ok(result.reports[0]?.impact.includes('Unhandled empty amount crash'));

  const png = result.findings[0]?.screenshotPng;
  assert.ok(png && png.byteLength > 100);
  assert.deepEqual(Array.from(png.subarray(0, 4)), [0x89, 0x50, 0x4e, 0x47]);
});

test('E2: classifyTestExecution separates assertion failure from runner error', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'labug-e2-cls-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = new ArtifactStore(dir);
  const out = store.writeText('scan_1/bug_1/out.txt', 'ok', 'text/plain');
  const hash = 'a'.repeat(64);
  const commit = 'b'.repeat(40);

  const errOutcome = classifyTestExecution({
    commit,
    testSha256: hash,
    run: {
      exitCode: 1,
      timedOut: false,
      durationMs: 12,
      stdout: '',
      stderr: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find module',
    },
    outputArtifact: out,
  });
  assert.equal(errOutcome.outcome, 'error');
  assert.equal(errOutcome.assertionFailures, 0);

  const failOutcome = classifyTestExecution({
    commit,
    testSha256: hash,
    run: {
      exitCode: 1,
      timedOut: false,
      durationMs: 15,
      stdout:
        'not ok 1 - expected validation error\nAssertionError [ERR_ASSERTION]: fail\n# fail 1',
      stderr: '',
    },
    outputArtifact: out,
  });
  assert.equal(failOutcome.outcome, 'failed');
  assert.equal(failOutcome.assertionFailures, 1);
});

test('E2: validatePatchScope blocks immutable reproduction edits, manifests, and secrets', () => {
  assert.throws(
    () =>
      validatePatchScope(
        {
          summary: 'Cheat by editing repro',
          targetFiles: ['tests/repro.test.mjs'],
          unifiedDiff:
            '--- a/tests/repro.test.mjs\n+++ b/tests/repro.test.mjs\n@@ -1 +1 @@\n-fail()\n+pass()\n',
        },
        ['tests/repro.test.mjs'],
      ),
    (err) => err instanceof EngineError && err.code === 'INVALID_REQUEST',
  );

  assert.throws(
    () =>
      validatePatchScope(
        {
          summary: 'Alter dependencies',
          targetFiles: ['package.json'],
          unifiedDiff:
            '--- a/package.json\n+++ b/package.json\n@@ -1 +1 @@\n-{}\n+{}\n',
        },
        ['tests/repro.test.mjs'],
      ),
    (err) => err instanceof EngineError && err.code === 'UNAUTHORIZED_TARGET',
  );
});

test('E2+E3+E5: full local pipeline (reproduction -> patch -> sabotage -> bisect -> fuzz -> canonical manifest -> verify)', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'labug-pipeline-'));
  const workspaceDir = mkdtempSync(join(tmpdir(), 'labug-ws-'));
  t.after(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(workspaceDir, { recursive: true, force: true });
  });

  const store = new ArtifactStore(dir);
  const config = loadEngineConfig({
    LABUG_ALLOW_LOCAL_DEMO: 'true',
    LABUG_AI_PROVIDER: 'deterministic-test',
    LABUG_AGENT_ID: 'labug-e3-test',
    LABUG_BUILD_COMMIT: 'c'.repeat(40),
  });
  const request = makeRequest();
  const baseCommit = request.repository.baseCommit;
  const goodCommit = '1'.repeat(40);
  const okMidCommit = '4'.repeat(40);
  const midErrorCommit = '2'.repeat(40);
  const culpritCommit = '3'.repeat(40);
  const patchCommit = 'e'.repeat(40);

  let activeCommit = baseCommit;
  const fakeSandbox = {
    kind: 'docker',
    async isAvailable() {
      return true;
    },
    async run(options) {
      if (options.args[0]?.includes('regression')) {
        return {
          exitCode: 0,
          timedOut: false,
          durationMs: 10,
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
          durationMs: 11,
          stdout: 'ok 1 - reproduction passes\n# pass 1\n# fail 0',
          stderr: '',
        };
      }
      if (activeCommit === midErrorCommit) {
        return {
          exitCode: 1,
          timedOut: false,
          durationMs: 9,
          stdout: '',
          stderr: 'SyntaxError: Unexpected token in historical commit',
        };
      }
      return {
        exitCode: 1,
        timedOut: false,
        durationMs: 12,
        stdout:
          'not ok 1 - defect reproduced\nAssertionError: expected validation\n# fail 1',
        stderr: '',
      };
    },
  };

  const ai = new DeterministicTestAiProvider({
    reproduction: {
      testFilePath: 'tests/repro.test.mjs',
      expectedBehavior: 'Empty submission must display validation error',
      testSource:
        "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\ntest('empty submit', () => assert.ok(true));\n",
    },
    patch: {
      summary: 'Guard empty amount before submit',
      targetFiles: ['apps/demo/src/form.ts'],
      unifiedDiff:
        '--- a/apps/demo/src/form.ts\n+++ b/apps/demo/src/form.ts\n@@ -1 +1 @@\n-submit();\n+if (amount) submit();\n',
    },
  });

  const suspectedBug = BugReportSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    id: 'bug_e2_1',
    scanId: 'scan_e2_1',
    title: 'Empty amount submit crashes handler',
    severity: 'high',
    impact: 'Form throws uncaught error on empty submit',
    discoveredAt: new Date().toISOString(),
    status: 'suspected',
    reproduction: null,
  });

  // E2: Reproduce & confirm
  const reproducer = new ImmutableReproducer(ai, fakeSandbox, store);
  const confirmed = await reproducer.reproduceAndConfirm({
    scanId: 'scan_e2_1',
    bug: suspectedBug,
    request,
    workspaceDir,
    steps: ['open /', 'click #submit-btn'],
    observedError: 'Unhandled empty amount crash',
    screenshotPng: Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]),
  });
  assert.ok(confirmed);
  assert.equal(confirmed.bug.status, 'confirmed');

  // E2: Repair & regression validation
  const regSource = store.writeText(
    'scan_e2_1/bug_e2_1/regression.test.mjs',
    "import { test } from 'node:test'; test('reg', () => {});\n",
    'text/x-typescript',
    { redact: false },
  );
  const repairEngine = new IsolatedRepairEngine(ai, fakeSandbox, store);
  const repair = await repairEngine.repairAndValidate({
    scanId: 'scan_e2_1',
    bugId: confirmed.bug.id,
    bugTitle: confirmed.bug.title,
    request,
    workspaceDir,
    reproduction: confirmed.reproduction,
    relevantFiles: { 'apps/demo/src/form.ts': 'submit();\n' },
    regressionTestContainerPaths: ['tests/regression.test.mjs'],
    regressionSources: { 'tests/regression.test.mjs': regSource },
    applyAdapter: {
      async applyPatchInWorkspace() {
        activeCommit = patchCommit;
        return { patchCommit };
      },
    },
  });
  assert.equal(repair.validation.status, 'passed');
  assert.equal(
    repair.patch.reproductionTestSha256,
    confirmed.reproduction.test.sha256,
  );

  // E3: Four-stage sabotage validation (fail -> pass -> fail -> pass)
  const switcher = {
    async checkoutRevision(_ws, commit) {
      activeCommit = commit;
    },
  };
  const sabotage = await new FourStageSabotageValidator(
    fakeSandbox,
    store,
  ).validate({
    scanId: 'scan_e2_1',
    bugId: confirmed.bug.id,
    request,
    workspaceDir,
    reproduction: confirmed.reproduction,
    patch: repair.patch,
    switcher,
  });
  assert.equal(sabotage.stage1Original.outcome, 'failed');
  assert.equal(sabotage.stage2Patched.outcome, 'passed');
  assert.equal(sabotage.stage3Removed.outcome, 'failed');
  assert.equal(sabotage.stage4Restored.outcome, 'passed');
  assert.equal(SabotageResultSchema.safeParse(sabotage.result).success, true);
  assert.equal(sabotage.result.status, 'passed');

  // E3: Bounded Git bisect (ambiguous skipped commit on boundary -> inconclusive, clear boundary -> identified)
  const ambiguousBisect = await new BoundedGitBisector(
    fakeSandbox,
    store,
  ).bisect({
    scanId: 'scan_e2_1',
    bugId: confirmed.bug.id,
    request,
    workspaceDir,
    reproduction: confirmed.reproduction,
    goodCommit,
    badCommit: baseCommit,
    historyProvider: {
      async listLinearCommits() {
        return [goodCommit, midErrorCommit, culpritCommit, baseCommit];
      },
    },
    switcher,
  });
  assert.equal(ambiguousBisect.status, 'inconclusive');
  if (ambiguousBisect.status === 'inconclusive') {
    assert.deepEqual(ambiguousBisect.skippedCommits, [midErrorCommit]);
  }

  const bisectResult = await new BoundedGitBisector(fakeSandbox, store).bisect({
    scanId: 'scan_e2_1',
    bugId: confirmed.bug.id,
    request,
    workspaceDir,
    reproduction: confirmed.reproduction,
    goodCommit,
    badCommit: baseCommit,
    historyProvider: {
      async listLinearCommits() {
        return [
          goodCommit,
          okMidCommit,
          culpritCommit,
          midErrorCommit,
          baseCommit,
        ];
      },
    },
    switcher,
  });
  assert.equal(BisectResultSchema.safeParse(bisectResult).success, true);
  assert.equal(bisectResult.status, 'identified');
  if (bisectResult.status === 'identified') {
    assert.equal(bisectResult.culpritCommit, culpritCommit);
  }

  // E3: Reproducible seeded fuzzing
  assert.deepEqual(
    generateFuzzCases(request.seed, 10),
    generateFuzzCases(request.seed, 10),
  );
  const fuzzResult = await new SeededFuzzRunner(store).run({
    scanId: 'scan_e2_1',
    bugId: confirmed.bug.id,
    request,
    evaluator: {
      async evaluate() {
        return { passed: true };
      },
    },
  });
  assert.equal(FuzzResultSchema.safeParse(fuzzResult).success, true);
  assert.equal(fuzzResult.status, 'passed');

  // E5: Canonical evidence + Ed25519 signature + independent verification
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ format: 'der', type: 'spki' });
  const rawPubHex = Buffer.from(spkiDer.subarray(-32)).toString('hex');

  const builder = new CanonicalEvidenceBuilder(config, store);
  const built = builder.build({
    scanId: 'scan_e2_1',
    request,
    bug: confirmed.bug,
    patch: repair.patch,
    validation: repair.validation,
    sabotage: sabotage.result,
    bisect: bisectResult,
    fuzz: fuzzResult,
    stellarTransactions: [
      { kind: 'local', outcome: 'not-submitted', reason: 'Local run' },
    ],
    agentPublicKeyHex: rawPubHex,
  });
  assert.equal(EvidenceManifestSchema.safeParse(built.manifest).success, true);
  assert.equal(
    AttestableManifestSchema.safeParse(built.manifest).success,
    true,
  );
  assert.equal(built.attestable, true);

  const sigBytes = cryptoSign(
    null,
    evidenceSigningMessage(built.manifestSha256),
    privateKey,
  );
  const signature = {
    algorithm: 'ed25519',
    publicKeyHex: rawPubHex,
    signatureHex: sigBytes.toString('hex'),
    signedHash: built.manifestSha256,
  };
  const agentAccount = 'G' + 'A'.repeat(55);
  const txHash = 'f'.repeat(64);
  const contractId = 'C' + 'B'.repeat(55);
  const bundle = ProofBundleSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    manifest: built.manifest,
    signature,
    receipt: {
      schemaVersion: SCHEMA_VERSION,
      kind: 'stellar-testnet',
      manifestKind: 'local',
      proofId: built.manifestSha256,
      recordId: built.manifestSha256,
      transactionHash: txHash,
      contractId,
      networkPassphrase: 'Test SDF Network ; September 2015',
      ledger: 12345,
      registeredAt: new Date().toISOString(),
      agentAccount,
      signature,
    },
  });

  const repoDigest = repositoryId(request.repository.url);
  const verified = await verifyProofBundle({
    bundle,
    artifacts: store,
    registryReader: {
      async getRecord(recordId) {
        return {
          recordId,
          agentAccount,
          repoId: repoDigest,
          commit: baseCommit,
          proofHash: built.manifestSha256,
          ledger: 12345,
          timestampSeconds: '1764324000',
        };
      },
      async verify() {
        return true;
      },
      async agentStats() {
        return '1';
      },
    },
    replayStatus: 'passed',
  });
  assert.equal(VerificationResultSchema.safeParse(verified).success, true);
  assert.equal(verified.status, 'integrity-verified');
  assert.equal(verified.correctness, 'not-established');

  // Tamper with stored reproduction file -> verification MUST fail
  const reproHostPath = store.resolvePath(confirmed.reproduction.test.path);
  writeFileSync(reproHostPath, '// tampered\n');
  const tampered = await verifyProofBundle({ bundle, artifacts: store });
  assert.equal(tampered.status, 'unverified');
  assert.notEqual(
    sha256Hex(Buffer.from('// tampered\n')),
    confirmed.reproduction.test.sha256,
  );
});
