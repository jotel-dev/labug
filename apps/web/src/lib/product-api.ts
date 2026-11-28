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
  canonicalize,
  type ApiError,
  type LabugApiClient,
} from '@labug/shared/v1';
import { validatedApiClient } from './integration.ts';
import { apiBaseUrl } from './api-config.ts';

export class ProductError extends Error {
  readonly code: ApiError['error']['code'];
  readonly retryable: boolean;
  readonly status: number | null;
  readonly requestId: string | null;
  constructor(
    code: ApiError['error']['code'],
    message: string,
    details: { retryable?: boolean; status?: number; requestId?: string } = {},
  ) {
    super(message);
    this.code = code;
    this.retryable = details.retryable ?? false;
    this.status = details.status ?? null;
    this.requestId = details.requestId ?? null;
  }
}
export function errorMessage(error: unknown): string {
  if (error instanceof ProductError) return error.message;
  if (error instanceof Error && error.name === 'AbortError')
    return 'The request was cancelled. Its server-side outcome may still need review.';
  return 'The response could not be validated. Retry or return to the dashboard.';
}
export type HttpOptions = Readonly<{
  baseUrl?: string;
  timeoutMs?: number;
  readRetries?: number;
}>;
/** Local transport capability; the shared API and wire signatures stay unchanged. */
export interface CancellableApiClient extends LabugApiClient {
  withSignal(signal: AbortSignal): CancellableApiClient;
}
const MAX_RESPONSE_BYTES = 1_048_576;
async function responseText(
  response: Response,
  signal: AbortSignal,
): Promise<string> {
  const advertised = response.headers.get('content-length');
  if (
    advertised &&
    /^\d+$/.test(advertised) &&
    Number(advertised) > MAX_RESPONSE_BYTES
  ) {
    await response.body?.cancel();
    throw new ProductError(
      'RESOURCE_LIMIT',
      'The API response exceeds the 1 MiB display limit.',
    );
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_RESPONSE_BYTES)
        throw new ProductError(
          'RESOURCE_LIMIT',
          'The API response exceeds the 1 MiB display limit.',
        );
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new ProductError(
        'UPSTREAM_FAILED',
        'The API returned invalid UTF-8. No result was accepted.',
      );
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Request cancelled.', 'AbortError'));
      return;
    }
    const cancel = () => {
      clearTimeout(timer);
      reject(new DOMException('Request cancelled.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal?.addEventListener('abort', cancel, { once: true });
  });
}
/** Exact documented HTTP operations. No backend, signing, simulation fallback or mutation replay. */
export function httpApiClient(
  fetcher: typeof fetch = fetch,
  options: HttpOptions = {},
): CancellableApiClient {
  const base = apiBaseUrl(options.baseUrl);
  const timeoutMs = options.timeoutMs ?? 10_000;
  const readRetries = options.readRetries ?? 0;
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 30_000 ||
    !Number.isInteger(readRetries) ||
    readRetries < 0 ||
    readRetries > 2
  )
    throw new Error('Invalid HTTP timeout or read retry budget.');
  function scoped(caller?: AbortSignal): CancellableApiClient {
    async function read<T>(
      path: string,
      schema: { parse(value: unknown): T },
      payload?: unknown,
      key?: string,
      degradedHealth = false,
    ): Promise<T> {
      if (key !== undefined && !/^[A-Za-z0-9._~-]{1,128}$/.test(key))
        throw new ProductError(
          'INVALID_REQUEST',
          'Use a valid idempotency key.',
        );
      if (
        typeof location !== 'undefined' &&
        location.protocol === 'https:' &&
        base.startsWith('http:')
      )
        throw new ProductError(
          'INVALID_REQUEST',
          'An HTTPS frontend requires an HTTPS API. Configure a trusted HTTPS backend or run both apps locally.',
        );
      for (let attempt = 0; ; attempt++) {
        const deadline = AbortSignal.timeout(timeoutMs);
        const signal = caller ? AbortSignal.any([caller, deadline]) : deadline;
        try {
          signal.throwIfAborted();
          const response = await fetcher(base + path, {
            method: payload === undefined ? 'GET' : 'POST',
            credentials: base === '/api' ? 'same-origin' : 'include',
            redirect: 'error',
            cache: 'no-store',
            signal,
            headers: {
              Accept: 'application/json',
              ...(payload === undefined
                ? {}
                : { 'Content-Type': 'application/json' }),
              ...(key === undefined ? {} : { 'Idempotency-Key': key }),
            },
            ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
          });
          const text = await responseText(response, signal);
          signal.throwIfAborted();
          let data: unknown;
          try {
            data = JSON.parse(text);
          } catch {
            throw new ProductError(
              'UPSTREAM_FAILED',
              'The API returned an invalid JSON response. Check the configured API URL and retry.',
              { status: response.status },
            );
          }
          const health = degradedHealth
            ? HealthResponseSchema.safeParse(data)
            : null;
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
              throw new ProductError(
                error.data.error.code,
                error.data.error.message,
                {
                  status: response.status,
                  retryable: error.data.error.retryable,
                  requestId: error.data.requestId,
                },
              );
            throw new ProductError(
              response.status === 404 ? 'NOT_FOUND' : 'UPSTREAM_FAILED',
              response.status === 404
                ? 'The requested record was not found.'
                : 'The API could not complete the request. Retry without changing data sources.',
              { status: response.status },
            );
          }
          try {
            return schema.parse(data);
          } catch {
            throw new ProductError(
              'UPSTREAM_FAILED',
              'The API response does not match the shared interface. No result was accepted.',
              { status: response.status },
            );
          }
        } catch (failure) {
          if (caller?.aborted)
            throw new DOMException('Request cancelled.', 'AbortError');
          const error = deadline.aborted
            ? new ProductError(
                'TIMEOUT',
                'The API request timed out. Retry the read or review a submitted job before resubmitting.',
                { retryable: true },
              )
            : failure instanceof ProductError
              ? failure
              : new ProductError(
                  'COMPONENT_UNAVAILABLE',
                  'The API is unavailable. Check the connection and retry. Simulation is available separately.',
                  { retryable: true },
                );
          const transientStatus =
            error.status === null ||
            [429, 502, 503, 504].includes(error.status);
          if (
            payload !== undefined ||
            attempt >= readRetries ||
            !error.retryable ||
            !transientStatus
          )
            throw error;
          await pause(250 * 2 ** attempt, caller);
        }
      }
    }
    const client = validatedApiClient({
      async createScan(request, key) {
        const job = await read('/scans', ScanJobSchema, request, key);
        if (canonicalize(job.request) !== canonicalize(request))
          throw new ProductError(
            'STATE_CONFLICT',
            'The queued job does not match the submitted scan request.',
          );
        return job;
      },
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
    return {
      ...client,
      withSignal: (signal) =>
        scoped(caller ? AbortSignal.any([caller, signal]) : signal),
    };
  }
  return scoped();
}
