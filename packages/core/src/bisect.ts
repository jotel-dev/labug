import {
  BisectResultSchema,
  type BisectResult,
  type ReproductionEvidence,
  type ScanRequest,
} from '@labug/shared/v1';
import type { ArtifactStore } from './artifacts.js';
import { classifyTestExecution } from './runner-parser.js';
import type { WorkspaceSnapshotSwitcher } from './sabotage.js';
import type { ExecutionSandbox } from './sandbox.js';

export interface GitHistoryProvider {
  /** Return commits ordered oldest-to-newest inclusive from goodCommit to badCommit. */
  listLinearCommits(
    workspaceDir: string,
    goodCommit: string,
    badCommit: string,
  ): Promise<readonly string[]>;
}

export interface BisectInput {
  readonly scanId: string;
  readonly bugId: string;
  readonly request: ScanRequest;
  readonly workspaceDir: string;
  readonly reproduction: ReproductionEvidence;
  readonly goodCommit: string;
  readonly badCommit: string;
  readonly historyProvider: GitHistoryProvider;
  readonly switcher: WorkspaceSnapshotSwitcher;
  readonly maxSteps?: number;
}

/**
 * Bounded isolated Git bisect using an immutable reproduction test.
 * Never alters commit history; classifies untestable commits separately as skippedCommits.
 */
export class BoundedGitBisector {
  readonly #sandbox: ExecutionSandbox;
  readonly #artifacts: ArtifactStore;

  constructor(sandbox: ExecutionSandbox, artifacts: ArtifactStore) {
    this.#sandbox = sandbox;
    this.#artifacts = artifacts;
  }

  async bisect(input: BisectInput): Promise<BisectResult> {
    if (input.goodCommit === input.badCommit) {
      return BisectResultSchema.parse({
        status: 'inconclusive',
        reason: 'Good and bad commits are identical',
        skippedCommits: [],
      });
    }
    if (input.badCommit !== input.request.repository.baseCommit) {
      return BisectResultSchema.parse({
        status: 'inconclusive',
        reason: 'Bad commit does not match pinned repository baseCommit',
        skippedCommits: [],
      });
    }

    const commits = await input.historyProvider.listLinearCommits(
      input.workspaceDir,
      input.goodCommit,
      input.badCommit,
    );
    if (commits.length < 2) {
      return BisectResultSchema.parse({
        status: 'inconclusive',
        reason: 'Insufficient commit history between good and bad commits',
        skippedCommits: [],
      });
    }

    this.#artifacts.readBytes(input.reproduction.test);
    const hostTestPath = this.#artifacts.resolvePath(
      input.reproduction.test.path,
    );
    const containerTestPath = '/repro/reproduction.test.mjs';
    const digest = input.reproduction.test.sha256;
    const maxSteps = Math.min(input.maxSteps ?? 16, 32);
    const skippedCommits: string[] = [];

    const testCommit = async (
      commit: string,
      stepLabel: string,
    ): Promise<'passed' | 'failed' | 'error'> => {
      await input.switcher.checkoutRevision(input.workspaceDir, commit);
      const run = await this.#sandbox.run({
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
        `${input.scanId}/${input.bugId}/bisect-${stepLabel}-${commit.slice(0, 8)}.txt`,
        `${run.stdout}\n${run.stderr}`.trim() || '(no output)',
        'text/plain',
      );
      return classifyTestExecution({
        commit,
        testSha256: digest,
        run,
        outputArtifact: outArtifact,
      }).outcome;
    };

    const goodOutcome = await testCommit(input.goodCommit, 'good');
    if (goodOutcome !== 'passed') {
      return BisectResultSchema.parse({
        status: 'inconclusive',
        reason: `Verified good commit did not pass reproduction (outcome=${goodOutcome})`,
        skippedCommits: goodOutcome === 'error' ? [input.goodCommit] : [],
      });
    }

    const badOutcome = await testCommit(input.badCommit, 'bad');
    if (badOutcome !== 'failed') {
      return BisectResultSchema.parse({
        status: 'inconclusive',
        reason: `Verified bad commit did not fail with an assertion (outcome=${badOutcome})`,
        skippedCommits: badOutcome === 'error' ? [input.badCommit] : [],
      });
    }

    let low = 0; // known good
    let high = commits.length - 1; // known bad
    let steps = 0;

    while (high - low > 1 && steps < maxSteps) {
      let mid = Math.floor((low + high) / 2);
      // Skip known-error commits outward within the remaining interval
      let probed = false;
      for (let offset = 0; offset <= high - low - 2; offset++) {
        const candidateIndex =
          mid + (offset % 2 === 0 ? offset / 2 : -Math.ceil(offset / 2));
        if (candidateIndex <= low || candidateIndex >= high) continue;
        const candidateCommit = commits[candidateIndex];
        if (!candidateCommit || skippedCommits.includes(candidateCommit)) {
          continue;
        }
        steps++;
        const outcome = await testCommit(
          candidateCommit,
          `step-${String(steps)}`,
        );
        if (outcome === 'error') {
          skippedCommits.push(candidateCommit);
          if (steps >= maxSteps) break;
          continue;
        }
        if (outcome === 'passed') {
          low = candidateIndex;
        } else {
          high = candidateIndex;
        }
        mid = candidateIndex;
        probed = true;
        break;
      }
      if (!probed) {
        return BisectResultSchema.parse({
          status: 'inconclusive',
          reason: 'All candidate intermediate commits were untestable',
          skippedCommits,
        });
      }
    }

    if (high - low > 1) {
      return BisectResultSchema.parse({
        status: 'inconclusive',
        reason: `Bisect exceeded bounded step limit (${String(maxSteps)})`,
        skippedCommits,
      });
    }

    const culpritCommit = commits[high];
    if (!culpritCommit) {
      return BisectResultSchema.parse({
        status: 'inconclusive',
        reason: 'Could not resolve culprit commit index',
        skippedCommits,
      });
    }

    return BisectResultSchema.parse({
      status: 'identified',
      goodCommit: input.goodCommit,
      badCommit: input.badCommit,
      culpritCommit,
      reproductionTestSha256: digest,
    });
  }
}
