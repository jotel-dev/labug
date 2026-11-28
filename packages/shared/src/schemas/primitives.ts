import { z } from 'zod';
import { SCHEMA_VERSION } from '../version.js';

export const VersionSchema = z.literal(SCHEMA_VERSION);
export const CountSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const TimestampSchema = z.iso.datetime({ precision: 3, offset: false });
export const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
export const GitCommitSchema = z.string().regex(/^[0-9a-f]{40}$/);
export const SeedSchema = z.string().regex(/^[0-9a-f]{16}$/);
export const IdentifierSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
export const ScanIdSchema = z.string().regex(/^scan_[A-Za-z0-9_-]{1,64}$/);
export const BugIdSchema = z.string().regex(/^bug_[A-Za-z0-9_-]{1,64}$/);
export const FixIdSchema = z.string().regex(/^fix_[A-Za-z0-9_-]{1,64}$/);
export const EvidenceKindSchema = z.enum([
  'simulated',
  'local',
  'stellar-testnet',
]);
export const RealEvidenceKindSchema = z.enum(['local', 'stellar-testnet']);
export const MessageSchema = z.string().min(1).max(2000);
export const SafePathSchema = z
  .string()
  .min(1)
  .max(240)
  .refine((path) => {
    const segments = path.split('/');
    return (
      !/[\\:]/.test(path) &&
      !Array.from(path).some((character) => character.charCodeAt(0) < 32) &&
      segments.every((part) => {
        const lower = part.toLowerCase();
        return (
          part.length > 0 &&
          part !== '.' &&
          part !== '..' &&
          !/[. ]$/.test(part) &&
          !['.git', '.aws', '.codex', '.agents'].includes(lower) &&
          lower !== '.env' &&
          !lower.startsWith('.env.') &&
          !/\.(pem|key)$/i.test(part) &&
          !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part)
        );
      })
    );
  }, 'Expected a safe relative artifact or patch path');

export const HttpUrlSchema = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        ['http:', 'https:'].includes(url.protocol) &&
        !url.username &&
        !url.password &&
        !url.hash &&
        url.href === value
      );
    } catch {
      return false;
    }
  }, 'Expected an exact canonical HTTP(S) URL without credentials or fragment');
export const RepositoryUrlSchema = HttpUrlSchema.refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.search;
  } catch {
    return false;
  }
}, 'Repository identity requires a canonical HTTPS URL without query');
export const OriginSchema = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
    } catch {
      return false;
    }
  }, 'Expected an exact HTTP(S) origin');
export const ArtifactSchema = z.strictObject({
  path: SafePathSchema,
  sha256: Sha256Schema,
  bytes: CountSchema.max(52_428_800),
  mediaType: z.enum([
    'text/plain',
    'text/x-typescript',
    'text/x-diff',
    'application/json',
    'image/png',
    'application/zip',
  ]),
});
export const ErrorCodeSchema = z.enum([
  'INVALID_REQUEST',
  'UNAUTHENTICATED',
  'UNAUTHORIZED_TARGET',
  'NOT_FOUND',
  'STATE_CONFLICT',
  'IDEMPOTENCY_CONFLICT',
  'RESOURCE_LIMIT',
  'COMPONENT_UNAVAILABLE',
  'EXECUTION_FAILED',
  'UPSTREAM_FAILED',
  'TIMEOUT',
  'INTERNAL_ERROR',
]);
export const ErrorDetailSchema = z.strictObject({
  code: ErrorCodeSchema,
  message: MessageSchema,
  retryable: z.boolean(),
});
