import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import {
  ApiErrorSchema,
  BugIdSchema,
  BugListResponseSchema,
  BugReportSchema,
  canonicalize,
  CreateRepairOrderRequestSchema,
  FixRequestSchema,
  HealthResponseSchema,
  IdentifierSchema,
  OrderIdSchema,
  ProofBundleSchema,
  RecordEscrowActionSchema,
  RepairOrderSchema,
  ScanEventsResponseSchema,
  ScanIdSchema,
  ScanRequestSchema,
  SCHEMA_VERSION,
  Sha256Schema,
  type ApiError,
  type BugReport,
  type FixJob,
  type ScanRequest,
  type StellarRegistryReader,
} from '@labug/shared/v1';
import { hashManifest, sha256Hex } from '@labug/shared/node';
import {
  ArtifactStore,
  authorizeScanRequest,
  createFixId,
  createScanId,
  EngineError,
  nowTimestamp,
  redactSecrets,
  verifyProofBundle,
  type AiProvider,
  type BrowserRunner,
  type BugExplorer,
  type ErrorCode,
  type ExecutionSandbox,
  type PatchEngine,
} from '@labug/core';
import type { ApiConfig } from './config.js';
import type { LabugSqliteStore } from './store.js';

const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._~:-]{1,128}$/;

/** Create a server-signed HttpOnly session cookie value (`actorId.signatureHex`). */
export function signSessionCookieValue(
  actorId: string,
  sessionSecret: string,
): string {
  const validActor = IdentifierSchema.parse(actorId);
  const sig = createHmac('sha256', sessionSecret)
    .update(validActor)
    .digest('hex');
  return `${validActor}.${sig}`;
}

function verifySessionCookieHeader(
  cookieHeader: string | undefined,
  sessionSecret: string | null,
): string | null {
  if (!cookieHeader || !sessionSecret) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const name = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (name !== 'labug_session') continue;
    const dot = val.lastIndexOf('.');
    if (dot <= 0) return null;
    const actor = val.slice(0, dot);
    const sigHex = val.slice(dot + 1);
    if (!IdentifierSchema.safeParse(actor).success) return null;
    if (!/^[0-9a-f]{64}$/.test(sigHex)) return null;
    const expected = createHmac('sha256', sessionSecret).update(actor).digest();
    const actual = Buffer.from(sigHex, 'hex');
    if (
      actual.length === expected.length &&
      timingSafeEqual(actual, expected)
    ) {
      return actor;
    }
    return null;
  }
  return null;
}

export interface ApiServerDependencies {
  readonly config: ApiConfig;
  readonly store: LabugSqliteStore;
  readonly artifacts: ArtifactStore;
  readonly ai: AiProvider;
  readonly browser: BrowserRunner;
  readonly sandbox: ExecutionSandbox;
  readonly explorer?: BugExplorer;
  readonly patchEngine?: PatchEngine;
  readonly registryReader?: StellarRegistryReader;
  readonly stellarReady?: boolean;
  readonly escrowVerifier?: (params: {
    readonly orderId: string;
    readonly transactionHash: string;
    readonly expectedStatus: 'Funded' | 'Settled' | 'Refunded';
    readonly expectedToken: string;
    readonly expectedAmount: string;
    readonly expectedProvider: string;
    readonly expectedDeveloper: string | null;
  }) => Promise<
    { readonly ok: true } | { readonly ok: false; readonly reason: string }
  >;
  readonly authenticateToken?: (token: string) => string | null;
}

function mapErrorCodeToHttpStatus(code: ErrorCode): number {
  switch (code) {
    case 'INVALID_REQUEST':
      return 400;
    case 'UNAUTHENTICATED':
      return 401;
    case 'UNAUTHORIZED_TARGET':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'STATE_CONFLICT':
    case 'IDEMPOTENCY_CONFLICT':
      return 409;
    case 'RESOURCE_LIMIT':
      return 429;
    case 'UPSTREAM_FAILED':
      return 502;
    case 'COMPONENT_UNAVAILABLE':
      return 503;
    case 'TIMEOUT':
      return 504;
    case 'EXECUTION_FAILED':
    case 'INTERNAL_ERROR':
      return 500;
  }
}

function sendApiError(
  reply: FastifyReply,
  requestId: string,
  code: ErrorCode,
  message: string,
  options: {
    readonly statusCode?: number;
    readonly retryable?: boolean;
    readonly details?: readonly {
      readonly path: string;
      readonly code: string;
    }[];
  } = {},
): FastifyReply {
  const safeRequestId =
    requestId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'req';
  const body: ApiError = ApiErrorSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    requestId: safeRequestId,
    error: {
      code,
      message: redactSecrets(message).slice(0, 2000) || 'Request failed',
      retryable: options.retryable ?? false,
      details: [...(options.details ?? [])],
    },
  });
  return reply
    .code(options.statusCode ?? mapErrorCodeToHttpStatus(code))
    .header('Cache-Control', 'no-store')
    .send(body);
}

/** Build the Fastify v1 API server enforcing auth, idempotency, limits, and validated contracts. */
export async function buildApiServer(
  deps: ApiServerDependencies,
): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: 65_536,
    genReqId: () => `req_${randomUUID().replaceAll('-', '').slice(0, 24)}`,
    logger: false,
  });

  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin || deps.config.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(
        new EngineError('UNAUTHORIZED_TARGET', 'Origin not allowed'),
        false,
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  });

  const activeScans = new Set<string>();
  const abortControllers = new Map<string, AbortController>();

  const authenticate = (
    authHeader: string | undefined,
    cookieHeader: string | undefined,
  ): string => {
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new EngineError('UNAUTHENTICATED', 'Empty bearer token');
      }
      const resolved = deps.authenticateToken
        ? deps.authenticateToken(token)
        : (deps.config.authTokens[token] ?? null);
      if (!resolved) {
        throw new EngineError(
          'UNAUTHENTICATED',
          'Invalid authentication token',
        );
      }
      return resolved;
    }
    const cookieActor = verifySessionCookieHeader(
      cookieHeader,
      deps.config.sessionSecret,
    );
    if (cookieActor) {
      return cookieActor;
    }
    throw new EngineError(
      'UNAUTHENTICATED',
      'Missing bearer token or valid session cookie',
    );
  };

  const requireIdempotencyKey = (
    rawHeader: string | string[] | undefined,
  ): string => {
    const key = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (!key || !IDEMPOTENCY_PATTERN.test(key)) {
      throw new EngineError(
        'INVALID_REQUEST',
        'Valid Idempotency-Key header (1-128 safe ASCII characters) is required',
      );
    }
    return key;
  };

  const startBackgroundScan = (
    scanId: string,
    actorId: string,
    request: ScanRequest,
  ): void => {
    const controller = new AbortController();
    activeScans.add(scanId);
    abortControllers.set(scanId, controller);

    queueMicrotask(async () => {
      try {
        deps.store.transitionScan(scanId, 'running');
        if (!deps.explorer) {
          throw new EngineError(
            'COMPONENT_UNAVAILABLE',
            'Autonomous explorer is not available',
          );
        }
        deps.store.setScanPhase(scanId, 'exploration');
        deps.store.appendLog(
          scanId,
          'info',
          `Exploration started using ${deps.ai.kind} planner (${deps.ai.model})`,
        );
        const exploreStart = Date.now();
        const exploration = await deps.explorer.explore(
          scanId,
          request,
          controller.signal,
        );
        const exploreMs = Date.now() - exploreStart;
        for (const report of exploration.reports) {
          deps.store.upsertBug(actorId, report);
        }
        for (const note of exploration.evidenceNotes) {
          deps.store.appendLog(scanId, 'info', note);
        }
        deps.store.appendLog(
          scanId,
          'info',
          `Timing: exploration=${String(exploreMs)}ms, actions=${String(exploration.actionCount)}`,
        );
        if (controller.signal.aborted) {
          deps.store.transitionScan(scanId, 'cancelled');
        } else {
          deps.store.transitionScan(scanId, 'completed');
        }
      } catch (caught: unknown) {
        const detail =
          caught instanceof EngineError
            ? caught.toDetail()
            : new EngineError(
                'EXECUTION_FAILED',
                redactSecrets(
                  caught instanceof Error
                    ? caught.message
                    : 'Scan execution failed',
                ),
              ).toDetail();
        try {
          deps.store.transitionScan(scanId, 'failed', detail);
        } catch {
          // Scan may already be terminal.
        }
      } finally {
        activeScans.delete(scanId);
        abortControllers.delete(scanId);
      }
    });
  };

  const startBackgroundFix = (
    fixJob: FixJob,
    bug: BugReport,
    scanRequest: ScanRequest,
  ): void => {
    queueMicrotask(async () => {
      try {
        deps.store.transitionFixJob(fixJob.id, 'running');
        if (!deps.patchEngine) {
          throw new EngineError(
            'COMPONENT_UNAVAILABLE',
            'Isolated patch runner is unavailable',
          );
        }
        deps.store.setScanPhase(fixJob.scanId, 'patching');
        const fixStart = Date.now();
        const result = await deps.patchEngine.repair(
          fixJob.scanId,
          bug,
          scanRequest,
        );
        const fixMs = Date.now() - fixStart;
        if (!result) {
          throw new EngineError(
            'EXECUTION_FAILED',
            'Patch generation produced no valid patch',
          );
        }
        deps.store.appendLog(
          fixJob.scanId,
          'info',
          `Timing: repair_and_validation=${String(fixMs)}ms`,
        );
        deps.store.transitionFixJob(fixJob.id, 'completed');
      } catch (caught: unknown) {
        const detail =
          caught instanceof EngineError
            ? caught.toDetail()
            : new EngineError(
                'EXECUTION_FAILED',
                redactSecrets(
                  caught instanceof Error ? caught.message : 'Fix failed',
                ),
              ).toDetail();
        try {
          deps.store.transitionFixJob(fixJob.id, 'failed', detail);
        } catch {
          // Ignore already terminal fix job.
        }
      }
    });
  };

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof EngineError) {
      return sendApiError(reply, req.id, err.code, err.message, {
        retryable: err.retryable,
      });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 413) {
      return sendApiError(
        reply,
        req.id,
        'RESOURCE_LIMIT',
        'Payload exceeds limit',
        {
          statusCode: 413,
        },
      );
    }
    if (status === 400) {
      return sendApiError(
        reply,
        req.id,
        'INVALID_REQUEST',
        'Malformed JSON request',
        {
          statusCode: 400,
        },
      );
    }
    return sendApiError(
      reply,
      req.id,
      'INTERNAL_ERROR',
      'Internal server error',
      {
        statusCode: 500,
      },
    );
  });

  app.get('/api/health', async (_req, reply) => {
    const engineReady = deps.ai.isAvailable() && Boolean(deps.explorer);
    const browserReady = await deps.browser.isAvailable();
    const stellarReady = deps.stellarReady ?? Boolean(deps.registryReader);
    const status =
      engineReady && browserReady && stellarReady ? 'ok' : 'degraded';
    const body = HealthResponseSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status,
      components: {
        engine: engineReady ? 'ready' : 'unavailable',
        browser: browserReady ? 'ready' : 'unavailable',
        stellar: stellarReady ? 'ready' : 'unavailable',
      },
    });
    return reply
      .code(status === 'ok' ? 200 : 503)
      .header('Cache-Control', 'no-store')
      .send(body);
  });

  app.get('/api/scans', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const items = deps.store.listScans(actorId, 25);
    return reply
      .code(200)
      .header('Cache-Control', 'no-store')
      .send({ schemaVersion: SCHEMA_VERSION, items });
  });

  app.post('/api/scans', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const idempotencyKey = requireIdempotencyKey(
      req.headers['idempotency-key'],
    );

    const parsed = ScanRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        req.id,
        'INVALID_REQUEST',
        'Invalid scan request',
        {
          details: parsed.error.issues.slice(0, 20).map((issue) => ({
            path: issue.path.join('.') || 'body',
            code: issue.code,
          })),
        },
      );
    }
    const requestDigest = sha256Hex(
      new TextEncoder().encode(canonicalize(parsed.data)),
    );
    const route = 'POST /api/scans';
    const existing = deps.store.getIdempotency(actorId, route, idempotencyKey);
    if (existing) {
      if (existing.requestDigest !== requestDigest) {
        return sendApiError(
          reply,
          req.id,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key reused with a different request payload',
        );
      }
      const existingJob = JSON.parse(existing.responseJson) as { id: string };
      return reply
        .code(existing.statusCode)
        .header('Location', `/api/scans/${existingJob.id}`)
        .header('Cache-Control', 'no-store')
        .send(existingJob);
    }

    if (!deps.explorer || !deps.ai.isAvailable()) {
      return sendApiError(
        reply,
        req.id,
        'COMPONENT_UNAVAILABLE',
        'Scan engine or AI provider is not available',
      );
    }

    if (activeScans.size >= deps.config.engine.maxConcurrentScans) {
      return sendApiError(
        reply,
        req.id,
        'RESOURCE_LIMIT',
        'Maximum concurrent scan capacity reached',
        { statusCode: 429, retryable: true },
      );
    }

    const auth = await authorizeScanRequest(parsed.data, actorId, {
      allowedOrigins: deps.config.engine.allowedOrigins,
      allowLocalDemoOrigin: deps.config.engine.allowLocalDemoOrigin,
    });
    if (!auth.ok) {
      return sendApiError(reply, req.id, auth.code, auth.message);
    }

    const scanId = createScanId();
    const job = deps.store.createScanWithIdempotency({
      job: {
        schemaVersion: SCHEMA_VERSION,
        id: scanId,
        request: parsed.data,
        status: 'queued',
        createdAt: nowTimestamp(),
        startedAt: null,
        finishedAt: null,
        error: null,
        phase: 'authorization',
        bugCount: 0,
        confirmedBugCount: 0,
      },
      actorId,
      route,
      idempotencyKey,
      requestDigest,
    });

    startBackgroundScan(scanId, actorId, parsed.data);

    return reply
      .code(202)
      .header('Location', `/api/scans/${scanId}`)
      .header('Cache-Control', 'no-store')
      .send(job);
  });

  app.get('/api/scans/:scanId', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const params = req.params as { scanId?: string };
    const idCheck = ScanIdSchema.safeParse(params.scanId);
    if (!idCheck.success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid scanId');
    }
    const scan = deps.store.getScan(idCheck.data, actorId);
    if (!scan) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Scan not found');
    }
    return reply.code(200).header('Cache-Control', 'no-store').send(scan);
  });

  app.get('/api/scans/:scanId/events', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const params = req.params as { scanId?: string };
    const query = req.query as { after?: string };
    const idCheck = ScanIdSchema.safeParse(params.scanId);
    if (!idCheck.success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid scanId');
    }
    const afterRaw = query.after ?? '0';
    if (!/^(0|[1-9][0-9]*)$/.test(afterRaw)) {
      return sendApiError(
        reply,
        req.id,
        'INVALID_REQUEST',
        'Cursor after must be a non-negative integer',
      );
    }
    const after = Number(afterRaw);
    if (!Number.isSafeInteger(after)) {
      return sendApiError(
        reply,
        req.id,
        'INVALID_REQUEST',
        'Invalid after cursor',
      );
    }
    const page = deps.store.getEventsAfter(idCheck.data, actorId, after, 200);
    const body = ScanEventsResponseSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      scanId: idCheck.data,
      after,
      items: page.items,
      nextAfter: page.nextAfter,
      terminal: page.terminal,
    });
    return reply.code(200).header('Cache-Control', 'no-store').send(body);
  });

  app.get('/api/scans/:scanId/bugs', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const params = req.params as { scanId?: string };
    const idCheck = ScanIdSchema.safeParse(params.scanId);
    if (!idCheck.success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid scanId');
    }
    const scan = deps.store.getScan(idCheck.data, actorId);
    if (!scan) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Scan not found');
    }
    const items = deps.store.listBugs(idCheck.data, actorId);
    const body = BugListResponseSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      scanId: idCheck.data,
      items,
    });
    return reply.code(200).header('Cache-Control', 'no-store').send(body);
  });

  app.get('/api/bugs/:bugId', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const params = req.params as { bugId?: string };
    const idCheck = BugIdSchema.safeParse(params.bugId);
    if (!idCheck.success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid bugId');
    }
    const bug = deps.store.getBug(idCheck.data, actorId);
    if (!bug) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Bug not found');
    }
    return reply
      .code(200)
      .header('Cache-Control', 'no-store')
      .send(BugReportSchema.parse(bug));
  });

  app.post('/api/bugs/:bugId/fix', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const idempotencyKey = requireIdempotencyKey(
      req.headers['idempotency-key'],
    );
    const params = req.params as { bugId?: string };
    const idCheck = BugIdSchema.safeParse(params.bugId);
    if (!idCheck.success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid bugId');
    }
    const parsed = FixRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        req.id,
        'INVALID_REQUEST',
        'Invalid fix request',
      );
    }

    const requestDigest = sha256Hex(
      new TextEncoder().encode(canonicalize(parsed.data)),
    );
    const route = `POST /api/bugs/${idCheck.data}/fix`;
    const existing = deps.store.getIdempotency(actorId, route, idempotencyKey);
    if (existing) {
      if (existing.requestDigest !== requestDigest) {
        return sendApiError(
          reply,
          req.id,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key reused with a different fix request',
        );
      }
      return reply
        .code(existing.statusCode)
        .header('Cache-Control', 'no-store')
        .send(JSON.parse(existing.responseJson));
    }

    const bug = deps.store.getBug(idCheck.data, actorId);
    if (!bug) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Bug not found');
    }
    if (bug.status !== 'confirmed') {
      return sendApiError(
        reply,
        req.id,
        'STATE_CONFLICT',
        'Only confirmed bugs with baseline reproduction can be fixed',
      );
    }
    const scan = deps.store.getScan(bug.scanId, actorId);
    if (!scan) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Parent scan not found');
    }
    if (
      parsed.data.baseCommit !== scan.request.repository.baseCommit ||
      parsed.data.reproductionTestSha256 !== bug.reproduction.test.sha256
    ) {
      return sendApiError(
        reply,
        req.id,
        'STATE_CONFLICT',
        'Fix preconditions do not match stored commit or immutable reproduction digest',
      );
    }
    if (
      deps.config.requirePaidRepair &&
      !deps.store.getFundedOrderForBug(bug.id, actorId)
    ) {
      return sendApiError(
        reply,
        req.id,
        'STATE_CONFLICT',
        'A funded escrow repair order is required before repair execution can begin',
      );
    }
    if (!deps.patchEngine) {
      return sendApiError(
        reply,
        req.id,
        'COMPONENT_UNAVAILABLE',
        'Patch engine is not available',
      );
    }

    const fixId = createFixId();
    const fixJob = deps.store.createFixJobWithIdempotency({
      fixJob: {
        schemaVersion: SCHEMA_VERSION,
        id: fixId,
        scanId: scan.id,
        bugId: bug.id,
        status: 'queued',
        createdAt: nowTimestamp(),
        startedAt: null,
        finishedAt: null,
        error: null,
      },
      actorId,
      route,
      idempotencyKey,
      requestDigest,
    });

    startBackgroundFix(fixJob, bug, scan.request);

    return reply.code(202).header('Cache-Control', 'no-store').send(fixJob);
  });

  app.get('/api/proofs/:proofId', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const params = req.params as { proofId?: string };
    const idCheck = Sha256Schema.safeParse(params.proofId);
    if (!idCheck.success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid proofId');
    }
    const bundle = deps.store.getProof(idCheck.data, actorId);
    if (!bundle) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Proof bundle not found');
    }
    const recomputed = hashManifest(bundle.manifest);
    if (recomputed !== idCheck.data) {
      return sendApiError(
        reply,
        req.id,
        'EXECUTION_FAILED',
        'Stored manifest hash failed recomputation check',
        { statusCode: 500 },
      );
    }
    return reply
      .code(200)
      .header('Cache-Control', 'no-store')
      .send(ProofBundleSchema.parse(bundle));
  });

  app.get('/api/verify/:txHash', async (req, reply) => {
    const params = req.params as { txHash?: string };
    const txCheck = Sha256Schema.safeParse(params.txHash);
    if (!txCheck.success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid txHash');
    }
    const bundle = deps.store.getProofByTxHash(txCheck.data);
    if (!bundle) {
      if (!deps.registryReader) {
        return sendApiError(
          reply,
          req.id,
          'COMPONENT_UNAVAILABLE',
          'Stellar registry verification adapter is unavailable',
        );
      }
      return sendApiError(
        reply,
        req.id,
        'NOT_FOUND',
        'No registered proof bundle found for transaction hash',
      );
    }
    const result = await verifyProofBundle({
      bundle,
      artifacts: deps.artifacts,
      ...(deps.registryReader ? { registryReader: deps.registryReader } : {}),
    });
    return reply.code(200).header('Cache-Control', 'no-store').send(result);
  });

  app.get('/api/orders', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const items = deps.store.listRepairOrders(actorId, 25);
    return reply
      .code(200)
      .header('Cache-Control', 'no-store')
      .send({ schemaVersion: SCHEMA_VERSION, items });
  });

  app.post('/api/orders', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const parsed = CreateRepairOrderRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        req.id,
        'INVALID_REQUEST',
        'Invalid repair order request',
      );
    }
    const bug = deps.store.getBug(parsed.data.bugId, actorId);
    if (!bug) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Unknown bug');
    }
    const scan = deps.store.getScan(bug.scanId, actorId);
    if (!scan) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Unknown scan');
    }
    const now = nowTimestamp();
    const amountStroops = parsed.data.amountStroops ?? '50000000';
    const xlmDisplay = `${(Number(amountStroops) / 10_000_000).toFixed(2)} XLM`;
    const order = RepairOrderSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id: `ord_${randomUUID().replaceAll('-', '').slice(0, 16)}`,
      scanId: scan.id,
      bugId: bug.id,
      actorId,
      developerAccount: parsed.data.developerAccount ?? null,
      providerAccount:
        process.env['LABUG_PROVIDER_ACCOUNT'] ??
        'GARAMJV2YXED7GJYFVVFXAKBRI5X3CXY5FY26UCXH4MJMPGUXAN73I6R',
      escrowContractId: process.env['LABUG_ESCROW_CONTRACT_ID'] ?? null,
      registryContractId:
        process.env['LABUG_REGISTRY_CONTRACT_ID'] ??
        'CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ',
      pricing: {
        currency: 'XLM',
        tokenAddress:
          'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
        decimals: 7,
        amountStroops,
        displayAmount: xlmDisplay,
        disputeWindowSeconds: 3600,
      },
      repository: scan.request.repository,
      reproHash: bug.reproduction?.test.sha256 ?? null,
      patchHash: null,
      proofId: null,
      sabotageSummary: {
        original: bug.reproduction ? 'failed' : 'not-run',
        patched: 'not-run',
        removed: 'not-run',
        restored: 'not-run',
      },
      status: 'awaiting-funding',
      deadlineAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      createdAt: now,
      updatedAt: now,
      escrowTxHash: null,
      settlementTxHash: null,
      refundTxHash: null,
      disputeReason: null,
    });
    deps.store.createRepairOrder(order);
    return reply.code(201).header('Cache-Control', 'no-store').send(order);
  });

  app.get('/api/orders/:orderId', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const { orderId } = req.params as { orderId: string };
    if (!OrderIdSchema.safeParse(orderId).success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid order ID');
    }
    const order = deps.store.getRepairOrder(orderId, actorId);
    if (!order) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Unknown repair order');
    }
    return reply.code(200).header('Cache-Control', 'no-store').send(order);
  });

  app.post('/api/orders/:orderId/escrow', async (req, reply) => {
    const actorId = authenticate(req.headers.authorization, req.headers.cookie);
    const { orderId } = req.params as { orderId: string };
    if (!OrderIdSchema.safeParse(orderId).success) {
      return sendApiError(reply, req.id, 'INVALID_REQUEST', 'Invalid order ID');
    }
    const order = deps.store.getRepairOrder(orderId, actorId);
    if (!order) {
      return sendApiError(reply, req.id, 'NOT_FOUND', 'Unknown repair order');
    }
    const parsed = RecordEscrowActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        req.id,
        'INVALID_REQUEST',
        'Invalid escrow action',
      );
    }
    const now = nowTimestamp();
    const { action, transactionHash, developerAccount, disputeReason } =
      parsed.data;

    if (action === 'fund') {
      if (order.status !== 'awaiting-funding' || !transactionHash) {
        return sendApiError(
          reply,
          req.id,
          'STATE_CONFLICT',
          'Funding requires awaiting-funding state and a transaction hash',
        );
      }
      if (!deps.escrowVerifier) {
        return sendApiError(
          reply,
          req.id,
          'COMPONENT_UNAVAILABLE',
          'Stellar escrow verification adapter is unavailable',
        );
      }
      const verification = await deps.escrowVerifier({
        orderId: order.id,
        transactionHash,
        expectedStatus: 'Funded',
        expectedToken: order.pricing.tokenAddress,
        expectedAmount: order.pricing.amountStroops,
        expectedProvider: order.providerAccount,
        expectedDeveloper: developerAccount ?? order.developerAccount,
      });
      if (!verification.ok) {
        return sendApiError(
          reply,
          req.id,
          'STATE_CONFLICT',
          verification.reason,
        );
      }
      const updated = deps.store.updateRepairOrder({
        ...order,
        status: 'funded',
        developerAccount: developerAccount ?? order.developerAccount,
        escrowTxHash: transactionHash,
        updatedAt: now,
      });
      return reply.code(200).header('Cache-Control', 'no-store').send(updated);
    }

    if (action === 'accept') {
      if (order.status !== 'evidence-submitted' || !transactionHash) {
        return sendApiError(
          reply,
          req.id,
          'STATE_CONFLICT',
          'Acceptance requires submitted evidence and a settlement transaction hash',
        );
      }
      if (!deps.escrowVerifier) {
        return sendApiError(
          reply,
          req.id,
          'COMPONENT_UNAVAILABLE',
          'Stellar escrow verification adapter is unavailable',
        );
      }
      const verification = await deps.escrowVerifier({
        orderId: order.id,
        transactionHash,
        expectedStatus: 'Settled',
        expectedToken: order.pricing.tokenAddress,
        expectedAmount: order.pricing.amountStroops,
        expectedProvider: order.providerAccount,
        expectedDeveloper: order.developerAccount,
      });
      if (!verification.ok) {
        return sendApiError(
          reply,
          req.id,
          'STATE_CONFLICT',
          verification.reason,
        );
      }
      const updated = deps.store.updateRepairOrder({
        ...order,
        status: 'settled',
        settlementTxHash: transactionHash,
        updatedAt: now,
      });
      return reply.code(200).header('Cache-Control', 'no-store').send(updated);
    }

    if (action === 'dispute') {
      if (order.status !== 'evidence-submitted') {
        return sendApiError(
          reply,
          req.id,
          'STATE_CONFLICT',
          'Dispute is only allowed after evidence submission',
        );
      }
      const updated = deps.store.updateRepairOrder({
        ...order,
        status: 'disputed',
        disputeReason: disputeReason ?? 'Developer disputed repair evidence',
        updatedAt: now,
      });
      return reply.code(200).header('Cache-Control', 'no-store').send(updated);
    }

    if (
      !['funded', 'failed', 'disputed'].includes(order.status) ||
      !transactionHash
    ) {
      return sendApiError(
        reply,
        req.id,
        'STATE_CONFLICT',
        'Refund requires funded, failed, or disputed state and a refund transaction hash',
      );
    }
    if (!deps.escrowVerifier) {
      return sendApiError(
        reply,
        req.id,
        'COMPONENT_UNAVAILABLE',
        'Stellar escrow verification adapter is unavailable',
      );
    }
    const verification = await deps.escrowVerifier({
      orderId: order.id,
      transactionHash,
      expectedStatus: 'Refunded',
      expectedToken: order.pricing.tokenAddress,
      expectedAmount: order.pricing.amountStroops,
      expectedProvider: order.providerAccount,
      expectedDeveloper: order.developerAccount,
    });
    if (!verification.ok) {
      return sendApiError(reply, req.id, 'STATE_CONFLICT', verification.reason);
    }
    const updated = deps.store.updateRepairOrder({
      ...order,
      status: 'refunded',
      refundTxHash: transactionHash,
      updatedAt: now,
    });
    return reply.code(200).header('Cache-Control', 'no-store').send(updated);
  });

  app.addHook('onClose', async () => {
    for (const controller of abortControllers.values()) {
      controller.abort();
    }
    abortControllers.clear();
    deps.store.close();
  });

  return app;
}
