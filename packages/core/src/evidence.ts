import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import {
  AttestableManifestSchema,
  canonicalManifestBytes,
  EvidenceManifestSchema,
  evidenceSigningMessage,
  ProofBundleSchema,
  ProofReceiptSchema,
  SCHEMA_VERSION,
  VerificationResultSchema,
  type DetachedSignature,
  type EvidenceManifest,
  type ProofBundle,
  type ProofReceipt,
  type StellarRegistryReader,
  type VerificationResult,
} from '@labug/shared/v1';
import { hashManifest, repositoryId } from '@labug/shared/node';
import type { Artifact, ArtifactStore } from './artifacts.js';
import type { EngineConfig } from './config.js';
import { EngineError, nowTimestamp } from './ids.js';
import type { EvidenceBuilderInput } from './interfaces.js';

// Ed25519 SPKI DER header (12 bytes) preceding a 32-byte raw public key
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Verify an Ed25519 detached signature over the fixed 50-byte LABUG-EVIDENCE-V1 message. */
export function verifyDetachedSignature(
  digestHex: string,
  signature: DetachedSignature,
): boolean {
  if (signature.signedHash !== digestHex) return false;
  try {
    const rawPubKey = Buffer.from(signature.publicKeyHex, 'hex');
    const rawSig = Buffer.from(signature.signatureHex, 'hex');
    if (rawPubKey.length !== 32 || rawSig.length !== 64) return false;
    const spki = Buffer.concat([ED25519_SPKI_PREFIX, rawPubKey]);
    const keyObject = createPublicKey({
      key: spki,
      format: 'der',
      type: 'spki',
    });
    const message = evidenceSigningMessage(digestHex);
    return cryptoVerify(null, message, keyObject, rawSig);
  } catch {
    return false;
  }
}

function collectManifestArtifacts(manifest: EvidenceManifest): Artifact[] {
  const list: Artifact[] = [
    manifest.reproduction.test,
    manifest.reproduction.baseline.output,
    manifest.patch.diff,
  ];
  if (manifest.reproduction.screenshot) {
    list.push(manifest.reproduction.screenshot);
  }
  if (manifest.validation.status !== 'not-run') {
    list.push(manifest.validation.reproduction.output);
    for (const run of manifest.validation.regressions) {
      list.push(run.output);
    }
  }
  if (manifest.sabotage.status !== 'not-run') {
    list.push(manifest.sabotage.removed.output);
    list.push(manifest.sabotage.restored.output);
  }
  if (manifest.fuzz.status !== 'not-run') {
    list.push(manifest.fuzz.output);
  }
  for (const tx of manifest.stellarTransactions) {
    if (tx.kind === 'stellar-testnet') {
      list.push(tx.horizonResponse);
    }
  }
  return list;
}

/** Verify every referenced artifact in a manifest matches its exact stored bytes and SHA-256. */
export function verifyManifestArtifacts(
  manifest: EvidenceManifest,
  artifacts: ArtifactStore,
): { readonly ok: boolean; readonly failedPath?: string } {
  for (const artifact of collectManifestArtifacts(manifest)) {
    if (!artifacts.verify(artifact)) {
      return { ok: false, failedPath: artifact.path };
    }
  }
  return { ok: true };
}

/** Construct canonical EvidenceManifest objects from verified real execution artifacts. */
export class CanonicalEvidenceBuilder {
  readonly #config: EngineConfig;
  readonly #artifacts: ArtifactStore;

  constructor(config: EngineConfig, artifacts: ArtifactStore) {
    this.#config = config;
    this.#artifacts = artifacts;
  }

  build(
    input: EvidenceBuilderInput & { readonly agentPublicKeyHex: string | null },
  ): {
    readonly manifest: EvidenceManifest;
    readonly manifestSha256: string;
    readonly canonicalBytes: Uint8Array;
    readonly attestable: boolean;
  } {
    if (input.bug.status !== 'confirmed') {
      throw new EngineError(
        'STATE_CONFLICT',
        'Cannot build evidence manifest for unconfirmed bug',
      );
    }
    if (input.stellarTransactions.some((tx) => tx.kind === 'simulated')) {
      throw new EngineError(
        'INVALID_REQUEST',
        'Simulated transactions cannot be promoted into real local/testnet manifests',
      );
    }
    const hasTestnet = input.stellarTransactions.some(
      (tx) => tx.kind === 'stellar-testnet',
    );
    const kind = hasTestnet ? 'stellar-testnet' : 'local';

    if (input.bug.reproduction.kind !== kind) {
      throw new EngineError(
        'INVALID_REQUEST',
        `Reproduction evidence kind (${input.bug.reproduction.kind}) disagrees with manifest provenance (${kind})`,
      );
    }

    const manifest = EvidenceManifestSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      kind,
      scanId: input.scanId,
      bugId: input.bug.id,
      createdAt: nowTimestamp(),
      repository: input.request.repository,
      agent: {
        id: this.#config.agentId,
        buildCommit: this.#config.agentBuildCommit,
        publicKeyHex: input.agentPublicKeyHex,
      },
      reproduction: input.bug.reproduction,
      patch: input.patch,
      validation: input.validation,
      sabotage: input.sabotage,
      bisect: input.bisect,
      fuzz: input.fuzz,
      stellarTransactions: [...input.stellarTransactions],
    });

    const artifactCheck = verifyManifestArtifacts(manifest, this.#artifacts);
    if (!artifactCheck.ok) {
      throw new EngineError(
        'EXECUTION_FAILED',
        `Referenced evidence artifact failed integrity check: ${artifactCheck.failedPath ?? 'unknown'}`,
      );
    }

    const canonicalBytes = canonicalManifestBytes(manifest);
    const manifestSha256 = hashManifest(manifest);
    const attestable = AttestableManifestSchema.safeParse(manifest).success;

    return {
      manifest,
      manifestSha256,
      canonicalBytes,
      attestable,
    };
  }

  createUnregisteredReceipt(
    manifest: EvidenceManifest,
    manifestSha256: string,
    reason: string,
  ): ProofReceipt {
    if (manifest.kind === 'simulated') {
      throw new EngineError(
        'INVALID_REQUEST',
        'Simulated evidence cannot use unregistered real receipt',
      );
    }
    return ProofReceiptSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      kind: 'unregistered',
      manifestKind: manifest.kind,
      proofId: manifestSha256,
      reason,
    });
  }
}

/** Independently verify a ProofBundle against stored artifacts, Ed25519 signature, and Stellar registry. */
export async function verifyProofBundle(options: {
  readonly bundle: ProofBundle;
  readonly artifacts?: ArtifactStore;
  readonly registryReader?: StellarRegistryReader;
  readonly replayStatus?: 'passed' | 'failed' | 'not-run';
}): Promise<VerificationResult> {
  const bundle = ProofBundleSchema.parse(options.bundle);
  const computedHash = hashManifest(bundle.manifest);

  if (bundle.manifest.kind === 'simulated') {
    return VerificationResultSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status: 'fixture-only',
      kind: 'simulated',
      proofId: bundle.receipt.proofId,
      manifestHash:
        computedHash === bundle.receipt.proofId ? 'match' : 'mismatch',
      registry: 'not-applicable',
      correctness: 'not-established',
    });
  }

  if (computedHash !== bundle.receipt.proofId) {
    return VerificationResultSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status: 'unverified',
      kind: bundle.manifest.kind,
      proofId: computedHash,
      reason: 'Manifest canonical SHA-256 does not match receipt proofId',
      correctness: 'not-established',
    });
  }

  if (options.artifacts) {
    const check = verifyManifestArtifacts(bundle.manifest, options.artifacts);
    if (!check.ok) {
      return VerificationResultSchema.parse({
        schemaVersion: SCHEMA_VERSION,
        status: 'unverified',
        kind: bundle.manifest.kind,
        proofId: computedHash,
        reason: `Artifact integrity check failed for ${check.failedPath ?? 'unknown'}`,
        correctness: 'not-established',
      });
    }
  }

  if (bundle.receipt.kind !== 'stellar-testnet') {
    return VerificationResultSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status: 'unverified',
      kind: bundle.manifest.kind,
      proofId: computedHash,
      reason:
        bundle.receipt.kind === 'unregistered'
          ? bundle.receipt.reason
          : 'Receipt is not registered on Stellar testnet',
      correctness: 'not-established',
    });
  }

  if (
    !bundle.signature ||
    !verifyDetachedSignature(computedHash, bundle.signature)
  ) {
    return VerificationResultSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status: 'unverified',
      kind: bundle.manifest.kind,
      proofId: computedHash,
      reason: 'Detached Ed25519 signature verification failed',
      correctness: 'not-established',
    });
  }

  if (!options.registryReader) {
    return VerificationResultSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status: 'unverified',
      kind: bundle.manifest.kind,
      proofId: computedHash,
      reason: 'Stellar registry reader is unavailable',
      correctness: 'not-established',
    });
  }

  const repoDigest = repositoryId(bundle.manifest.repository.url);
  const record = await options.registryReader.getRecord(computedHash);
  const verifiedOnChain =
    record !== null &&
    record.proofHash === computedHash &&
    record.repoId === repoDigest &&
    record.commit === bundle.manifest.repository.baseCommit &&
    record.agentAccount === bundle.receipt.agentAccount &&
    (await options.registryReader.verify(
      computedHash,
      repoDigest,
      bundle.manifest.repository.baseCommit,
    ));

  if (!verifiedOnChain) {
    return VerificationResultSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status: 'unverified',
      kind: bundle.manifest.kind,
      proofId: computedHash,
      reason:
        'On-chain Stellar registry record did not match canonical evidence',
      correctness: 'not-established',
    });
  }

  return VerificationResultSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    status: 'integrity-verified',
    kind: 'stellar-testnet',
    manifestKind: bundle.manifest.kind,
    proofId: computedHash,
    transactionHash: bundle.receipt.transactionHash,
    manifestHash: 'match',
    signature: 'valid',
    registry: 'match',
    replay: options.replayStatus ?? 'not-run',
    correctness: 'not-established',
  });
}
