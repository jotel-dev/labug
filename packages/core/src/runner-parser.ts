import { TestExecutionSchema } from '@labug/shared/v1';
import type { z } from 'zod';
import type { Artifact } from './artifacts.js';
import type { SandboxRunOutput } from './sandbox.js';

export type TestExecution = z.infer<typeof TestExecutionSchema>;

const RUNNER_ERROR_PATTERNS = [
  /ERR_MODULE_NOT_FOUND/,
  /Cannot find (module|package)/i,
  /SyntaxError:/,
  /ECONNREFUSED/,
  /ETIMEDOUT/,
  /ENOENT:/,
];

const ASSERTION_FAILURE_PATTERNS = [
  /AssertionError/,
  /ERR_ASSERTION/,
  /expect\(.+\)\.(toBe|toEqual|toContain|toHaveText|toBeVisible)/,
  /not ok \d+/,
  /# fail [1-9]\d*/,
  /failing test:/i,
];

/** Classify sandbox command output into assertion failure, runner error, or pass. */
export function classifyTestExecution(input: {
  readonly commit: string;
  readonly testSha256: string;
  readonly run: SandboxRunOutput;
  readonly outputArtifact: Artifact;
}): TestExecution {
  const combined = `${input.run.stdout}\n${input.run.stderr}`;
  if (input.run.timedOut || input.run.exitCode === null) {
    return TestExecutionSchema.parse({
      commit: input.commit,
      testSha256: input.testSha256,
      outcome: 'error',
      exitCode: input.run.exitCode ?? 124,
      assertionFailures: 0,
      durationMs: Math.min(input.run.durationMs, 600_000),
      output: input.outputArtifact,
    });
  }

  if (input.run.exitCode === 0) {
    return TestExecutionSchema.parse({
      commit: input.commit,
      testSha256: input.testSha256,
      outcome: 'passed',
      exitCode: 0,
      assertionFailures: 0,
      durationMs: Math.min(input.run.durationMs, 600_000),
      output: input.outputArtifact,
    });
  }

  const failSummaryMatch = combined.match(/^# fail (\d+)/m);
  const explicitFailCount = failSummaryMatch?.[1]
    ? Number.parseInt(failSummaryMatch[1], 10)
    : 0;

  const hasRunnerError = RUNNER_ERROR_PATTERNS.some((pattern) =>
    pattern.test(combined),
  );
  const hasAssertionSignal =
    explicitFailCount > 0 ||
    ASSERTION_FAILURE_PATTERNS.some((pattern) => pattern.test(combined));

  if (hasRunnerError && !hasAssertionSignal) {
    return TestExecutionSchema.parse({
      commit: input.commit,
      testSha256: input.testSha256,
      outcome: 'error',
      exitCode: Math.min(Math.max(input.run.exitCode, 1), 255),
      assertionFailures: 0,
      durationMs: Math.min(input.run.durationMs, 600_000),
      output: input.outputArtifact,
    });
  }

  if (hasAssertionSignal) {
    return TestExecutionSchema.parse({
      commit: input.commit,
      testSha256: input.testSha256,
      outcome: 'failed',
      exitCode: Math.min(Math.max(input.run.exitCode, 1), 255),
      assertionFailures: Math.max(explicitFailCount, 1),
      durationMs: Math.min(input.run.durationMs, 600_000),
      output: input.outputArtifact,
    });
  }

  return TestExecutionSchema.parse({
    commit: input.commit,
    testSha256: input.testSha256,
    outcome: 'error',
    exitCode: Math.min(Math.max(input.run.exitCode, 1), 255),
    assertionFailures: 0,
    durationMs: Math.min(input.run.durationMs, 600_000),
    output: input.outputArtifact,
  });
}
