import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { z } from 'zod';
import { ArtifactSchema } from '@labug/shared/v1';
import { sha256Hex } from '@labug/shared/node';
import { EngineError } from './ids.js';
import { redactSecrets, resolveSafeWorkspacePath } from './security.js';

export type Artifact = z.infer<typeof ArtifactSchema>;
export type ArtifactMediaType = Artifact['mediaType'];

/** Content-verified local artifact store preventing path traversal and secret leakage. */
export class ArtifactStore {
  readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
    mkdirSync(this.rootDir, { recursive: true });
  }

  writeText(
    relativePath: string,
    text: string,
    mediaType: Exclude<ArtifactMediaType, 'image/png' | 'application/zip'>,
    options: {
      readonly redact?: boolean;
      readonly extraSecrets?: readonly string[];
    } = {},
  ): Artifact {
    const content =
      options.redact === false
        ? text
        : redactSecrets(text, options.extraSecrets);
    return this.writeBytes(
      relativePath,
      Buffer.from(content, 'utf8'),
      mediaType,
    );
  }

  writeBytes(
    relativePath: string,
    bytes: Uint8Array,
    mediaType: ArtifactMediaType,
  ): Artifact {
    const resolved = resolveSafeWorkspacePath(this.rootDir, relativePath);
    mkdirSync(dirname(resolved), { recursive: true });
    writeFileSync(resolved, bytes);
    const sha256 = sha256Hex(bytes);
    return ArtifactSchema.parse({
      path: relativePath,
      sha256,
      bytes: bytes.byteLength,
      mediaType,
    });
  }

  resolvePath(relativePath: string): string {
    return resolveSafeWorkspacePath(this.rootDir, relativePath);
  }

  readBytes(artifact: Artifact): Uint8Array {
    const validated = ArtifactSchema.parse(artifact);
    const resolved = resolveSafeWorkspacePath(this.rootDir, validated.path);
    const bytes = readFileSync(resolved);
    if (bytes.byteLength !== validated.bytes) {
      throw new EngineError(
        'EXECUTION_FAILED',
        `Artifact byte length mismatch for ${validated.path}`,
        false,
      );
    }
    const actualHash = sha256Hex(bytes);
    if (actualHash !== validated.sha256) {
      throw new EngineError(
        'EXECUTION_FAILED',
        `Artifact SHA-256 integrity mismatch for ${validated.path}`,
        false,
      );
    }
    return new Uint8Array(bytes);
  }

  verify(artifact: Artifact): boolean {
    try {
      this.readBytes(artifact);
      return true;
    } catch {
      return false;
    }
  }
}
