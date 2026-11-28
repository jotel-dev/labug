import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import {
  BugIdSchema,
  ErrorCodeSchema,
  ErrorDetailSchema,
  FixIdSchema,
  ScanIdSchema,
  TimestampSchema,
} from '@labug/shared/v1';

export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
export type ErrorDetail = z.infer<typeof ErrorDetailSchema>;

/** Format a Date as a UTC ISO timestamp with exact millisecond precision. */
export function nowTimestamp(date: Date = new Date()): string {
  return TimestampSchema.parse(date.toISOString());
}

/** Generate a validated scan identifier. */
export function createScanId(): string {
  const token = randomUUID().replaceAll('-', '');
  return ScanIdSchema.parse(`scan_${token}`);
}

/** Generate a validated bug identifier. */
export function createBugId(): string {
  const token = randomUUID().replaceAll('-', '');
  return BugIdSchema.parse(`bug_${token}`);
}

/** Generate a validated fix job identifier. */
export function createFixId(): string {
  const token = randomUUID().replaceAll('-', '');
  return FixIdSchema.parse(`fix_${token}`);
}

/** Construct a schema-validated, redacted error detail. */
export function makeErrorDetail(
  code: ErrorCode,
  message: string,
  retryable: boolean,
): ErrorDetail {
  const trimmed = message.trim().slice(0, 2000) || 'Engine error';
  return ErrorDetailSchema.parse({ code, message: trimmed, retryable });
}

/** Typed error carrying a shared API/engine error code. */
export class EngineError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;

  constructor(code: ErrorCode, message: string, retryable = false) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
    this.retryable = retryable;
  }

  toDetail(): ErrorDetail {
    return makeErrorDetail(this.code, this.message, this.retryable);
  }
}
