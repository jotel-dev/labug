import {
  ApiErrorSchema,
  BugListResponseSchema,
  BugReportSchema,
  FixJobSchema,
  HealthResponseSchema,
  ProofBundleSchema,
  ScanEventsResponseSchema,
  ScanJobSchema,
  VerificationResultSchema,
  type ApiError,
  type LabugApiClient,
} from '@labug/shared/v1';
import { validatedApiClient } from './integration.ts';

export class ProductError extends Error {
  readonly code: ApiError['error']['code'];
  constructor(code: ApiError['error']['code'], message: string) {
    super(message);
    this.code = code;
  }
}
export function errorMessage(error: unknown): string {
  if (error instanceof ProductError) return error.message;
  return 'The response could not be validated. Retry or return to the dashboard.';
}

/** Browser transport only: exact documented routes, same-origin cookies, no API server. */
export function httpApiClient(fetcher: typeof fetch = fetch): LabugApiClient {
  async function read<T>(
    path: string,
    schema: { parse(value: unknown): T },
    payload?: unknown,
    key?: string,
    degradedHealth = false,
  ): Promise<T> {
    if (key !== undefined && !/^[A-Za-z0-9._~-]{1,128}$/.test(key))
      throw new ProductError('INVALID_REQUEST', 'Use a valid idempotency key.');
    let response: Response;
    try {
      response = await fetcher('/api' + path, {
        method: payload === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Accept: 'application/json',
          ...(payload === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
          ...(key === undefined ? {} : { 'Idempotency-Key': key }),
        },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
    } catch {
      throw new ProductError(
        'COMPONENT_UNAVAILABLE',
        'The API is unavailable. Check the connection and retry. Simulation is available separately.',
      );
    }
    const text = await response.text();
    if (text.length > 1_048_576)
      throw new ProductError(
        'RESOURCE_LIMIT',
        'The API response exceeds the display limit.',
      );
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new ProductError(
        'COMPONENT_UNAVAILABLE',
        'The engine API is not connected at this origin. No scan has started.',
      );
    }
    const health = degradedHealth ? HealthResponseSchema.safeParse(data) : null;
    if (
      !response.ok &&
      !(
        degradedHealth &&
        response.status === 503 &&
        health?.success &&
        health.data.status === 'degraded'
      )
    ) {
      const error = ApiErrorSchema.safeParse(data);
      if (error.success)
        throw new ProductError(error.data.error.code, error.data.error.message);
      throw new ProductError(
        response.status === 404 ? 'NOT_FOUND' : 'UPSTREAM_FAILED',
        response.status === 404
          ? 'The requested record was not found.'
          : 'The API could not complete the request. Retry without changing data sources.',
      );
    }
    return schema.parse(data);
  }
  return validatedApiClient({
    createScan: (request, key) => read('/scans', ScanJobSchema, request, key),
    getScan: (id) => read(`/scans/${encodeURIComponent(id)}`, ScanJobSchema),
    getEvents: (id, after) =>
      read(
        `/scans/${encodeURIComponent(id)}/events?after=${after}`,
        ScanEventsResponseSchema,
      ),
    getBugs: (id) =>
      read(`/scans/${encodeURIComponent(id)}/bugs`, BugListResponseSchema),
    getBug: (id) => read(`/bugs/${encodeURIComponent(id)}`, BugReportSchema),
    fixBug: (id, request, key) =>
      read(`/bugs/${encodeURIComponent(id)}/fix`, FixJobSchema, request, key),
    getProof: (id) =>
      read(`/proofs/${encodeURIComponent(id)}`, ProofBundleSchema),
    verifyTransaction: (hash) =>
      read(`/verify/${encodeURIComponent(hash)}`, VerificationResultSchema),
    health: () =>
      read('/health', HealthResponseSchema, undefined, undefined, true),
  });
}
