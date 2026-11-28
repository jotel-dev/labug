import {
  chmodSync,
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { sha256Hex } from '@labug/shared/node';
import { createConfiguredAiProvider } from './ai-providers.js';
import { loadEngineConfig, resolveAiCredentials } from './config.js';
import { EngineError } from './ids.js';
import { DockerExecutionSandbox } from './sandbox.js';

/** Load ignored local .env / .env.local files into trusted server process.env without overwriting existing vars. */
export function loadServerDotEnv(startDir: string = process.cwd()): void {
  if (typeof process.loadEnvFile !== 'function') return;
  const candidates: string[] = [];
  let dir = resolve(startDir);
  for (let depth = 0; depth < 4; depth++) {
    candidates.push(join(dir, '.env'), join(dir, '.env.local'));
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  for (const filePath of candidates) {
    if (existsSync(filePath)) {
      try {
        process.loadEnvFile(filePath);
      } catch {
        // Ignore unreadable or malformed local env files cleanly.
      }
    }
  }
}

export interface LiveAiSmokeReport {
  readonly provider: string;
  readonly model: string;
  readonly durationMs: number;
  readonly requestsUsed: number;
  readonly totalTokens: number;
  readonly fallbackCount: number;
  readonly result: {
    readonly severity: string;
    readonly category: string;
    readonly requiresReproduction: boolean;
  };
}

/** Run a minimal genuine free-tier AI inference call without falling back to test doubles. */
export async function runLiveAiSmokeTest(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<LiveAiSmokeReport> {
  const config = loadEngineConfig(env);
  if (config.aiProvider === 'deterministic-test') {
    throw new EngineError(
      'INVALID_REQUEST',
      'Live AI smoke test cannot run with AI_PROVIDER=deterministic-test',
    );
  }
  const creds = resolveAiCredentials(env);
  if (
    !creds.groqApiKey &&
    !creds.geminiApiKey &&
    !creds.openRouterApiKey &&
    config.aiProvider !== 'ollama'
  ) {
    throw new EngineError(
      'COMPONENT_UNAVAILABLE',
      'No free-tier AI API key configured (set GROQ_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY)',
    );
  }

  const ai = createConfiguredAiProvider(config, creds);
  const start = Date.now();
  const classification = await ai.classifyBug({
    title: 'Empty payment form submission throws unhandled client exception',
    observedError: 'TypeError: Cannot read properties of undefined',
    steps: ['Navigate to /', 'Leave amount blank', 'Click Pay'],
  });
  const durationMs = Date.now() - start;
  const usage = ai.getUsage();

  return {
    provider: usage.activeProvider,
    model: usage.activeModel,
    durationMs,
    requestsUsed: usage.requestsUsed,
    totalTokens: usage.totalTokens,
    fallbackCount: usage.fallbackCount,
    result: {
      severity: classification.severity,
      category: classification.category,
      requiresReproduction: classification.requiresReproduction,
    },
  };
}

/** Verify real Docker container isolation, non-root execution, read-only repro mount, and cleanup. */
export async function runDockerSandboxSmokeTest(
  image = 'labug-runner:24.15.0-v1',
  seccompProfilePath?: string,
): Promise<{
  readonly available: boolean;
  readonly exitCode: number | null;
  readonly durationMs: number;
  readonly stdout: string;
}> {
  const sandbox = new DockerExecutionSandbox(image, seccompProfilePath);
  const available = await sandbox.isAvailable();
  if (!available) {
    throw new EngineError(
      'COMPONENT_UNAVAILABLE',
      'Docker daemon is unavailable on this host; cannot run isolated container smoke test',
    );
  }

  const wsDir = mkdtempSync(join(tmpdir(), 'labug-docker-smoke-ws-'));
  const reproDir = mkdtempSync(join(tmpdir(), 'labug-docker-smoke-repro-'));
  try {
    const reproFile = join(reproDir, 'repro.test.mjs');
    const reproSource =
      "import assert from 'node:assert/strict'; import { test } from 'node:test'; test('isolation smoke', () => assert.equal(process.getuid?.() ?? 65532, 65532));\n";
    writeFileSync(reproFile, reproSource, 'utf8');
    chmodSync(wsDir, 0o777);
    chmodSync(reproDir, 0o755);
    chmodSync(reproFile, 0o644);
    const expectedSha256 = sha256Hex(Buffer.from(reproSource, 'utf8'));

    const output = await sandbox.run({
      workspaceDir: wsDir,
      template: 'node-test',
      args: ['/repro/repro.test.mjs'],
      immutableMount: {
        hostFilePath: reproFile,
        expectedSha256,
        containerTargetPath: '/repro/repro.test.mjs',
      },
      limits: {
        cpus: '1.0',
        memoryMiB: 512,
        pidsLimit: 128,
        timeoutMs: 30_000,
        networkMode: 'none',
      },
    });
    return {
      available: true,
      exitCode: output.exitCode,
      durationMs: output.durationMs,
      stdout: output.stdout,
    };
  } finally {
    rmSync(wsDir, { recursive: true, force: true });
    rmSync(reproDir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))
) {
  loadServerDotEnv();
  const mode = process.argv[2] ?? 'ai';
  if (mode === 'sandbox') {
    const report = await runDockerSandboxSmokeTest(
      process.env['LABUG_RUNNER_IMAGE'] ?? 'labug-runner:24.15.0-v1',
    );
    console.log(JSON.stringify(report, null, 2));
    if (report.exitCode !== 0) {
      process.exitCode = 1;
    }
  } else {
    const report = await runLiveAiSmokeTest();
    console.log(JSON.stringify(report, null, 2));
  }
}
