import {
  PatchArtifactSchema,
  SafePathSchema,
  ValidationResultSchema,
  type PatchArtifact,
  type ReproductionEvidence,
  type ScanRequest,
  type ValidationResult,
} from '@labug/shared/v1';
import type { AiProvider, PatchProposal } from './ai.js';
import type { Artifact, ArtifactStore } from './artifacts.js';
import { EngineError } from './ids.js';
import { classifyTestExecution, type TestExecution } from './runner-parser.js';
import type { ExecutionSandbox } from './sandbox.js';
import { redactSecrets } from './security.js';

const FORBIDDEN_PATCH_PREFIXES = [
  '.git/',
  '.github/',
  'infra/',
  'contracts/',
  'packages/shared/',
  'packages/stellar/',
  'scripts/',
  'tests/browser/',
  'tests/integration/',
];

const FORBIDDEN_PATCH_FILENAMES = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.base.json',
  'eslint.config.mjs',
];

const MAX_DIFF_BYTES = 65_536;
const MAX_PATCH_FILES = 10;

/** Extract changed relative paths from a unified diff and reject malformed headers. */
export function extractUnifiedDiffPaths(unifiedDiff: string): string[] {
  if (Buffer.byteLength(unifiedDiff, 'utf8') > MAX_DIFF_BYTES) {
    throw new EngineError('RESOURCE_LIMIT', 'Patch diff exceeds size limit');
  }
  const paths = new Set<string>();
  const lines = unifiedDiff.split(/\r?\n/);
  for (const line of lines) {
    if (line.startsWith('--- ') || line.startsWith('+++ ')) {
      const raw = line.slice(4).trim().split('\t')[0] ?? '';
      if (raw === '/dev/null') continue;
      const normalized = raw.replace(/^[ab]\//, '');
      const parsed = SafePathSchema.safeParse(normalized);
      if (!parsed.success) {
        throw new EngineError(
          'INVALID_REQUEST',
          `Patch modifies disallowed path: ${redactSecrets(raw)}`,
        );
      }
      paths.add(parsed.data);
    }
  }
  if (paths.size === 0 || paths.size > MAX_PATCH_FILES) {
    throw new EngineError(
      'INVALID_REQUEST',
      'Patch must touch between 1 and 10 valid relative files',
    );
  }
  return [...paths];
}

/** Reject patches that alter immutable tests, secrets, dependency manifests, or restricted paths. */
export function validatePatchScope(
  proposal: PatchProposal,
  immutablePaths: readonly string[],
): string[] {
  const diffPaths = extractUnifiedDiffPaths(proposal.unifiedDiff);
  for (const path of diffPaths) {
    if (immutablePaths.includes(path)) {
      throw new EngineError(
        'INVALID_REQUEST',
        `Patch attempted to modify immutable path: ${path}`,
      );
    }
    if (FORBIDDEN_PATCH_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      throw new EngineError(
        'UNAUTHORIZED_TARGET',
        `Patch path outside permitted repair scope: ${path}`,
      );
    }
    const base = path.split('/').pop()?.toLowerCase() ?? '';
    if (FORBIDDEN_PATCH_FILENAMES.includes(base)) {
      throw new EngineError(
        'UNAUTHORIZED_TARGET',
        `Patch cannot alter dependency or workspace manifest: ${path}`,
      );
    }
  }
  if (redactSecrets(proposal.unifiedDiff) !== proposal.unifiedDiff) {
    throw new EngineError(
      'INVALID_REQUEST',
      'Patch diff appears to contain secret material',
    );
  }
  return diffPaths;
}

export interface PatchApplyAdapter {
  applyPatchInWorkspace(
    workspaceDir: string,
    unifiedDiff: string,
    changedPaths: readonly string[],
  ): Promise<{ readonly patchCommit: string }>;
}

export interface IsolatedRepairInput {
  readonly scanId: string;
  readonly bugId: string;
  readonly bugTitle: string;
  readonly request: ScanRequest;
  readonly workspaceDir: string;
  readonly reproduction: ReproductionEvidence;
  readonly relevantFiles: Readonly<Record<string, string>>;
  readonly regressionTestContainerPaths: readonly string[];
  readonly regressionSources: Readonly<Record<string, Artifact>>;
  readonly applyAdapter: PatchApplyAdapter;
}

export interface IsolatedRepairOutcome {
  readonly patch: PatchArtifact;
  readonly validation: ValidationResult;
  readonly attempts: number;
}

/** Generates bounded isolated patches and validates unchanged reproduction + regressions. */
export class IsolatedRepairEngine {
  readonly #ai: AiProvider;
  readonly #sandbox: ExecutionSandbox;
  readonly #artifacts: ArtifactStore;

  constructor(
    ai: AiProvider,
    sandbox: ExecutionSandbox,
    artifacts: ArtifactStore,
  ) {
    this.#ai = ai;
    this.#sandbox = sandbox;
    this.#artifacts = artifacts;
  }

  async repairAndValidate(
    input: IsolatedRepairInput,
  ): Promise<IsolatedRepairOutcome> {
    const maxAttempts = Math.min(input.request.limits.maxRetries + 1, 3);
    const reproBytes = this.#artifacts.readBytes(input.reproduction.test);
    const reproSource = Buffer.from(reproBytes).toString('utf8');
    const hostReproPath = this.#artifacts.resolvePath(
      input.reproduction.test.path,
    );
    const containerReproPath = '/repro/reproduction.test.mjs';

    let lastFailureOutput = Buffer.from(
      this.#artifacts.readBytes(input.reproduction.baseline.output),
    ).toString('utf8');

    let latestPatch: PatchArtifact | null = null;
    let latestValidation: ValidationResult = {
      status: 'not-run',
      reason: 'No repair attempt ran',
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const proposal = await this.#ai.proposePatch({
        bugTitle: input.bugTitle,
        reproductionSource: reproSource,
        failureOutput: lastFailureOutput,
        relevantFiles: input.relevantFiles,
      });

      const changedPaths = validatePatchScope(proposal, [
        input.reproduction.test.path,
      ]);

      const diffArtifact = this.#artifacts.writeText(
        `${input.scanId}/${input.bugId}/attempt-${String(attempt)}.patch`,
        proposal.unifiedDiff,
        'text/x-diff',
      );

      const { patchCommit } = await input.applyAdapter.applyPatchInWorkspace(
        input.workspaceDir,
        proposal.unifiedDiff,
        changedPaths,
      );

      const patch = PatchArtifactSchema.parse({
        baseCommit: input.request.repository.baseCommit,
        patchCommit,
        diff: diffArtifact,
        changedPaths,
        reproductionTestSha256: input.reproduction.test.sha256,
      });
      latestPatch = patch;

      const reproRun = await this.#sandbox.run({
        workspaceDir: input.workspaceDir,
        template: 'node-test',
        args: [containerReproPath],
        immutableMount: {
          hostFilePath: hostReproPath,
          expectedSha256: input.reproduction.test.sha256,
          containerTargetPath: containerReproPath,
        },
        limits: {
          memoryMiB: input.request.limits.memoryMiB,
          timeoutMs: Math.min(input.request.limits.maxDurationMs, 30_000),
        },
      });
      const reproOutArtifact = this.#artifacts.writeText(
        `${input.scanId}/${input.bugId}/patched-repro-${String(attempt)}.txt`,
        `${reproRun.stdout}\n${reproRun.stderr}`.trim() || '(no output)',
        'text/plain',
      );
      const reproExecution = classifyTestExecution({
        commit: patchCommit,
        testSha256: input.reproduction.test.sha256,
        run: reproRun,
        outputArtifact: reproOutArtifact,
      });

      const regressionExecutions: TestExecution[] = [];
      for (const [
        idx,
        regPath,
      ] of input.regressionTestContainerPaths.entries()) {
        const sourceArtifact = input.regressionSources[regPath];
        if (!sourceArtifact) {
          throw new EngineError(
            'INVALID_REQUEST',
            `Missing regression source artifact for ${regPath}`,
          );
        }
        const regRun = await this.#sandbox.run({
          workspaceDir: input.workspaceDir,
          template: 'node-test',
          args: [regPath],
          limits: {
            memoryMiB: input.request.limits.memoryMiB,
            timeoutMs: Math.min(input.request.limits.maxDurationMs, 30_000),
          },
        });
        const regOut = this.#artifacts.writeText(
          `${input.scanId}/${input.bugId}/regression-${String(attempt)}-${String(idx)}.txt`,
          `${regRun.stdout}\n${regRun.stderr}`.trim() || '(no output)',
          'text/plain',
        );
        regressionExecutions.push(
          classifyTestExecution({
            commit: patchCommit,
            testSha256: sourceArtifact.sha256,
            run: regRun,
            outputArtifact: regOut,
          }),
        );
      }

      const allPassed =
        reproExecution.outcome === 'passed' &&
        regressionExecutions.length > 0 &&
        regressionExecutions.every((r) => r.outcome === 'passed');

      latestValidation = ValidationResultSchema.parse(
        allPassed
          ? {
              status: 'passed',
              reproduction: reproExecution,
              regressions: regressionExecutions,
            }
          : {
              status: 'failed',
              reproduction: reproExecution,
              regressions: regressionExecutions,
            },
      );

      if (latestValidation.status === 'passed') {
        return {
          patch,
          validation: latestValidation,
          attempts: attempt,
        };
      }

      lastFailureOutput = `${reproRun.stdout}\n${reproRun.stderr}`.slice(
        0,
        8000,
      );
    }

    if (!latestPatch) {
      throw new EngineError('EXECUTION_FAILED', 'No patch could be produced');
    }

    return {
      patch: latestPatch,
      validation: latestValidation,
      attempts: maxAttempts,
    };
  }
}
