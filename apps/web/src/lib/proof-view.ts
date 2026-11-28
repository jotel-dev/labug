import {
  ProofBundleSchema,
  evidenceSigningMessage,
  type EvidenceManifest,
  type ReproductionEvidence,
  type VerificationResult,
} from '@labug/shared/v1';
import { manifestDigest } from './browser-evidence.ts';
export type Execution = ReproductionEvidence['baseline'];
export function sabotageStages(
  manifest: EvidenceManifest | null,
  reproduction: ReproductionEvidence | null = null,
) {
  return [
    {
      label: 'Original application',
      expected: 'failed',
      run: manifest?.reproduction.baseline ?? reproduction?.baseline ?? null,
      reason: 'No baseline supplied.',
    },
    {
      label: 'Patched application',
      expected: 'passed',
      run:
        manifest && manifest.validation.status !== 'not-run'
          ? manifest.validation.reproduction
          : null,
      reason:
        manifest?.validation.status === 'not-run'
          ? manifest.validation.reason
          : 'No patched execution supplied.',
    },
    {
      label: 'Patch removed',
      expected: 'failed',
      run:
        manifest && manifest.sabotage.status !== 'not-run'
          ? manifest.sabotage.removed
          : null,
      reason:
        manifest?.sabotage.status === 'not-run'
          ? manifest.sabotage.reason
          : 'No removal execution supplied.',
    },
    {
      label: 'Patch restored',
      expected: 'passed',
      run:
        manifest && manifest.sabotage.status !== 'not-run'
          ? manifest.sabotage.restored
          : null,
      reason:
        manifest?.sabotage.status === 'not-run'
          ? manifest.sabotage.reason
          : 'No restoration execution supplied.',
    },
  ];
}
export type BrowserIntegrity = {
  digest: string;
  hash: 'match' | 'mismatch';
  signature:
    | 'valid'
    | 'invalid'
    | 'not-supplied'
    | 'not-checked'
    | 'unavailable';
};
function rawHex(value: string) {
  return Uint8Array.from(value.match(/../g) ?? [], (pair) =>
    Number.parseInt(pair, 16),
  );
}
/** Verifies published bytes/signature, not runner provenance, account binding or chain state. */
export async function browserIntegrity(
  input: unknown,
): Promise<BrowserIntegrity> {
  const bundle = ProofBundleSchema.parse(input);
  const digest = await manifestDigest(bundle.manifest);
  const hash = digest === bundle.receipt.proofId ? 'match' : 'mismatch';
  if (!bundle.signature) return { digest, hash, signature: 'not-supplied' };
  if (hash === 'mismatch') return { digest, hash, signature: 'not-checked' };
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new Uint8Array(rawHex(bundle.signature.publicKeyHex)).buffer,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify(
      'Ed25519',
      key,
      new Uint8Array(rawHex(bundle.signature.signatureHex)).buffer,
      new Uint8Array(evidenceSigningMessage(digest)).buffer,
    );
    return { digest, hash, signature: valid ? 'valid' : 'invalid' };
  } catch (error) {
    return {
      digest,
      hash,
      signature:
        error instanceof Error && error.name === 'NotSupportedError'
          ? 'unavailable'
          : 'invalid',
    };
  }
}
export function verificationRows(
  result: VerificationResult,
): [string, string][] {
  if (result.status === 'integrity-verified')
    return [
      ['Manifest hash', 'Match'],
      ['Agent signature', 'Valid · verifier result'],
      ['Registry record', 'Match · Stellar testnet'],
      ['Replay', result.replay],
      ['Software correctness', 'Not established'],
    ];
  if (result.status === 'fixture-only')
    return [
      ['Manifest hash', result.manifestHash],
      ['Agent signature', 'Not supplied'],
      ['Registry record', 'Not applicable · simulated'],
      ['Software correctness', 'Not established'],
    ];
  return [
    ['Manifest hash', 'Not established'],
    ['Agent signature', 'Not established'],
    ['Registry record', 'Not established'],
    ['Software correctness', 'Not established'],
  ];
}
export function transactionExplorer(hash: string): string | null {
  return /^[0-9a-f]{64}$/.test(hash)
    ? `https://stellar.expert/explorer/testnet/tx/${hash}`
    : null;
}
