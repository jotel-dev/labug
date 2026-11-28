import {
  BugIdSchema,
  BugListResponseSchema,
  BugReportSchema,
  CountSchema,
  FixJobSchema,
  FixRequestSchema,
  HealthResponseSchema,
  HttpUrlSchema,
  ProofBundleSchema,
  ScanEventsResponseSchema,
  ScanIdSchema,
  ScanJobSchema,
  ScanRequestSchema,
  Sha256Schema,
  VerificationResultSchema,
  type LabugApiClient,
  type ProofBundle,
  type VerificationResult,
} from '@labug/shared/v1';

/** A local draft is incomplete: it is never a ScanRequest or permission grant. */
export function parseDraftTarget(input: string): string {
  return HttpUrlSchema.parse(new URL(input).href);
}

/** Inject Member 3's transport later. This boundary performs no fetch or persistence. */
export function validatedApiClient(transport: LabugApiClient): LabugApiClient {
  return {
    async createScan(request, key) {
      return ScanJobSchema.parse(
        await transport.createScan(ScanRequestSchema.parse(request), key),
      );
    },
    async getScan(id) {
      const job = ScanJobSchema.parse(
        await transport.getScan(ScanIdSchema.parse(id)),
      );
      if (job.id !== id) throw new Error('Scan response identity mismatch');
      return job;
    },
    async getEvents(id, after) {
      const events = ScanEventsResponseSchema.parse(
        await transport.getEvents(
          ScanIdSchema.parse(id),
          CountSchema.parse(after),
        ),
      );
      if (events.scanId !== id || events.after !== after)
        throw new Error('Event response identity or cursor mismatch');
      return events;
    },
    async getBugs(id) {
      const bugs = BugListResponseSchema.parse(
        await transport.getBugs(ScanIdSchema.parse(id)),
      );
      if (bugs.scanId !== id)
        throw new Error('Bug list response identity mismatch');
      return bugs;
    },
    async getBug(id) {
      const bug = BugReportSchema.parse(
        await transport.getBug(BugIdSchema.parse(id)),
      );
      if (bug.id !== id) throw new Error('Bug response identity mismatch');
      return bug;
    },
    async fixBug(id, request, key) {
      const job = FixJobSchema.parse(
        await transport.fixBug(
          BugIdSchema.parse(id),
          FixRequestSchema.parse(request),
          key,
        ),
      );
      if (job.bugId !== id) throw new Error('Fix response identity mismatch');
      return job;
    },
    async getProof(id) {
      const bundle = ProofBundleSchema.parse(
        await transport.getProof(Sha256Schema.parse(id)),
      );
      if (bundle.receipt.proofId !== id)
        throw new Error('Proof response identity mismatch');
      return bundle;
    },
    async verifyTransaction(hash) {
      const result = VerificationResultSchema.parse(
        await transport.verifyTransaction(Sha256Schema.parse(hash)),
      );
      if (
        result.status === 'integrity-verified' &&
        result.transactionHash !== hash
      )
        throw new Error('Verification response transaction mismatch');
      return result;
    },
    async health() {
      return HealthResponseSchema.parse(await transport.health());
    },
  };
}

/** Classification, not cryptographic verification. Never upgrades a fixture's claims. */
export function evidenceLabel(
  value: ProofBundle['manifest'] | VerificationResult,
): string {
  switch (value.kind) {
    case 'simulated':
      return 'Simulated evidence — fixture only';
    case 'local':
      return 'Local execution evidence — no Stellar payment observation';
    case 'stellar-testnet':
      return 'Stellar testnet evidence — integrity is separate from correctness';
  }
}
