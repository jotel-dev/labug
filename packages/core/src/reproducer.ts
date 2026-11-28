import {
  BugReportSchema,
  ReproductionEvidenceSchema,
  SCHEMA_VERSION,
  type BugReport,
  type EvidenceKindSchema,
  type ReproductionEvidence,
  type ScanRequest,
} from '@labug/shared/v1';
import type { z } from 'zod';
import type { AiProvider } from './ai.js';
import type { ArtifactStore } from './artifacts.js';
import { nowTimestamp } from './ids.js';
import { classifyTestExecution } from './runner-parser.js';
import type { ExecutionSandbox } from './sandbox.js';

export type EvidenceKind = z.infer<typeof EvidenceKindSchema>;

export interface ReproductionInput {
  readonly scanId: string;
  readonly bug: BugReport;
  readonly request: ScanRequest;
  readonly workspaceDir: string;
  readonly steps: readonly string[];
  readonly observedError: string;
  readonly screenshotPng?: Uint8Array | null;
  readonly evidenceKind?: EvidenceKind;
}

export interface ConfirmedBugResult {
  readonly bug: Extract<BugReport, { status: 'confirmed' }>;
  readonly reproduction: ReproductionEvidence;
}

/** Generates immutable reproduction tests and confirms bugs only upon a real baseline assertion failure. */
export class ImmutableReproducer {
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

  async reproduceAndConfirm(
    input: ReproductionInput,
  ): Promise<ConfirmedBugResult | null> {
    const proposal = await this.#ai.proposeReproduction({
      bugTitle: input.bug.title,
      targetUrl: input.request.targetUrl,
      steps: input.steps,
      observedError: input.observedError,
    });

    const testBundlePath = `${input.scanId}/${input.bug.id}/reproduction.test.mjs`;
    const testArtifact = this.#artifacts.writeText(
      testBundlePath,
      proposal.testSource,
      'text/x-typescript',
      { redact: false },
    );
    const hostTestPath = this.#artifacts.resolvePath(testBundlePath);

    let screenshotArtifact = null;
    if (input.screenshotPng && input.screenshotPng.byteLength > 0) {
      screenshotArtifact = this.#artifacts.writeBytes(
        `${input.scanId}/${input.bug.id}/baseline.png`,
        input.screenshotPng,
        'image/png',
      );
    }

    const containerTestPath = '/repro/reproduction.test.mjs';
    const runOutput = await this.#sandbox.run({
      workspaceDir: input.workspaceDir,
      template: 'node-test',
      args: [containerTestPath],
      immutableMount: {
        hostFilePath: hostTestPath,
        expectedSha256: testArtifact.sha256,
        containerTargetPath: containerTestPath,
      },
      limits: {
        memoryMiB: input.request.limits.memoryMiB,
        timeoutMs: Math.min(input.request.limits.maxDurationMs, 30_000),
      },
    });

    const outputArtifact = this.#artifacts.writeText(
      `${input.scanId}/${input.bug.id}/baseline-output.txt`,
      `${runOutput.stdout}\n${runOutput.stderr}`.trim() || '(no output)',
      'text/plain',
    );

    const baseline = classifyTestExecution({
      commit: input.request.repository.baseCommit,
      testSha256: testArtifact.sha256,
      run: runOutput,
      outputArtifact,
    });

    // Only a genuine assertion failure (not runner error or pass) confirms a bug.
    if (baseline.outcome !== 'failed') {
      return null;
    }

    const reproduction = ReproductionEvidenceSchema.parse({
      kind: input.evidenceKind ?? 'local',
      test: testArtifact,
      steps:
        input.steps.length > 0 ? [...input.steps] : ['Execute reproduction'],
      screenshot: screenshotArtifact,
      baseline,
    });

    const confirmed = BugReportSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id: input.bug.id,
      scanId: input.scanId,
      title: input.bug.title,
      severity: input.bug.severity,
      impact: input.bug.impact,
      discoveredAt: input.bug.discoveredAt ?? nowTimestamp(),
      status: 'confirmed',
      reproduction,
    }) as Extract<BugReport, { status: 'confirmed' }>;

    return { bug: confirmed, reproduction };
  }
}
