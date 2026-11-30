import {
  ApiErrorSchema,
  BugListResponseSchema,
  BugReportSchema,
  FixJobSchema,
  HealthResponseSchema,
  ProofBundleSchema,
  RepairOrderListResponseSchema,
  RepairOrderSchema,
  ScanEventsResponseSchema,
  ScanJobSchema,
  ScanListResponseSchema,
  VerificationResultSchema,
  type ApiError,
  type BugListResponse,
  type BugReport,
  type CreateRepairOrderRequest,
  type FixJob,
  type FixRequest,
  type HealthResponse,
  type LabugApiClient,
  type ProofBundle,
  type RecordEscrowAction,
  type RepairOrder,
  type ScanEventsResponse,
  type ScanJob,
  type ScanRequest,
  type VerificationResult,
} from '@labug/shared/v1';

export class LabugHttpError extends Error {
  readonly statusCode: number;
  readonly apiError: ApiError | null;

  constructor(statusCode: number, message: string, apiError: ApiError | null) {
    super(message);
    this.name = 'LabugHttpError';
    this.statusCode = statusCode;
    this.apiError = apiError;
  }
}

/** Validated HTTP implementation of @labug/shared/v1 LabugApiClient. */
export class HttpLabugApiClient implements LabugApiClient {
  readonly #baseUrl: string;
  readonly #token: string | null;

  constructor(baseUrl: string, token: string | null = null) {
    this.#baseUrl = baseUrl.replace(/\/+$/, '');
    this.#token = token;
  }

  async #request<T>(
    path: string,
    options: {
      readonly method: 'GET' | 'POST';
      readonly body?: unknown;
      readonly idempotencyKey?: string;
    },
    parse: (raw: unknown) => T,
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (this.#token) {
      headers['Authorization'] = `Bearer ${this.#token}`;
    }
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(`${this.#baseUrl}${path}`, {
      method: options.method,
      headers,
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const parsedErr = ApiErrorSchema.safeParse(payload);
      throw new LabugHttpError(
        response.status,
        parsedErr.success
          ? parsedErr.data.error.message
          : `HTTP ${String(response.status)}`,
        parsedErr.success ? parsedErr.data : null,
      );
    }
    return parse(payload);
  }

  createScan(request: ScanRequest, idempotencyKey: string): Promise<ScanJob> {
    return this.#request(
      '/api/scans',
      { method: 'POST', body: request, idempotencyKey },
      (raw) => ScanJobSchema.parse(raw),
    );
  }

  getScan(scanId: string): Promise<ScanJob> {
    return this.#request(
      `/api/scans/${encodeURIComponent(scanId)}`,
      { method: 'GET' },
      (raw) => ScanJobSchema.parse(raw),
    );
  }

  async listScans(): Promise<readonly ScanJob[]> {
    const res = await this.#request('/api/scans', { method: 'GET' }, (raw) =>
      ScanListResponseSchema.parse(raw),
    );
    return res.items;
  }

  getEvents(scanId: string, after: number): Promise<ScanEventsResponse> {
    return this.#request(
      `/api/scans/${encodeURIComponent(scanId)}/events?after=${String(after)}`,
      { method: 'GET' },
      (raw) => ScanEventsResponseSchema.parse(raw),
    );
  }

  getBugs(scanId: string): Promise<BugListResponse> {
    return this.#request(
      `/api/scans/${encodeURIComponent(scanId)}/bugs`,
      { method: 'GET' },
      (raw) => BugListResponseSchema.parse(raw),
    );
  }

  getBug(bugId: string): Promise<BugReport> {
    return this.#request(
      `/api/bugs/${encodeURIComponent(bugId)}`,
      { method: 'GET' },
      (raw) => BugReportSchema.parse(raw),
    );
  }

  fixBug(
    bugId: string,
    request: FixRequest,
    idempotencyKey: string,
  ): Promise<FixJob> {
    return this.#request(
      `/api/bugs/${encodeURIComponent(bugId)}/fix`,
      { method: 'POST', body: request, idempotencyKey },
      (raw) => FixJobSchema.parse(raw),
    );
  }

  getProof(proofId: string): Promise<ProofBundle> {
    return this.#request(
      `/api/proofs/${encodeURIComponent(proofId)}`,
      { method: 'GET' },
      (raw) => ProofBundleSchema.parse(raw),
    );
  }

  verifyTransaction(txHash: string): Promise<VerificationResult> {
    return this.#request(
      `/api/verify/${encodeURIComponent(txHash)}`,
      { method: 'GET' },
      (raw) => VerificationResultSchema.parse(raw),
    );
  }

  async health(): Promise<HealthResponse> {
    const response = await fetch(`${this.#baseUrl}/api/health`);
    const payload: unknown = await response.json();
    return HealthResponseSchema.parse(payload);
  }

  createRepairOrder(request: CreateRepairOrderRequest): Promise<RepairOrder> {
    return this.#request(
      '/api/orders',
      { method: 'POST', body: request },
      (raw) => RepairOrderSchema.parse(raw),
    );
  }

  async listRepairOrders(): Promise<readonly RepairOrder[]> {
    const res = await this.#request('/api/orders', { method: 'GET' }, (raw) =>
      RepairOrderListResponseSchema.parse(raw),
    );
    return res.items;
  }

  getRepairOrder(orderId: string): Promise<RepairOrder> {
    return this.#request(
      `/api/orders/${encodeURIComponent(orderId)}`,
      { method: 'GET' },
      (raw) => RepairOrderSchema.parse(raw),
    );
  }

  recordEscrowAction(
    orderId: string,
    action: RecordEscrowAction,
  ): Promise<RepairOrder> {
    return this.#request(
      `/api/orders/${encodeURIComponent(orderId)}/escrow`,
      { method: 'POST', body: action },
      (raw) => RepairOrderSchema.parse(raw),
    );
  }
}
