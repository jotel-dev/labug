import { z } from 'zod';
import {
  BugIdSchema,
  CountSchema,
  ErrorDetailSchema,
  FixIdSchema,
  GitCommitSchema,
  HttpUrlSchema,
  IdentifierSchema,
  MessageSchema,
  OriginSchema,
  RepositoryUrlSchema,
  ScanIdSchema,
  SeedSchema,
  Sha256Schema,
  TimestampSchema,
  VersionSchema,
} from './primitives.js';
import { ReproductionEvidenceSchema } from './evidence.js';

export const ScanStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
]);
export const PhaseSchema = z.enum([
  'authorization',
  'exploration',
  'reproduction',
  'patching',
  'validation',
  'sabotage',
  'bisect',
  'fuzz',
  'evidence',
  'attestation',
]);
export const ScanRequestSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    targetUrl: HttpUrlSchema,
    repository: z.strictObject({
      url: RepositoryUrlSchema,
      baseCommit: GitCommitSchema,
    }),
    authorization: z.strictObject({
      confirmed: z.literal(true),
      actorId: IdentifierSchema,
      grantedAt: TimestampSchema,
      expiresAt: TimestampSchema,
      allowedOrigins: z.array(OriginSchema).min(1).max(8),
      localDemoOrigin: z.literal('http://127.0.0.1:3001').nullable(),
    }),
    limits: z.strictObject({
      maxDurationMs: CountSchema.min(1000).max(600_000),
      maxActions: CountSchema.min(1).max(200),
      maxRetries: CountSchema.max(2),
      memoryMiB: CountSchema.min(128).max(1024),
      cpuMillis: CountSchema.min(1000).max(600_000),
      maxFuzzCases: CountSchema.min(1).max(1000),
      maxEvidenceBytes: CountSchema.min(1).max(52_428_800),
    }),
    seed: SeedSchema,
  })
  .superRefine((value, context) => {
    const fail = (message: string) =>
      context.addIssue({ code: 'custom', message });
    let target: URL;
    try {
      target = new URL(value.targetUrl);
    } catch {
      return;
    }
    if (!value.authorization.allowedOrigins.includes(target.origin))
      fail('Target origin is outside authorization');
    if (
      new Set(value.authorization.allowedOrigins).size !==
      value.authorization.allowedOrigins.length
    )
      fail('Duplicate authorized origins');
    if (
      Date.parse(value.authorization.grantedAt) >=
      Date.parse(value.authorization.expiresAt)
    )
      fail('Authorization interval is invalid');
    for (const origin of value.authorization.allowedOrigins) {
      let host: string;
      try {
        host = new URL(origin).hostname;
      } catch {
        continue;
      }
      const privateLiteral =
        /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
        host.startsWith('[') ||
        host === 'localhost' ||
        /\.(localhost|local|internal)$/.test(host);
      if (
        privateLiteral &&
        !(
          origin === 'http://127.0.0.1:3001' &&
          value.authorization.localDemoOrigin === origin
        )
      )
        fail(
          'Literal or internal hosts require the exact local demo exception',
        );
    }
    if (
      value.authorization.localDemoOrigin !== null &&
      !value.authorization.allowedOrigins.includes(
        value.authorization.localDemoOrigin,
      )
    )
      fail('Local exception must also be explicitly authorized');
  });
const lifecycle = {
  status: ScanStatusSchema,
  createdAt: TimestampSchema,
  startedAt: TimestampSchema.nullable(),
  finishedAt: TimestampSchema.nullable(),
  error: ErrorDetailSchema.nullable(),
};
type Lifecycle = {
  status: z.infer<typeof ScanStatusSchema>;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: unknown;
};
function validLifecycle(job: Lifecycle): boolean {
  if (job.startedAt !== null && job.startedAt < job.createdAt) return false;
  if (
    job.finishedAt !== null &&
    job.finishedAt < (job.startedAt ?? job.createdAt)
  )
    return false;
  if (job.status === 'queued')
    return (
      job.startedAt === null && job.finishedAt === null && job.error === null
    );
  if (job.status === 'running')
    return (
      job.startedAt !== null && job.finishedAt === null && job.error === null
    );
  if (
    job.finishedAt === null ||
    (job.status === 'completed' && job.startedAt === null)
  )
    return false;
  return job.status === 'failed' ? job.error !== null : job.error === null;
}
export const ScanJobSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    id: ScanIdSchema,
    request: ScanRequestSchema,
    ...lifecycle,
    phase: PhaseSchema,
    bugCount: CountSchema,
    confirmedBugCount: CountSchema,
  })
  .refine(
    (job) => validLifecycle(job) && job.confirmedBugCount <= job.bugCount,
  );
export const FixRequestSchema = z.strictObject({
  schemaVersion: VersionSchema,
  baseCommit: GitCommitSchema,
  reproductionTestSha256: Sha256Schema,
});
export const FixJobSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    id: FixIdSchema,
    scanId: ScanIdSchema,
    bugId: BugIdSchema,
    ...lifecycle,
  })
  .refine(validLifecycle);
const eventBase = {
  schemaVersion: VersionSchema,
  scanId: ScanIdSchema,
  sequence: CountSchema.min(1),
  occurredAt: TimestampSchema,
};
export const ScanEventSchema = z.discriminatedUnion('type', [
  z.strictObject({
    ...eventBase,
    type: z.literal('scan.status'),
    data: z.strictObject({
      previous: ScanStatusSchema.nullable(),
      status: ScanStatusSchema,
      error: ErrorDetailSchema.nullable(),
    }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal('phase.changed'),
    data: z.strictObject({ phase: PhaseSchema }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal('bug.reported'),
    data: z.strictObject({
      bugId: BugIdSchema,
      status: z.enum(['suspected', 'confirmed']),
    }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal('fix.status'),
    data: z.strictObject({ fixId: FixIdSchema, status: ScanStatusSchema }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal('log'),
    data: z.strictObject({
      level: z.enum(['info', 'warning', 'error']),
      message: MessageSchema,
    }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal('proof.ready'),
    data: z.strictObject({ proofId: Sha256Schema }),
  }),
]);
const bugBase = {
  schemaVersion: VersionSchema,
  id: BugIdSchema,
  scanId: ScanIdSchema,
  title: z.string().min(1).max(200),
  severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
  impact: MessageSchema,
  discoveredAt: TimestampSchema,
};
export const BugReportSchema = z.discriminatedUnion('status', [
  z.strictObject({
    ...bugBase,
    status: z.literal('suspected'),
    reproduction: z.null(),
  }),
  z.strictObject({
    ...bugBase,
    status: z.literal('confirmed'),
    reproduction: ReproductionEvidenceSchema,
  }),
]);
