import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import {
  buildDockerRunArgs,
  DEFAULT_SANDBOX_LIMITS,
  DisabledExecutionSandbox,
  EngineError,
  runRemoteSandboxVerification,
  sanitizeRemoteReportText,
} from '../dist/index.js';

test('sanitizeRemoteReportText strips API keys, bearer tokens, Stellar secrets, and host sentinel', () => {
  const dirty =
    'GROQ_API_KEY=gsk_1234567890abcdef Authorization: Bearer supersecrettoken ' +
    'seed=SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA ' +
    'sentinel=gsk_labug_host_sentinel_must_not_enter_container custom=myCustomSecret123';
  const clean = sanitizeRemoteReportText(dirty, ['myCustomSecret123']);

  assert.equal(clean.includes('gsk_1234567890abcdef'), false);
  assert.equal(clean.includes('supersecrettoken'), false);
  assert.equal(
    clean.includes('SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
    false,
  );
  assert.equal(
    clean.includes('gsk_labug_host_sentinel_must_not_enter_container'),
    false,
  );
  assert.equal(clean.includes('myCustomSecret123'), false);
});

test('buildDockerRunArgs applies non-root, read-only, cap-drop, no-network, and seccomp profile', () => {
  const seccompPath = resolve(process.cwd(), '../../infra/seccomp-labug.json');
  const args = buildDockerRunArgs(
    'labug-runner:24.15.0-v1',
    {
      workspaceDir: '/tmp/ws',
      template: 'node-test',
      args: ['remote-isolation-check.test.mjs'],
      immutableMount: {
        hostFilePath: '/tmp/repro/immutable-check.txt',
        expectedSha256: 'a'.repeat(64),
        containerTargetPath: '/repro/immutable-check.txt',
      },
    },
    DEFAULT_SANDBOX_LIMITS,
    existsSync(seccompPath) ? seccompPath : undefined,
  );

  assert.ok(args.includes('--read-only'));
  assert.ok(args.includes('--cap-drop=ALL'));
  assert.ok(args.includes('--security-opt=no-new-privileges:true'));
  assert.ok(args.includes('--network=none'));
  assert.ok(args.includes('--user=65532:65532'));
  assert.ok(
    args.some((entry) => entry.endsWith(':/repro/immutable-check.txt:ro')),
  );
  assert.ok(args.includes('labug-runner:24.15.0-v1'));
});

test('runRemoteSandboxVerification refuses host fallback when sandbox is unavailable', async () => {
  const disabled = new DisabledExecutionSandbox('Docker unavailable');
  await assert.rejects(
    () => runRemoteSandboxVerification({ sandbox: disabled }),
    (err) => err instanceof EngineError && err.code === 'COMPONENT_UNAVAILABLE',
  );
});

test('runRemoteSandboxVerification verifies immutable repro hash, cleans up workspace, and redacts output', async () => {
  let capturedReproPath = '';
  let capturedWorkspaceDir = '';

  const fakeSandbox = {
    kind: 'docker',
    async isAvailable() {
      return true;
    },
    async run(options) {
      capturedWorkspaceDir = options.workspaceDir;
      capturedReproPath = options.immutableMount?.hostFilePath ?? '';
      assert.equal(options.template, 'node-test');
      assert.deepEqual(options.args, ['remote-isolation-check.test.mjs']);
      assert.equal(options.limits?.networkMode, 'none');
      assert.equal(
        readFileSync(capturedReproPath, 'utf8'),
        'labug-immutable-repro-fixture\n',
      );
      return {
        exitCode: 0,
        timedOut: false,
        durationMs: 42,
        stdout: 'ISOLATION_CHECKS_VERIFIED gsk_1234567890abcdef',
        stderr: '',
      };
    },
  };

  const report = await runRemoteSandboxVerification({
    sandbox: fakeSandbox,
    image: 'labug-runner:24.15.0-v1',
    seccompProfilePath: 'infra/seccomp-labug.json',
  });

  assert.equal(report.passed, true);
  assert.equal(report.available, true);
  assert.equal(report.checks.noHostSecretsInEnv, true);
  assert.equal(report.stdout.includes('gsk_1234567890abcdef'), false);
  assert.match(report.reportSha256, /^[0-9a-f]{64}$/);
  assert.equal(existsSync(capturedWorkspaceDir), false);
});
