import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  ApiErrorSchema,
  BugIdSchema,
  BugListResponseSchema,
  BugReportSchema,
  FixJobSchema,
  HealthResponseSchema,
  OrderIdSchema,
  ProofBundleSchema,
  RepairOrderListResponseSchema,
  RepairOrderSchema,
  SCHEMA_VERSION,
  ScanEventsResponseSchema,
  ScanIdSchema,
  ScanJobSchema,
  ScanListResponseSchema,
  Sha256Schema,
  VerificationResultSchema,
  type ApiError,
} from '@labug/shared/v1';

/** Server-only owner access, separate from the public HTTP configuration. */
export type BridgeConfiguration = Readonly<{
  mode: 'local' | 'remote';
  origin: string;
  backend: string;
  token: string;
  username: string;
  password: string;
  executionVerified: boolean;
}>;

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '[::1]' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

export function bridgeConfiguration(
  env: Readonly<Record<string, string | undefined>>,
): BridgeConfiguration | null {
  const localEnabled = env['LABUG_LOCAL_BRIDGE'] === 'enabled';
  const remoteEnabled = env['LABUG_REMOTE_BRIDGE'] === 'enabled';
  if (!localEnabled && !remoteEnabled) return null;

  const mode = localEnabled ? ('local' as const) : ('remote' as const);
  const origin =
    env['LABUG_BRIDGE_ORIGIN'] ??
    (mode === 'local' ? 'http://127.0.0.1:3000' : '');
  const backend =
    env['LABUG_BACKEND_URL'] ??
    (mode === 'local' ? 'http://127.0.0.1:3002' : '');

  for (const value of [origin, backend]) {
    if (!value) {
      throw new Error('Bridge origin and backend URL are required.');
    }
    const url = new URL(value);
    if (mode === 'local') {
      if (
        url.protocol !== 'http:' ||
        url.hostname !== '127.0.0.1' ||
        url.origin !== value ||
        !url.port ||
        url.port === '3001'
      )
        throw new Error(
          'The local bridge requires exact numeric loopback origins.',
        );
    } else {
      if (
        url.protocol !== 'https:' ||
        url.origin !== value ||
        url.username ||
        url.password ||
        isPrivateOrLoopbackHost(url.hostname)
      )
        throw new Error(
          'The remote bridge requires exact public HTTPS origins.',
        );
    }
  }
  if (origin === backend)
    throw new Error('The backend must have its own origin.');
  const token = env['LABUG_BACKEND_TOKEN'] ?? '';
  const username = env['LABUG_BRIDGE_USERNAME'] ?? 'member-1';
  const password = env['LABUG_BRIDGE_PASSWORD'] ?? '';
  if (
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(username) ||
    !/^[\x21-\x7e]{16,256}$/.test(token) ||
    !/^[\x21-\x7e]{24,256}$/.test(password) ||
    password === token ||
    [token, password].some((value) => /placeholder|changeme|^</i.test(value))
  )
    throw new Error(
      'The bridge needs distinct private owner and backend credentials.',
    );
  return {
    mode,
    origin,
    backend,
    token,
    username,
    password,
    executionVerified: env['LABUG_EXECUTION_VERIFIED'] === 'true',
  };
}

function failure(
  status: number,
  code: ApiError['error']['code'],
  message: string,
  authenticate = false,
) {
  return Response.json(
    ApiErrorSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      requestId: `web_${randomUUID().replaceAll('-', '')}`,
      error: { code, message, retryable: false, details: [] },
    }),
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        Vary: 'Origin, Sec-Fetch-Site, Authorization',
        ...(authenticate
          ? {
              'WWW-Authenticate':
                'Basic realm="Labug local owner", charset="UTF-8"',
            }
          : {}),
      },
    },
  );
}

function authenticated(request: Request, config: BridgeConfiguration) {
  const raw = request.headers.get('authorization') ?? '';
  if (!/^Basic [A-Za-z0-9+/=]{1,2048}$/.test(raw)) return false;
  const encoded = raw.slice(6);
  const decoded = Buffer.from(encoded, 'base64');
  if (decoded.toString('base64') !== encoded) return false;
  const digest = (value: string | Uint8Array) =>
    createHash('sha256').update(value).digest();
  return timingSafeEqual(
    digest(decoded),
    digest(`${config.username}:${config.password}`),
  );
}

function endpoint(url: URL, method: string) {
  if (url.pathname === '/connect' && method === 'GET' && !url.search)
    return { path: '/connect', kind: 'connect' as const };
  const segments = url.pathname.split('/').slice(2);
  if (!url.pathname.startsWith('/api/') || /[%\\]/.test(url.pathname))
    return null;
  const [area, id, action] = segments;
  if (url.search && !(area === 'scans' && action === 'events')) return null;
  if (segments.length === 1 && area === 'health' && method === 'GET')
    return {
      path: '/health',
      schema: HealthResponseSchema,
      kind: 'read' as const,
    };
  if (segments.length === 1 && area === 'scans' && method === 'GET')
    return {
      path: '/scans',
      schema: ScanListResponseSchema,
      kind: 'read' as const,
    };
  if (segments.length === 1 && area === 'scans' && method === 'POST')
    return { path: '/scans', kind: 'mutation' as const };
  if (area === 'scans' && ScanIdSchema.safeParse(id).success) {
    if (segments.length === 2 && method === 'GET')
      return {
        path: `/scans/${id}`,
        schema: ScanJobSchema,
        kind: 'read' as const,
      };
    if (segments.length === 3 && method === 'GET') {
      if (action === 'bugs' && !url.search)
        return {
          path: `/scans/${id}/bugs`,
          schema: BugListResponseSchema,
          kind: 'read' as const,
        };
      if (action === 'events') {
        const entries = [...url.searchParams];
        const cursor = url.searchParams.get('after') ?? '0';
        if (
          entries.length > 1 ||
          entries.some(([key]) => key !== 'after') ||
          !/^(0|[1-9][0-9]*)$/.test(cursor) ||
          !Number.isSafeInteger(Number(cursor))
        )
          return null;
        return {
          path: `/scans/${id}/events?after=${cursor}`,
          schema: ScanEventsResponseSchema,
          kind: 'read' as const,
        };
      }
    }
  }
  if (area === 'orders') {
    if (segments.length === 1 && method === 'GET')
      return {
        path: '/orders',
        schema: RepairOrderListResponseSchema,
        kind: 'read' as const,
      };
    if (segments.length === 1 && method === 'POST')
      return {
        path: '/orders',
        schema: RepairOrderSchema,
        kind: 'mutation' as const,
      };
    if (
      segments.length === 2 &&
      OrderIdSchema.safeParse(id).success &&
      method === 'GET'
    )
      return {
        path: `/orders/${id}`,
        schema: RepairOrderSchema,
        kind: 'read' as const,
      };
    if (
      segments.length === 3 &&
      OrderIdSchema.safeParse(id).success &&
      segments[2] === 'escrow' &&
      method === 'POST'
    )
      return {
        path: `/orders/${id}/escrow`,
        schema: RepairOrderSchema,
        kind: 'mutation' as const,
      };
  }
  if (area === 'bugs' && BugIdSchema.safeParse(id).success) {
    if (segments.length === 2 && method === 'GET')
      return {
        path: `/bugs/${id}`,
        schema: BugReportSchema,
        kind: 'read' as const,
      };
    if (segments.length === 3 && action === 'fix' && method === 'POST')
      return { path: `/bugs/${id}/fix`, kind: 'mutation' as const };
  }
  if (
    segments.length === 2 &&
    Sha256Schema.safeParse(id).success &&
    method === 'GET'
  ) {
    if (area === 'proofs')
      return {
        path: `/proofs/${id}`,
        schema: ProofBundleSchema,
        kind: 'read' as const,
      };
    if (area === 'verify')
      return {
        path: `/verify/${id}`,
        schema: VerificationResultSchema,
        kind: 'read' as const,
      };
  }
  return null;
}

async function boundedJson(response: Response, signal: AbortSignal) {
  if (
    !response.body ||
    !response.headers.get('content-type')?.startsWith('application/json')
  )
    throw new Error('Invalid backend content');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const item = await reader.read();
      if (item.done) break;
      length += item.value.byteLength;
      if (length > 1_048_576)
        throw new Error('Backend body exceeds display limit');
      chunks.push(item.value);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(
      Buffer.concat(chunks),
    );
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function containsCredential(
  value: unknown,
  secrets: readonly string[],
): boolean {
  if (typeof value === 'string')
    return secrets.some((secret) => value.includes(secret));
  if (Array.isArray(value))
    return value.some((item) => containsCredential(item, secrets));
  if (value !== null && typeof value === 'object')
    return Object.entries(value).some(
      ([key, item]) =>
        containsCredential(key, secrets) || containsCredential(item, secrets),
    );
  return false;
}

/** Local-only, authenticated read bridge. Mutations remain fail-closed until execution is verified. */
export async function backendBridge(
  request: Request,
  configuration: () => BridgeConfiguration | null,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  let config: BridgeConfiguration | null;
  try {
    config = configuration();
  } catch {
    config = null;
  }
  if (!config)
    return failure(
      503,
      'COMPONENT_UNAVAILABLE',
      'The local backend connection is not configured. Fixture mode is available separately.',
    );
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  const expectedProto = new URL(config.origin).protocol.replace(':', '');
  if (
    // Next may reconstruct an internal Request URL using localhost. The exact
    // incoming Host plus Origin/forwarding guards bind the public origin.
    request.headers.get('host') !== new URL(config.origin).host ||
    (origin !== null && origin !== config.origin) ||
    (site !== null && site !== 'same-origin' && site !== 'none') ||
    (request.method === 'POST' && origin !== config.origin) ||
    request.headers.has('forwarded') ||
    (request.headers.has('x-forwarded-host') &&
      request.headers.get('x-forwarded-host') !==
        new URL(config.origin).host) ||
    (request.headers.has('x-forwarded-proto') &&
      request.headers.get('x-forwarded-proto') !== expectedProto)
  )
    return failure(
      403,
      'UNAUTHORIZED_TARGET',
      'Backend access requires the configured local web origin.',
    );
  const route = endpoint(url, request.method);
  if (!route)
    return failure(
      404,
      'NOT_FOUND',
      'This backend operation is not supported.',
    );
  // Public health/verification operations never receive a backend token.
  const isPublic =
    route.path === '/health' || route.path.startsWith('/verify/');
  if (!isPublic && !authenticated(request, config))
    return failure(
      401,
      'UNAUTHENTICATED',
      'Connect using the local owner credentials.',
      true,
    );
  if (route.kind === 'connect')
    return new Response(null, {
      status: 303,
      headers: { Location: '/dashboard?mode=api', 'Cache-Control': 'no-store' },
    });
  if (route.kind === 'mutation') {
    if (!config.executionVerified) {
      return failure(
        503,
        'COMPONENT_UNAVAILABLE',
        'Live scan and fix execution is blocked until the restricted browser and execution runner are verified. No job was submitted.',
      );
    }
    const idempotencyKey = request.headers.get('idempotency-key') ?? '';
    if (!/^[A-Za-z0-9._~:-]{1,128}$/.test(idempotencyKey)) {
      return failure(
        400,
        'INVALID_REQUEST',
        'Valid Idempotency-Key header is required.',
      );
    }
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, 'utf8') > 65_536) {
      return failure(
        413,
        'INVALID_REQUEST',
        'Request body exceeds 64 KiB limit.',
      );
    }
    const mutationSchema =
      route.path === '/scans' ? ScanJobSchema : FixJobSchema;
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(10_000),
    ]);
    try {
      const response = await fetcher(`${config.backend}/api${route.path}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.token}`,
          'Idempotency-Key': idempotencyKey,
        },
        body: rawBody,
        signal,
        redirect: 'error',
        cache: 'no-store',
        credentials: 'omit',
      });
      const text = await boundedJson(response, signal);
      if (
        [config.token, config.password].some((secret) => text.includes(secret))
      )
        throw new Error('Backend response contains a credential');
      const data: unknown = JSON.parse(text);
      if (containsCredential(data, [config.token, config.password]))
        throw new Error('Backend JSON contains a credential');
      if (!response.ok) {
        const parsed = ApiErrorSchema.safeParse(data);
        if (!parsed.success || response.status < 400 || response.status > 599)
          throw new Error('Invalid backend error');
        return Response.json(parsed.data, {
          status: response.status,
          headers: {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
      const parsed = mutationSchema.safeParse(data);
      if (!parsed.success) throw new Error('Invalid backend mutation response');
      return Response.json(parsed.data, {
        status: response.status,
        headers: {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return failure(
        signal.aborted ? 504 : 502,
        signal.aborted ? 'TIMEOUT' : 'UPSTREAM_FAILED',
        signal.aborted
          ? 'The backend request ended before a response was accepted.'
          : 'The backend response is unavailable or invalid. No fixture data was substituted.',
      );
    }
  }
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
  try {
    const response = await fetcher(`${config.backend}/api${route.path}`, {
      method: 'GET',
      headers: isPublic
        ? { Accept: 'application/json' }
        : {
            Accept: 'application/json',
            Authorization: `Bearer ${config.token}`,
          },
      signal,
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
    });
    const text = await boundedJson(response, signal);
    if ([config.token, config.password].some((secret) => text.includes(secret)))
      throw new Error('Backend response contains a credential');
    const data: unknown = JSON.parse(text);
    // Inspect decoded strings too: JSON escaping must not bypass the secret boundary.
    if (containsCredential(data, [config.token, config.password]))
      throw new Error('Backend JSON contains a credential');
    const degraded =
      route.path === '/health' &&
      response.status === 503 &&
      HealthResponseSchema.safeParse(data).success;
    if (!response.ok && !degraded) {
      const parsed = ApiErrorSchema.safeParse(data);
      if (!parsed.success || response.status < 400 || response.status > 599)
        throw new Error('Invalid backend error');
      return Response.json(parsed.data, {
        status: response.status,
        headers: {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    const parsed = route.schema.safeParse(data);
    if (!parsed.success) throw new Error('Invalid backend response');
    return Response.json(parsed.data, {
      status: response.status,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return failure(
      signal.aborted ? 504 : 502,
      signal.aborted ? 'TIMEOUT' : 'UPSTREAM_FAILED',
      signal.aborted
        ? 'The backend request ended before a response was accepted.'
        : 'The backend response is unavailable or invalid. No fixture data was substituted.',
    );
  }
}
