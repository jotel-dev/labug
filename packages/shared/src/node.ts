import { createHash } from 'node:crypto';
import { canonicalManifestBytes } from './canonical.js';
import { RepositoryUrlSchema } from './schemas.js';

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
export function hashManifest(value: unknown): string {
  return sha256Hex(canonicalManifestBytes(value));
}
/** Identity is the exact validated URL; .git and non-.git names are not silently aliased. */
export function repositoryId(repositoryUrl: string): string {
  return sha256Hex(
    new TextEncoder().encode(RepositoryUrlSchema.parse(repositoryUrl)),
  );
}
