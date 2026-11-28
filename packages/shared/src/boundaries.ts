import type {
  BugListResponse,
  BugReport,
  DetachedSignature,
  EvidenceManifest,
  FixJob,
  FixRequest,
  HealthResponse,
  ProofBundle,
  ProofReceipt,
  ScanEventsResponse,
  ScanJob,
  ScanRequest,
  VerificationResult,
} from './types.js';

/** Proposed transport-independent API. Implementations own authentication and validation. */
export interface LabugApiClient {
  createScan(request: ScanRequest, idempotencyKey: string): Promise<ScanJob>;
  getScan(scanId: string): Promise<ScanJob>;
  getEvents(scanId: string, after: number): Promise<ScanEventsResponse>;
  getBugs(scanId: string): Promise<BugListResponse>;
  getBug(bugId: string): Promise<BugReport>;
  fixBug(
    bugId: string,
    request: FixRequest,
    idempotencyKey: string,
  ): Promise<FixJob>;
  getProof(proofId: string): Promise<ProofBundle>;
  verifyTransaction(txHash: string): Promise<VerificationResult>;
  health(): Promise<HealthResponse>;
}
export interface RegistryRecord {
  readonly recordId: string;
  readonly agentAccount: string;
  readonly repoId: string;
  readonly commit: string;
  readonly proofHash: string;
  readonly ledger: number;
  /** Decimal u64 string; never a JavaScript number. */
  readonly timestampSeconds: string;
}
/** Member 2 owns network, SDK, StrKey, authorization and outcome verification. */
export interface StellarRegistryReader {
  getRecord(recordId: string): Promise<RegistryRecord | null>;
  verify(recordId: string, repoId: string, commit: string): Promise<boolean>;
  agentStats(agentAccount: string): Promise<string>;
}
/** Only trusted code may implement this boundary. Never expose keys or signing to the model. */
export interface TrustedEvidenceSigner {
  signEvidenceDigest(digestHex: string): Promise<DetachedSignature>;
}
export interface StellarAttestor {
  attest(
    manifest: EvidenceManifest,
    signature: DetachedSignature,
  ): Promise<Extract<ProofReceipt, { kind: 'stellar-testnet' }>>;
}
