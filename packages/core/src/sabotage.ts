import {
  SabotageResultSchema,
  type PatchArtifact,
  type ReproductionEvidence,
  type SabotageResult,
  type ScanRequest,
} from '@labug/shared/v1';
import type { ArtifactStore } from './artifacts.js';
import { classifyTestExecution, type TestExecution } from './runner-parser.js';
import type { ExecutionSandbox } from './sandbox.js';

export interface WorkspaceSnapshotSwitcher {
  checkoutRevision(workspaceDir: string, commit: string): Promise<void>;
}

export interface SabotageInput {
  readonly scanId: string;
  readonly bugId: string;
  readonly request: ScanRequest;
  readonly workspaceDir: string;
  readonly reproduction: ReproductionEvidence;
  readonly patch: PatchArtifact;
  readonly switcher: WorkspaceSnapshotSwitcher;
}

export interface FourStageSabotageOutcome {
  readonly stage1Original: TestExecution;
  readonly stage2Patched: TestExecution;
  readonly stage3Removed: TestExecution;
  readonly stage4Restored: TestExecution;
  readonly result: SabotageResult;
}

/**
 * Executes the four-stage sabotage proof:
 * 1. Original commit -> reproduction fails
 * 2. Patched commit  -> unchanged reproduction passes
 * 3. Patch removed   -> unchanged reproduction fails again
 * 4. Patch restored  -> unchanged reproduction passes again
 */
export class FourStageSabotageValidator {
  readonly #sandbox: ExecutionSandbox;
  readonly #artifacts: ArtifactStore;

  constructor(sandbox: ExecutionSandbox, artifacts: ArtifactStore) {
    this.#sandbox = sandbox;
    this.#artifacts = artifacts;
  }

  async validate(input: SabotageInput): Promise<FourStageSabotageOutcome> {
    // Verify reproduction bytes before starting
    this.#artifacts.readBytes(input.reproduction.test);
    const hostTestPath = this.#artifacts.resolvePath(
      input.reproduction.test.path,
    );
    const containerTestPath = '/repro/reproduction.test.mjs';
    const digest = input.reproduction.test.sha256;

    const runAtCommit = async (
      stageName: string,
      commit: string,
    ): Promise<TestExecution> => {
      await input.switcher.checkoutRevision(input.workspaceDir, commit);
      const runOutput = await this.#sandbox.run({
        workspaceDir: input.workspaceDir,
        template: 'node-test',
        args: [containerTestPath],
        immutableMount: {
          hostFilePath: hostTestPath,
          expectedSha256: digest,
          containerTargetPath: containerTestPath,
        },
        limits: {
          memoryMiB: input.request.limits.memoryMiB,
          timeoutMs: Math.min(input.request.limits.maxDurationMs, 30_000),
        },
      });
      const outArtifact = this.#artifacts.writeText(
        `${input.scanId}/${input.bugId}/sabotage-${stageName}.txt`,
        `${runOutput.stdout}\n${runOutput.stderr}`.trim() || '(no output)',
        'text/plain',
      );
      return classifyTestExecution({
        commit,
        testSha256: digest,
        run: runOutput,
        outputArtifact: outArtifact,
      });
    };

    const stage1Original = await runAtCommit(
      '1-original',
      input.patch.baseCommit,
    );
    const stage2Patched = await runAtCommit(
      '2-patched',
      input.patch.patchCommit,
    );
    const stage3Removed = await runAtCommit(
      '3-removed',
      input.patch.baseCommit,
    );
    const stage4Restored = await runAtCommit(
      '4-restored',
      input.patch.patchCommit,
    );

    const passed =
      stage1Original.outcome === 'failed' &&
      stage2Patched.outcome === 'passed' &&
      stage3Removed.outcome === 'failed' &&
      stage4Restored.outcome === 'passed';

    const result = SabotageResultSchema.parse(
      passed
        ? {
            status: 'passed',
            removed: stage3Removed,
            restored: stage4Restored,
          }
        : {
            status: 'failed',
            removed: stage3Removed,
            restored: stage4Restored,
          },
    );

    return {
      stage1Original,
      stage2Patched,
      stage3Removed,
      stage4Restored,
      result,
    };
  }
}
