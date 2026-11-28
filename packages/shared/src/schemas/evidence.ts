import { z } from 'zod';
import { TESTNET_PASSPHRASE } from '../version.js';
import {
  ArtifactSchema,
  BugIdSchema,
  CountSchema,
  EvidenceKindSchema,
  GitCommitSchema,
  IdentifierSchema,
  MessageSchema,
  RealEvidenceKindSchema,
  RepositoryUrlSchema,
  SafePathSchema,
  ScanIdSchema,
  SeedSchema,
  Sha256Schema,
  TimestampSchema,
  VersionSchema,
} from './primitives.js';

export const TestExecutionSchema = z
  .strictObject({
    commit: GitCommitSchema,
    testSha256: Sha256Schema,
    outcome: z.enum(['passed', 'failed', 'error']),
    exitCode: z.number().int().min(0).max(255).nullable(),
    assertionFailures: CountSchema,
    durationMs: CountSchema.max(600_000),
    output: ArtifactSchema,
  })
  .refine((run) => {
    if (run.outcome === 'passed')
      return run.exitCode === 0 && run.assertionFailures === 0;
    if (run.outcome === 'failed')
      return (
        run.exitCode !== null && run.exitCode > 0 && run.assertionFailures > 0
      );
    return run.exitCode !== 0 && run.assertionFailures === 0;
  }, 'Assertion failures, runner errors and successful exits must be distinguished');
const PassedRunSchema = TestExecutionSchema.refine(
  (run) => run.outcome === 'passed',
);
const FailedRunSchema = TestExecutionSchema.refine(
  (run) => run.outcome === 'failed',
);
export const ReproductionEvidenceSchema = z
  .strictObject({
    kind: EvidenceKindSchema,
    test: ArtifactSchema,
    steps: z.array(MessageSchema).min(1).max(100),
    screenshot: ArtifactSchema.nullable(),
    baseline: FailedRunSchema,
  })
  .refine(
    (value) => value.test.sha256 === value.baseline.testSha256,
    'The baseline must execute the immutable reproduction artifact',
  );
export const PatchArtifactSchema = z
  .strictObject({
    baseCommit: GitCommitSchema,
    patchCommit: GitCommitSchema,
    diff: ArtifactSchema,
    changedPaths: z.array(SafePathSchema).min(1).max(50),
    reproductionTestSha256: Sha256Schema,
  })
  .refine(
    (value) =>
      value.baseCommit !== value.patchCommit &&
      new Set(value.changedPaths).size === value.changedPaths.length,
  );
const NotRunSchema = z.strictObject({
  status: z.literal('not-run'),
  reason: MessageSchema,
});
export const ValidationResultSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('passed'),
    reproduction: PassedRunSchema,
    regressions: z.array(PassedRunSchema).min(1).max(1000),
  }),
  z
    .strictObject({
      status: z.literal('failed'),
      reproduction: TestExecutionSchema,
      regressions: z.array(TestExecutionSchema).max(1000),
    })
    .refine(
      (value) =>
        value.reproduction.outcome !== 'passed' ||
        value.regressions.some((run) => run.outcome !== 'passed'),
    ),
  NotRunSchema,
]);
export const SabotageResultSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('passed'),
    removed: FailedRunSchema,
    restored: PassedRunSchema,
  }),
  z
    .strictObject({
      status: z.literal('failed'),
      removed: TestExecutionSchema,
      restored: TestExecutionSchema,
    })
    .refine(
      (value) =>
        value.removed.outcome !== 'failed' ||
        value.restored.outcome !== 'passed',
    ),
  NotRunSchema,
]);
export const BisectResultSchema = z.discriminatedUnion('status', [
  z
    .strictObject({
      status: z.literal('identified'),
      goodCommit: GitCommitSchema,
      badCommit: GitCommitSchema,
      culpritCommit: GitCommitSchema,
      reproductionTestSha256: Sha256Schema,
    })
    .refine((value) => value.goodCommit !== value.badCommit),
  z.strictObject({
    status: z.literal('inconclusive'),
    reason: MessageSchema,
    skippedCommits: z.array(GitCommitSchema).max(1000),
  }),
  NotRunSchema,
]);
const fuzzFields = {
  seed: SeedSchema,
  casesExecuted: CountSchema.min(1).max(1000),
  durationMs: CountSchema.max(600_000),
  output: ArtifactSchema,
};
export const FuzzResultSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('passed'),
    ...fuzzFields,
    failures: z.literal(0),
  }),
  z
    .strictObject({
      status: z.literal('failed'),
      ...fuzzFields,
      failures: CountSchema.min(1),
    })
    .refine((value) => value.failures <= value.casesExecuted),
  NotRunSchema,
]);
const StroopsSchema = z
  .string()
  .max(19)
  .regex(/^(0|[1-9][0-9]*)$/)
  .refine(
    (value) =>
      value.length <= 19 &&
      /^(0|[1-9][0-9]*)$/.test(value) &&
      BigInt(value) <= 9_223_372_036_854_775_807n,
  );
export const StellarAccountSchema = z.string().regex(/^G[A-Z2-7]{55}$/);
export const ContractIdSchema = z.string().regex(/^C[A-Z2-7]{55}$/);
export const StellarTransactionEvidenceSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('simulated'),
    label: z.literal('fixture'),
    requestId: IdentifierSchema,
    outcome: z.enum(['simulated-success', 'simulated-failure']),
    message: MessageSchema,
  }),
  z.strictObject({
    kind: z.literal('local'),
    outcome: z.literal('not-submitted'),
    reason: MessageSchema,
  }),
  z.strictObject({
    kind: z.literal('stellar-testnet'),
    networkPassphrase: z.literal(TESTNET_PASSPHRASE),
    transactionHash: Sha256Schema,
    ledger: CountSchema.min(1),
    observedAt: TimestampSchema,
    sourceAccount: StellarAccountSchema,
    balanceBeforeStroops: StroopsSchema,
    balanceAfterStroops: StroopsSchema,
    horizonOutcome: z.enum(['succeeded', 'failed']),
    uiOutcome: z.enum(['success', 'failure', 'pending']),
    horizonResponse: ArtifactSchema,
  }),
]);
export const EvidenceManifestSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    kind: EvidenceKindSchema,
    scanId: ScanIdSchema,
    bugId: BugIdSchema,
    createdAt: TimestampSchema,
    repository: z.strictObject({
      url: RepositoryUrlSchema,
      baseCommit: GitCommitSchema,
    }),
    agent: z.strictObject({
      id: IdentifierSchema,
      buildCommit: GitCommitSchema,
      publicKeyHex: Sha256Schema.nullable(),
    }),
    reproduction: ReproductionEvidenceSchema,
    patch: PatchArtifactSchema,
    validation: ValidationResultSchema,
    sabotage: SabotageResultSchema,
    bisect: BisectResultSchema,
    fuzz: FuzzResultSchema,
    stellarTransactions: z.array(StellarTransactionEvidenceSchema).max(100),
  })
  .superRefine((value, context) => {
    const fail = (message: string) =>
      context.addIssue({ code: 'custom', message });
    const digest = value.reproduction.test.sha256;
    const base = value.repository.baseCommit;
    if (value.reproduction.kind !== value.kind)
      fail('Reproduction and manifest evidence kinds differ');
    if (
      value.kind === 'simulated' &&
      value.stellarTransactions.some((item) => item.kind !== 'simulated')
    )
      fail('Simulated evidence cannot contain genuine observations');
    if (
      value.kind === 'local' &&
      value.stellarTransactions.some((item) => item.kind !== 'local')
    )
      fail('Local evidence cannot claim simulated or on-chain transactions');
    if (
      value.kind === 'stellar-testnet' &&
      (!value.stellarTransactions.some(
        (item) => item.kind === 'stellar-testnet',
      ) ||
        value.stellarTransactions.some((item) => item.kind === 'simulated'))
    )
      fail(
        'Testnet evidence requires genuine observations and forbids simulations',
      );
    if (
      value.reproduction.baseline.commit !== base ||
      value.patch.baseCommit !== base
    )
      fail('Baseline commit mismatch');
    if (
      value.patch.reproductionTestSha256 !== digest ||
      value.patch.changedPaths.includes(value.reproduction.test.path)
    )
      fail('Patch must preserve the immutable reproduction');
    if (value.validation.status !== 'not-run') {
      if (
        value.validation.reproduction.testSha256 !== digest ||
        value.validation.reproduction.commit !== value.patch.patchCommit
      )
        fail('Patched reproduction identity mismatch');
      if (
        value.validation.regressions.some(
          (run) => run.commit !== value.patch.patchCommit,
        )
      )
        fail('Regressions must run against the patched commit');
    }
    if (value.sabotage.status !== 'not-run') {
      if (
        value.sabotage.removed.testSha256 !== digest ||
        value.sabotage.restored.testSha256 !== digest
      )
        fail('Sabotage must execute the same immutable test');
      if (
        value.sabotage.removed.commit !== base ||
        value.sabotage.restored.commit !== value.patch.patchCommit
      )
        fail('Sabotage commit mismatch');
    }
    if (
      value.bisect.status === 'identified' &&
      (value.bisect.reproductionTestSha256 !== digest ||
        value.bisect.badCommit !== base)
    )
      fail('Bisect must use the original failing commit and immutable test');
  });
export const AttestableManifestSchema = EvidenceManifestSchema.refine(
  (value) =>
    value.kind !== 'simulated' &&
    value.agent.publicKeyHex !== null &&
    value.validation.status === 'passed' &&
    value.sabotage.status === 'passed' &&
    value.bisect.status === 'identified' &&
    value.fuzz.status === 'passed',
  'Attestation requires real evidence and complete successful validation',
);
export const DetachedSignatureSchema = z.strictObject({
  algorithm: z.literal('ed25519'),
  publicKeyHex: Sha256Schema,
  signatureHex: z.string().regex(/^[0-9a-f]{128}$/),
  signedHash: Sha256Schema,
});
export const ProofReceiptSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    schemaVersion: VersionSchema,
    kind: z.literal('simulated'),
    manifestKind: z.literal('simulated'),
    proofId: Sha256Schema,
    label: z.literal('fixture'),
  }),
  z.strictObject({
    schemaVersion: VersionSchema,
    kind: z.literal('unregistered'),
    manifestKind: RealEvidenceKindSchema,
    proofId: Sha256Schema,
    reason: MessageSchema,
  }),
  z
    .strictObject({
      schemaVersion: VersionSchema,
      kind: z.literal('stellar-testnet'),
      manifestKind: RealEvidenceKindSchema,
      proofId: Sha256Schema,
      recordId: Sha256Schema,
      transactionHash: Sha256Schema,
      contractId: ContractIdSchema,
      networkPassphrase: z.literal(TESTNET_PASSPHRASE),
      ledger: CountSchema.min(1),
      registeredAt: TimestampSchema,
      agentAccount: StellarAccountSchema,
      signature: DetachedSignatureSchema,
    })
    .refine(
      (value) =>
        value.proofId === value.recordId &&
        value.signature.signedHash === value.proofId,
    ),
]);
export const VerificationResultSchema = z.discriminatedUnion('status', [
  z.strictObject({
    schemaVersion: VersionSchema,
    status: z.literal('integrity-verified'),
    kind: z.literal('stellar-testnet'),
    manifestKind: RealEvidenceKindSchema,
    proofId: Sha256Schema,
    transactionHash: Sha256Schema,
    manifestHash: z.literal('match'),
    signature: z.literal('valid'),
    registry: z.literal('match'),
    replay: z.enum(['passed', 'failed', 'not-run']),
    correctness: z.literal('not-established'),
  }),
  z.strictObject({
    schemaVersion: VersionSchema,
    status: z.literal('unverified'),
    kind: RealEvidenceKindSchema,
    proofId: Sha256Schema.nullable(),
    reason: MessageSchema,
    correctness: z.literal('not-established'),
  }),
  z.strictObject({
    schemaVersion: VersionSchema,
    status: z.literal('fixture-only'),
    kind: z.literal('simulated'),
    proofId: Sha256Schema,
    manifestHash: z.enum(['match', 'mismatch', 'not-checked']),
    registry: z.literal('not-applicable'),
    correctness: z.literal('not-established'),
  }),
]);
