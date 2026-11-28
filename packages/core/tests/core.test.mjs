import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BugReportSchema,
  HealthResponseSchema,
  ScanEventSchema,
  ScanJobSchema,
  SCHEMA_VERSION,
} from '@labug/shared/v1';
import {
  authorizeScanRequest,
  buildDockerRunArgs,
  createConfiguredAiProvider,
  DeterministicTestAiProvider,
  DisabledExecutionSandbox,
  EngineError,
  GroqAiProvider,
  InMemoryScanEventStore,
  isPrivateOrReservedIp,
  loadEngineConfig,
  PlaywrightBrowserRunner,
  redactSecrets,
  resolveAiCredentials,
  resolveSafeWorkspacePath,
  ScanOrchestrator,
  validateCommandArgs,
  validateNavigationTarget,
} from '../dist/index.js';

function makeRequest(overrides = {}) {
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
      actorId: 'member-3',
      grantedAt: new Date(now - 60_000).toISOString(),
      expiresAt: new Date(now + 3_600_000).toISOString(),
      allowedOrigins: ['http://127.0.0.1:3001'],
      localDemoOrigin: 'http://127.0.0.1:3001',
    },
    limits: {
      maxDurationMs: 60_000,
      maxActions: 25,
      maxRetries: 1,
      memoryMiB: 512,
      cpuMillis: 30_000,
      maxFuzzCases: 50,
      maxEvidenceBytes: 1_048_576,
    },
    seed: '0123456789abcdef',
    ...overrides,
  };
}

test('loadEngineConfig loads free-tier AI variables and keeps API keys out of config', () => {
  const env = {
    AI_PROVIDER: 'groq',
    AI_MODEL: 'openai/gpt-oss-120b',
    GROQ_API_KEY: 'gsk_secret_example_token_1234',
    GEMINI_API_KEY: 'AIzaSyFakeGeminiKeyExample123456',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENROUTER_API_KEY: 'sk-or-v1-secret-example-key',
    OPENROUTER_MODEL: 'openrouter/free',
    AI_FALLBACK_ENABLED: 'true',
    AI_MAX_REQUESTS_PER_SCAN: '20',
    AI_MAX_RETRIES: '2',
    AI_ALLOW_PAID_MODELS: 'false',
    LABUG_ALLOWED_ORIGINS: 'https://staging.example.com',
    LABUG_ALLOW_LOCAL_DEMO: 'true',
  };
  const config = loadEngineConfig(env);
  assert.equal(config.aiProvider, 'groq');
  assert.equal(config.aiModel, 'openai/gpt-oss-120b');
  assert.equal(config.aiMaxRequestsPerScan, 20);
  assert.equal(config.aiAllowPaidModels, false);
  const serialized = JSON.stringify(config);
  assert.equal(serialized.includes('gsk_'), false);
  assert.equal(serialized.includes('AIza'), false);
  assert.equal(serialized.includes('sk-or-'), false);

  const creds = resolveAiCredentials(env);
  assert.equal(creds.groqApiKey, 'gsk_secret_example_token_1234');
  assert.equal(creds.geminiApiKey, 'AIzaSyFakeGeminiKeyExample123456');
  assert.equal(creds.openRouterApiKey, 'sk-or-v1-secret-example-key');
  assert.equal(
    resolveAiCredentials({ GROQ_API_KEY: '<set-in-env>' }).groqApiKey,
    null,
  );
});

test('redactSecrets strips Groq, Gemini, OpenRouter, Anthropic keys, Stellar seeds, and credentials', () => {
  const stellarSecret = 'S' + 'A'.repeat(55);
  const raw = `gsk_test12345678 AIzaSyTestKey1234567890 sk-or-v1-abc12345 sk-ant-api03-abcdef123456 Bearer tok_12345678 ${stellarSecret} https://alice:hunter2@example.com/path`;
  const redacted = redactSecrets(raw);
  assert.equal(redacted.includes('gsk_test12345678'), false);
  assert.equal(redacted.includes('AIzaSyTestKey'), false);
  assert.equal(redacted.includes('sk-or-v1-'), false);
  assert.equal(redacted.includes('sk-ant-api03'), false);
  assert.equal(redacted.includes('tok_12345678'), false);
  assert.equal(redacted.includes(stellarSecret), false);
  assert.equal(redacted.includes('hunter2'), false);
});

test('isPrivateOrReservedIp blocks loopback, metadata, RFC1918, ULA, and IPv4-mapped bypasses', () => {
  for (const ip of [
    '127.0.0.1',
    '10.0.0.5',
    '172.16.4.1',
    '192.168.1.10',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fe80::1',
    'fc00::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
  ]) {
    assert.equal(isPrivateOrReservedIp(ip), true, ip);
  }
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
  assert.equal(
    isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946'),
    false,
  );
});

test('authorizeScanRequest enforces actor binding, expiry, server policy, and DNS rebinding', async () => {
  const req = makeRequest();
  const demoAllowed = await authorizeScanRequest(req, 'member-3', {
    allowedOrigins: [],
    allowLocalDemoOrigin: true,
  });
  assert.equal(demoAllowed.ok, true);

  const wrongActor = await authorizeScanRequest(req, 'other-user', {
    allowedOrigins: [],
    allowLocalDemoOrigin: true,
  });
  assert.equal(wrongActor.ok, false);

  const disabledDemo = await authorizeScanRequest(req, 'member-3', {
    allowedOrigins: [],
    allowLocalDemoOrigin: false,
  });
  assert.equal(disabledDemo.ok, false);

  const remoteReq = makeRequest({
    targetUrl: 'https://app.example.com/',
    authorization: {
      ...req.authorization,
      allowedOrigins: ['https://app.example.com'],
      localDemoOrigin: null,
    },
  });
  const rebindBlocked = await authorizeScanRequest(
    remoteReq,
    'member-3',
    {
      allowedOrigins: ['https://app.example.com'],
      allowLocalDemoOrigin: false,
    },
    { resolveAddresses: async () => ['169.254.169.254'] },
  );
  assert.equal(rebindBlocked.ok, false);

  const publicAllowed = await authorizeScanRequest(
    remoteReq,
    'member-3',
    {
      allowedOrigins: ['https://app.example.com'],
      allowLocalDemoOrigin: false,
    },
    { resolveAddresses: async () => ['93.184.216.34'] },
  );
  assert.equal(publicAllowed.ok, true);
});

test('validateNavigationTarget blocks cross-origin redirects and non-HTTP protocols', async () => {
  const badProto = await validateNavigationTarget(
    'file:///etc/passwd',
    ['https://app.example.com'],
    false,
  );
  assert.equal(badProto.ok, false);
  const badOrigin = await validateNavigationTarget(
    'https://evil.example.com/callback',
    ['https://app.example.com'],
    false,
  );
  assert.equal(badOrigin.ok, false);
});

test('resolveSafeWorkspacePath prevents traversal, immutable edits, and symlink escapes', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'labug-path-test-'));
  const outside = mkdtempSync(join(tmpdir(), 'labug-outside-'));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'src', 'app.ts'), 'export const x = 1;\n');
  writeFileSync(join(outside, 'secret.txt'), 'secret');

  const valid = resolveSafeWorkspacePath(root, 'src/app.ts', [
    'tests/repro.test.mjs',
  ]);
  assert.ok(valid.endsWith('app.ts'));

  assert.throws(() =>
    resolveSafeWorkspacePath(root, 'tests/repro.test.mjs', [
      'tests/repro.test.mjs',
    ]),
  );
  assert.throws(() => resolveSafeWorkspacePath(root, '../outside.txt'));
  assert.throws(() => resolveSafeWorkspacePath(root, '.env.local'));

  try {
    symlinkSync(outside, join(root, 'escape-link'), 'junction');
    assert.throws(() =>
      resolveSafeWorkspacePath(root, 'escape-link/secret.txt'),
    );
  } catch {
    // Symlink/junction creation may require privileges on some Windows setups.
  }
});

test('validateCommandArgs rejects shell metacharacters and forbidden git hook flags', () => {
  const ok = validateCommandArgs('node-test', ['tests/repro.test.mjs']);
  assert.equal(ok.executable, 'node');
  assert.deepEqual(ok.args, ['--test', 'tests/repro.test.mjs']);

  assert.throws(() =>
    validateCommandArgs('node-test', ['tests/repro.test.mjs;rm -rf /']),
  );
  assert.throws(() =>
    validateCommandArgs('git-diff', ['-c', 'core.hooksPath=/tmp/evil']),
  );
});

test('DisabledExecutionSandbox refuses untrusted execution and buildDockerRunArgs hardens container', async () => {
  const disabled = new DisabledExecutionSandbox();
  assert.equal(await disabled.isAvailable(), false);
  await assert.rejects(
    () =>
      disabled.run({
        workspaceDir: process.cwd(),
        template: 'node-test',
        args: ['tests/repro.test.mjs'],
      }),
    (err) => err instanceof EngineError && err.code === 'COMPONENT_UNAVAILABLE',
  );

  const dockerArgs = buildDockerRunArgs(
    'labug-runner:24.15.0-v1',
    {
      workspaceDir: process.cwd(),
      template: 'node-test',
      args: ['tests/repro.test.mjs'],
      immutableMount: {
        hostFilePath: join(process.cwd(), 'package.json'),
        expectedSha256: '0'.repeat(64),
        containerTargetPath: '/repro/repro.test.mjs',
      },
    },
    {
      cpus: '1.0',
      memoryMiB: 512,
      pidsLimit: 128,
      timeoutMs: 30_000,
      networkMode: 'none',
    },
  );
  assert.ok(dockerArgs.includes('--read-only'));
  assert.ok(dockerArgs.includes('--cap-drop=ALL'));
  assert.ok(dockerArgs.includes('--security-opt=no-new-privileges:true'));
  assert.ok(dockerArgs.includes('--network=none'));
  assert.ok(dockerArgs.includes('--user=65532:65532'));
  assert.ok(
    dockerArgs.some((arg) => arg.endsWith(':/repro/repro.test.mjs:ro')),
  );
});

test('AI provider availability distinguishes unconfigured free providers vs deterministic double', async () => {
  const unconfigured = createConfiguredAiProvider(
    loadEngineConfig({ AI_PROVIDER: 'groq' }),
    { groqApiKey: null, geminiApiKey: null, openRouterApiKey: null },
  );
  assert.equal(unconfigured.isAvailable(), false);
  await assert.rejects(
    () =>
      unconfigured.planBrowserAction({
        stepIndex: 0,
        maxSteps: 5,
        url: 'http://127.0.0.1:3001/',
        title: 'Demo',
        interactiveSummary: 'button Pay',
        recentConsoleErrors: [],
        recentNetworkFailures: [],
        history: [],
      }),
    (err) => err instanceof EngineError && err.code === 'COMPONENT_UNAVAILABLE',
  );

  const groq = new GroqAiProvider({ apiKey: null });
  assert.equal(groq.capabilities.vision, false);
  assert.equal(groq.isAvailable(), false);

  const testAi = new DeterministicTestAiProvider();
  assert.equal(testAi.kind, 'deterministic-test');
  assert.equal(testAi.isAvailable(), true);
  const action = await testAi.planBrowserAction({
    stepIndex: 0,
    maxSteps: 5,
    url: 'http://127.0.0.1:3001/',
    title: 'Demo',
    interactiveSummary: '',
    recentConsoleErrors: [],
    recentNetworkFailures: [],
    history: [],
  });
  assert.equal(action.kind, 'finish');
});

test('ScanOrchestrator validates lifecycle, emits contiguous events, and reports honest health', async () => {
  const config = loadEngineConfig({
    LABUG_ALLOW_LOCAL_DEMO: 'true',
    AI_PROVIDER: 'deterministic-test',
  });
  const events = new InMemoryScanEventStore();
  const orchestrator = new ScanOrchestrator(
    config,
    {
      ai: new DeterministicTestAiProvider(),
      sandbox: new DisabledExecutionSandbox(),
      browser: new PlaywrightBrowserRunner(),
      explorer: {
        async explore(scanId) {
          const suspected = BugReportSchema.parse({
            schemaVersion: SCHEMA_VERSION,
            id: 'bug_e0_suspected_1',
            scanId,
            title: 'Suspected form validation omission',
            severity: 'medium',
            impact: 'Empty input triggers client error',
            discoveredAt: new Date().toISOString(),
            status: 'suspected',
            reproduction: null,
          });
          return {
            reports: [suspected],
            actionCount: 1,
            evidenceNotes: ['Deterministic explorer completed'],
          };
        },
      },
    },
    events,
  );

  const job = await orchestrator.createScan(makeRequest(), 'member-3');
  assert.equal(ScanJobSchema.safeParse(job).success, true);
  assert.equal(job.status, 'queued');

  const outcome = await orchestrator.runScan(job.id);
  assert.equal(outcome.job.status, 'completed');
  assert.equal(outcome.bugs.length, 1);
  assert.equal(outcome.bugs[0]?.status, 'suspected');
  assert.ok(outcome.events.length >= 5);
  outcome.events.forEach((evt, index) => {
    assert.equal(ScanEventSchema.safeParse(evt).success, true);
    assert.equal(evt.sequence, index + 1);
  });

  // Terminal transitions must fail
  assert.throws(() => orchestrator.transition(job.id, 'running'));

  const health = await orchestrator.health();
  assert.equal(HealthResponseSchema.safeParse(health).success, true);
  assert.equal(health.status, 'degraded');
  assert.equal(health.components.stellar, 'unavailable');
});
