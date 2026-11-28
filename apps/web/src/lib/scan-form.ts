import { ScanRequestSchema, SCHEMA_VERSION } from '@labug/shared/v1';
export type ScanFields = {
  target: string;
  repository: string;
  commit: string;
  actor: string;
  seed: string;
  localException: boolean;
  maxActions: string;
  maxDurationMs: string;
  maxRetries: string;
  memoryMiB: string;
  cpuMillis: string;
  maxFuzzCases: string;
  maxEvidenceBytes: string;
};
export const emptyScanFields: ScanFields = {
  target: '',
  repository: '',
  commit: '',
  actor: '',
  seed: '0000000000000001',
  localException: false,
  maxActions: '20',
  maxDurationMs: '30000',
  maxRetries: '1',
  memoryMiB: '512',
  cpuMillis: '30000',
  maxFuzzCases: '10',
  maxEvidenceBytes: '1048576',
};
export function scanRequest(
  fields: ScanFields,
  authorized: boolean,
  now = new Date(),
) {
  let origin = '';
  let targetUrl = fields.target;
  try {
    const url = new URL(fields.target);
    origin = url.origin;
    targetUrl = url.href;
  } catch {
    /* Shared schema reports an invalid URL. */
  }
  return ScanRequestSchema.safeParse({
    schemaVersion: SCHEMA_VERSION,
    targetUrl,
    repository: { url: fields.repository, baseCommit: fields.commit },
    authorization: {
      confirmed: authorized,
      actorId: fields.actor,
      grantedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 15 * 60_000).toISOString(),
      allowedOrigins: [origin],
      localDemoOrigin: fields.localException ? 'http://127.0.0.1:3001' : null,
    },
    limits: {
      maxActions: Number(fields.maxActions),
      maxDurationMs: Number(fields.maxDurationMs),
      maxRetries: Number(fields.maxRetries),
      memoryMiB: Number(fields.memoryMiB),
      cpuMillis: Number(fields.cpuMillis),
      maxFuzzCases: Number(fields.maxFuzzCases),
      maxEvidenceBytes: Number(fields.maxEvidenceBytes),
    },
    seed: fields.seed,
  });
}
