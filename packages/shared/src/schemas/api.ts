import { z } from 'zod';
import {
  CountSchema,
  ErrorDetailSchema,
  IdentifierSchema,
  ScanIdSchema,
  VersionSchema,
} from './primitives.js';
import { BugReportSchema, ScanEventSchema, ScanJobSchema } from './jobs.js';
import {
  AttestableManifestSchema,
  DetachedSignatureSchema,
  EvidenceManifestSchema,
  ProofReceiptSchema,
} from './evidence.js';

export const ApiErrorSchema = z.strictObject({
  schemaVersion: VersionSchema,
  requestId: IdentifierSchema,
  error: ErrorDetailSchema.extend({
    details: z
      .array(
        z.strictObject({ path: z.string().max(240), code: z.string().max(80) }),
      )
      .max(100),
  }),
});
export const ScanEventsResponseSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    scanId: ScanIdSchema,
    after: CountSchema,
    items: z.array(ScanEventSchema).max(200),
    nextAfter: CountSchema,
    terminal: z.boolean(),
  })
  .refine((value) => {
    let previous = value.after;
    for (const event of value.items) {
      if (event.scanId !== value.scanId || event.sequence !== previous + 1)
        return false;
      previous = event.sequence;
    }
    return value.nextAfter === previous;
  }, 'Events must be contiguous, ordered, and belong to the requested scan');
export const ScanListResponseSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    items: z.array(ScanJobSchema).max(100),
  })
  .refine(
    (value) =>
      new Set(value.items.map((scan) => scan.id)).size === value.items.length,
  );
export const BugListResponseSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    scanId: ScanIdSchema,
    items: z.array(BugReportSchema).max(200),
  })
  .refine(
    (value) =>
      value.items.every((bug) => bug.scanId === value.scanId) &&
      new Set(value.items.map((bug) => bug.id)).size === value.items.length,
  );
export const ProofBundleSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    manifest: EvidenceManifestSchema,
    receipt: ProofReceiptSchema,
    signature: DetachedSignatureSchema.nullable(),
  })
  .superRefine((value, context) => {
    const fail = (message: string) =>
      context.addIssue({ code: 'custom', message });
    if (value.manifest.kind !== value.receipt.manifestKind)
      fail('Receipt and manifest classifications differ');
    if (
      value.signature !== null &&
      (value.signature.signedHash !== value.receipt.proofId ||
        value.signature.publicKeyHex !== value.manifest.agent.publicKeyHex)
    )
      fail('Signature identity mismatch');
    if (value.receipt.kind === 'stellar-testnet') {
      if (!AttestableManifestSchema.safeParse(value.manifest).success)
        fail('Manifest is not eligible for attestation');
      if (
        value.signature === null ||
        value.signature.signatureHex !== value.receipt.signature.signatureHex ||
        value.signature.publicKeyHex !== value.receipt.signature.publicKeyHex
      )
        fail('On-chain receipt requires its detached signature');
    }
  });
const AvailabilitySchema = z.enum(['ready', 'unavailable']);
export const HealthResponseSchema = z
  .strictObject({
    schemaVersion: VersionSchema,
    status: z.enum(['ok', 'degraded']),
    components: z.strictObject({
      engine: AvailabilitySchema,
      browser: AvailabilitySchema,
      stellar: AvailabilitySchema,
    }),
  })
  .refine(
    (value) =>
      value.status !== 'ok' ||
      Object.values(value.components).every((status) => status === 'ready'),
  );
