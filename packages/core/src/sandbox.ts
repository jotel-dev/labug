import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sha256Hex } from '@labug/shared/node';
import { EngineError } from './ids.js';
import {
  redactSecrets,
  validateCommandArgs,
  type CommandTemplateName,
} from './security.js';

export interface SandboxLimits {
  readonly cpus: string;
  readonly memoryMiB: number;
  readonly pidsLimit: number;
  readonly timeoutMs: number;
  readonly networkMode: 'none' | 'bridge';
}

export const DEFAULT_SANDBOX_LIMITS: SandboxLimits = {
  cpus: '1.0',
  memoryMiB: 512,
  pidsLimit: 128,
  timeoutMs: 30_000,
  networkMode: 'none',
};

export interface SandboxRunOptions {
  readonly workspaceDir: string;
  readonly template: CommandTemplateName;
  readonly args: readonly string[];
  readonly immutableMount?: {
    readonly hostFilePath: string;
    readonly expectedSha256: string;
    readonly containerTargetPath: string;
  };
  readonly limits?: Partial<SandboxLimits>;
}

export interface SandboxRunOutput {
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  readonly durationMs: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface ExecutionSandbox {
  readonly kind: 'docker' | 'disabled';
  isAvailable(): Promise<boolean>;
  run(options: SandboxRunOptions): Promise<SandboxRunOutput>;
}

const MAX_CAPTURED_OUTPUT_BYTES = 262_144;

/** Build hardened docker run arguments matching docs/SECURITY.md and infra/sandbox-policy.json. */
export function buildDockerRunArgs(
  image: string,
  options: SandboxRunOptions,
  limits: SandboxLimits,
  seccompProfilePath?: string,
): string[] {
  const validated = validateCommandArgs(options.template, options.args);
  const args: string[] = [
    'run',
    '--rm',
    '--init',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--user=65532:65532',
    `--network=${limits.networkMode}`,
    `--cpus=${limits.cpus}`,
    `--memory=${String(limits.memoryMiB)}m`,
    `--memory-swap=${String(limits.memoryMiB)}m`,
    `--pids-limit=${String(limits.pidsLimit)}`,
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,size=256m',
    '-w',
    '/workspace',
    '-v',
    `${resolve(options.workspaceDir)}:/workspace:rw`,
  ];

  if (seccompProfilePath) {
    args.push(`--security-opt=seccomp=${resolve(seccompProfilePath)}`);
  }

  if (options.immutableMount) {
    args.push(
      '-v',
      `${resolve(options.immutableMount.hostFilePath)}:${options.immutableMount.containerTargetPath}:ro`,
    );
  }

  args.push(image, validated.executable, ...validated.args);
  return args;
}

/** Fail-closed sandbox boundary used whenever Docker isolation is unavailable or disabled. */
export class DisabledExecutionSandbox implements ExecutionSandbox {
  readonly kind = 'disabled' as const;
  readonly reason: string;

  constructor(
    reason = 'Docker container isolation is unavailable on this host',
  ) {
    this.reason = reason;
  }

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async run(_options: SandboxRunOptions): Promise<SandboxRunOutput> {
    void _options;
    throw new EngineError(
      'COMPONENT_UNAVAILABLE',
      `Untrusted execution blocked: ${this.reason}`,
      false,
    );
  }
}

/** Docker-isolated runner that never shares the Docker socket, host secrets, or arbitrary host paths. */
export class DockerExecutionSandbox implements ExecutionSandbox {
  readonly kind = 'docker' as const;
  readonly image: string;
  readonly seccompProfilePath: string | undefined;

  constructor(image: string, seccompProfilePath?: string) {
    this.image = image;
    this.seccompProfilePath = seccompProfilePath;
  }

  async isAvailable(): Promise<boolean> {
    return new Promise((resolvePromise) => {
      const child = spawn(
        'docker',
        ['info', '--format', '{{.ServerVersion}}'],
        {
          shell: false,
          windowsHide: true,
        },
      );
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolvePromise(false);
      }, 3000);
      child.once('error', () => {
        clearTimeout(timer);
        resolvePromise(false);
      });
      child.once('close', (code) => {
        clearTimeout(timer);
        resolvePromise(code === 0);
      });
    });
  }

  async run(options: SandboxRunOptions): Promise<SandboxRunOutput> {
    const limits: SandboxLimits = {
      ...DEFAULT_SANDBOX_LIMITS,
      ...options.limits,
    };

    if (options.immutableMount) {
      const beforeBytes = readFileSync(options.immutableMount.hostFilePath);
      const beforeHash = sha256Hex(beforeBytes);
      if (beforeHash !== options.immutableMount.expectedSha256) {
        throw new EngineError(
          'EXECUTION_FAILED',
          'Immutable reproduction hash mismatch before sandbox execution',
          false,
        );
      }
    }

    const dockerArgs = buildDockerRunArgs(
      this.image,
      options,
      limits,
      this.seccompProfilePath,
    );
    const start = Date.now();

    const result = await new Promise<SandboxRunOutput>(
      (resolvePromise, rejectPromise) => {
        const child = spawn('docker', dockerArgs, {
          shell: false,
          windowsHide: true,
          env: { PATH: process.env['PATH'] ?? '' },
        });

        let stdout = '';
        let stderr = '';
        let timedOut = false;

        const timer = setTimeout(() => {
          timedOut = true;
          child.kill('SIGKILL');
        }, limits.timeoutMs);

        child.stdout.on('data', (chunk: Buffer) => {
          if (stdout.length < MAX_CAPTURED_OUTPUT_BYTES) {
            stdout += chunk.toString('utf8');
          }
        });
        child.stderr.on('data', (chunk: Buffer) => {
          if (stderr.length < MAX_CAPTURED_OUTPUT_BYTES) {
            stderr += chunk.toString('utf8');
          }
        });
        child.once('error', (err) => {
          clearTimeout(timer);
          rejectPromise(
            new EngineError(
              'COMPONENT_UNAVAILABLE',
              `Docker runner failed to start: ${redactSecrets(err.message)}`,
              false,
            ),
          );
        });
        child.once('close', (code) => {
          clearTimeout(timer);
          resolvePromise({
            exitCode: code,
            timedOut,
            durationMs: Math.max(0, Date.now() - start),
            stdout: redactSecrets(stdout.slice(0, MAX_CAPTURED_OUTPUT_BYTES)),
            stderr: redactSecrets(stderr.slice(0, MAX_CAPTURED_OUTPUT_BYTES)),
          });
        });
      },
    );

    if (options.immutableMount) {
      const afterBytes = readFileSync(options.immutableMount.hostFilePath);
      const afterHash = sha256Hex(afterBytes);
      if (afterHash !== options.immutableMount.expectedSha256) {
        throw new EngineError(
          'EXECUTION_FAILED',
          'Immutable reproduction hash changed during sandbox execution',
          false,
        );
      }
    }

    return result;
  }
}
