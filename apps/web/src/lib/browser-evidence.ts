import {
  canonicalManifestBytes,
  type EvidenceManifest,
  type ReproductionEvidence,
} from '@labug/shared/v1';
export type Artifact = ReproductionEvidence['test'];
export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new Uint8Array(bytes).buffer,
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
export function manifestDigest(manifest: EvidenceManifest): Promise<string> {
  return sha256(canonicalManifestBytes(manifest));
}
export async function checkedArtifact(
  artifact: Artifact,
  bytes: Uint8Array,
): Promise<Uint8Array> {
  if (
    bytes.byteLength !== artifact.bytes ||
    (await sha256(bytes)) !== artifact.sha256
  )
    throw new Error('Artifact bytes do not match the evidence manifest.');
  return bytes;
}
