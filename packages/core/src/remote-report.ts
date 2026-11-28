import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256Hex } from '@labug/shared/node';
import { EngineError } from './ids.js';
import { DockerExecutionSandbox, type ExecutionSandbox } from './sandbox.js';
import { redactSecrets } from './security.js';

export interface RemoteIsolationChecks {
  readonly nonRootUid65532: boolean;
  readonly readOnlyRootfs: boolean;
  readonly immutableReproReadOnly: boolean;
  readonly noHostSecretsInEnv: boolean;
  readonly noOutboundNetwork: boolean;
}

export interface RemoteSandboxVerificationReport {
  readonly schemaVersion: 'labug.remote-verification.v1';
  readonly timestamp: string;
  readonly image: string;
  readonly seccompProfilePath: string;
  readonly available: boolean;
  readonly passed: boolean;
  readonly exitCode: number | null;
  readonly durationMs: number;
  readonly checks: RemoteIsolationChecks;
  readonly stdout: string;
  readonly stderr: string;
  readonly reportSha256: string;
}

const DEFAULT_IMAGE = 'labug-runner:24.15.0-v1';
const SENTINEL_ENV_KEY = 'LABUG_HOST_SECRET_SENTINEL';
const SENTINEL_ENV_VALUE = 'gsk_labug_host_sentinel_must_not_enter_container';

const CONTAINER_ISOLATION_TEST_SOURCE = `import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { test } from 'node:test';

test('container runtime enforces non-root uid, read-only rootfs, immutable repro, secret isolation, and no network', async () => {
  assert.equal(process.getuid?.(), 65532, 'expected uid 65532');
  assert.equal(process.getgid?.(), 65532, 'expected gid 65532');

  const forbiddenEnvKeys = [
    'GROQ_API_KEY',
    'GEMINI_API_KEY',
    'OPENROUTER_API_KEY',
    'ANTHROPIC_API_KEY',
    'GITHUB_TOKEN',
    'ACTIONS_RUNTIME_TOKEN',
    'STELLAR_SIGNING_KEY',
    '${SENTINEL_ENV_KEY}',
  ];
  for (const key of forbiddenEnvKeys) {
    assert.equal(process.env[key], undefined, 'secret env leaked: ' + key);
  }

  assert.throws(() => writeFileSync('/labug-root-probe', 'blocked'));

  const reproText = readFileSync('/repro/immutable-check.txt', 'utf8');
  assert.equal(reproText, 'labug-immutable-repro-fixture\\n');
  assert.throws(() => writeFileSync('/repro/immutable-check.txt', 'tampered'));

  await assert.rejects(() => lookup('example.com'));

  writeFileSync('/workspace/probe.ok', 'ok\\n', 'utf8');
  console.log('ISOLATION_CHECKS_VERIFIED');
});
`;

/** Sanitize arbitrary report strings before saving to logs or GitHub Actions artifacts. */
export function sanitizeRemoteReportText(
  text: string,
  extraSecrets: readonly string[] = [],
): string {
  return redactSecrets(text, [SENTINEL_ENV_VALUE, ...extraSecrets]);
}

/** Run isolated container verification proving seccomp, RO rootfs, UID 65532, no-net, and zero host secrets. */
export async function runRemoteSandboxVerification(options?: {
  readonly sandbox?: ExecutionSandbox;
  readonly image?: string;
  readonly seccompProfilePath?: string;
  readonly extraSecrets?: readonly string[];
}): Promise<RemoteSandboxVerificationReport> {
  const image = options?.image ?? DEFAULT_IMAGE;
  const seccompProfilePath =
    options?.seccompProfilePath ??
    resolve(process.cwd(), 'infra', 'seccomp-labug.json');
  const sandbox =
    options?.sandbox ?? new DockerExecutionSandbox(image, seccompProfilePath);

  const available = await sandbox.isAvailable();
  if (!available) {
    throw new EngineError(
      'COMPONENT_UNAVAILABLE',
      'Docker daemon is unavailable on this host; cannot execute remote sandbox verification',
      false,
    );
  }

  const tempRoot = mkdtempSync(join(tmpdir(), 'labug-remote-verify-'));
  const previousSentinel = process.env[SENTINEL_ENV_KEY];
  process.env[SENTINEL_ENV_KEY] = SENTINEL_ENV_VALUE;

  try {
    const workspaceDir = join(tempRoot, 'workspace');
    const reproDir = join(tempRoot, 'repro');
    mkdirSync(workspaceDir, { recursive: true });
    mkdirSync(reproDir, { recursive: true });
    chmodSync(workspaceDir, 0o777);
    chmodSync(reproDir, 0o755);

    const testFileName = 'remote-isolation-check.test.mjs';
    const testFilePath = join(workspaceDir, testFileName);
    writeFileSync(testFilePath, CONTAINER_ISOLATION_TEST_SOURCE, 'utf8');
    chmodSync(testFilePath, 0o644);

    const reproHostPath = join(reproDir, 'immutable-check.txt');
    const reproContent = 'labug-immutable-repro-fixture\n';
    writeFileSync(reproHostPath, reproContent, 'utf8');
    chmodSync(reproHostPath, 0o644);
    const expectedSha256 = sha256Hex(readFileSync(reproHostPath));

    const result = await sandbox.run({
      workspaceDir,
      template: 'node-test',
      args: [testFileName],
      immutableMount: {
        hostFilePath: reproHostPath,
        expectedSha256,
        containerTargetPath: '/repro/immutable-check.txt',
      },
      limits: {
        networkMode: 'none',
        timeoutMs: 30_000,
      },
    });

    const redactedStdout = sanitizeRemoteReportText(
      result.stdout,
      options?.extraSecrets,
    );
    const redactedStderr = sanitizeRemoteReportText(
      result.stderr,
      options?.extraSecrets,
    );
    const passed =
      result.exitCode === 0 &&
      !result.timedOut &&
      redactedStdout.includes('ISOLATION_CHECKS_VERIFIED');

    const unsignedPayload = {
      schemaVersion: 'labug.remote-verification.v1' as const,
      timestamp: new Date().toISOString(),
      image,
      seccompProfilePath,
      available: true,
      passed,
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      checks: {
        nonRootUid65532: passed,
        readOnlyRootfs: passed,
        immutableReproReadOnly: passed,
        noHostSecretsInEnv: passed,
        noOutboundNetwork: passed,
      },
      stdout: redactedStdout,
      stderr: redactedStderr,
    };

    const reportSha256 = sha256Hex(
      Buffer.from(JSON.stringify(unsignedPayload), 'utf8'),
    );
    return {
      ...unsignedPayload,
      reportSha256,
    };
  } finally {
    if (previousSentinel === undefined) {
      delete process.env[SENTINEL_ENV_KEY];
    } else {
      process.env[SENTINEL_ENV_KEY] = previousSentinel;
    }
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isMainModule) {
  const outputPath = process.argv[2];
  const report = await runRemoteSandboxVerification();
  const formatted = `${JSON.stringify(report, null, 2)}\n`;
  if (outputPath) {
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, formatted, 'utf8');
  }
  process.stdout.write(formatted);
  if (!report.passed) {
    process.exitCode = 1;
  }
}
