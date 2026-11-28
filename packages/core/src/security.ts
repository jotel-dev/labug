import { lookup } from 'node:dns/promises';
import { existsSync, realpathSync } from 'node:fs';
import { isIP } from 'node:net';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import {
  SafePathSchema,
  ScanRequestSchema,
  type ScanRequest,
} from '@labug/shared/v1';

export const LOCAL_DEMO_ORIGIN = 'http://127.0.0.1:3001' as const;

export interface DnsResolver {
  resolveAddresses(hostname: string): Promise<readonly string[]>;
}

export const nodeDnsResolver: DnsResolver = {
  async resolveAddresses(hostname: string): Promise<readonly string[]> {
    const records = await lookup(hostname, { all: true, verbatim: true });
    return records.map((entry) => entry.address);
  },
};

export interface ServerTargetPolicy {
  readonly allowedOrigins: readonly string[];
  readonly allowLocalDemoOrigin: boolean;
}

export type TargetAuthorizationResult =
  | {
      readonly ok: true;
      readonly origin: string;
      readonly hostname: string;
      readonly pinnedIps: readonly string[];
      readonly isLocalDemo: boolean;
    }
  | {
      readonly ok: false;
      readonly code: 'UNAUTHORIZED_TARGET' | 'INVALID_REQUEST';
      readonly message: string;
    };

/** Redact credentials, API keys, Stellar secret seeds, and explicit secrets before logs/prompts/artifacts. */
export function redactSecrets(
  input: string,
  extraSecrets: readonly string[] = [],
): string {
  let output = input;
  for (const secret of extraSecrets) {
    if (secret.length >= 6) {
      output = output.replaceAll(secret, '[REDACTED]');
    }
  }
  output = output
    .replace(/sk-ant-[A-Za-z0-9_-]{8,}/g, '[REDACTED_ANTHROPIC_KEY]')
    .replace(/gsk_[A-Za-z0-9_-]{8,}/g, '[REDACTED_GROQ_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/sk-or-[A-Za-z0-9_-]{8,}/g, '[REDACTED_OPENROUTER_KEY]')
    .replace(/\bS[A-Z2-7]{55}\b/g, '[REDACTED_STELLAR_SECRET]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(
      /(https?:\/\/)([^/\s:@]+):([^/\s@]+)@/gi,
      '$1[REDACTED]:[REDACTED]@',
    )
    .replace(
      /\b([A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD|PRIVATE_KEY)[A-Z0-9_]*)\s*([:=])\s*([^\s,'";]+)/gi,
      '$1$2[REDACTED]',
    );
  return output;
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  if (
    nums[0] === undefined ||
    nums[1] === undefined ||
    nums[2] === undefined ||
    nums[3] === undefined
  ) {
    return null;
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isPrivateIpv4(
  octets: readonly [number, number, number, number],
): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && octets[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

/** Return true for loopback, private, link-local, metadata, unspecified, multicast, or IPv4-mapped reserved IPs. */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  const version = isIP(ip);
  if (version === 4) {
    const octets = parseIpv4Octets(ip);
    return octets === null ? true : isPrivateIpv4(octets);
  }
  if (version === 6) {
    const zoneStripped = ip.split('%')[0] ?? ip;
    if (zoneStripped === '::' || zoneStripped === '::1') return true;
    const mappedV4 = zoneStripped.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedV4?.[1]) {
      const octets = parseIpv4Octets(mappedV4[1]);
      return octets === null ? true : isPrivateIpv4(octets);
    }
    const mappedHex = zoneStripped.match(
      /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/,
    );
    if (mappedHex?.[1] && mappedHex[2]) {
      const hi = Number.parseInt(mappedHex[1], 16);
      const lo = Number.parseInt(mappedHex[2], 16);
      return isPrivateIpv4([
        (hi >> 8) & 0xff,
        hi & 0xff,
        (lo >> 8) & 0xff,
        lo & 0xff,
      ]);
    }
    const firstHextet = Number.parseInt(zoneStripped.split(':')[0] || '0', 16);
    if (Number.isNaN(firstHextet)) return true;
    // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast), 100::/64 (discard)
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    if (zoneStripped.startsWith('100:')) return true;
    if (zoneStripped.startsWith('2001:db8:')) return true;
    return false;
  }
  return true;
}

/** Validate a request's target, principal binding, authorization window, server allowlist, and resolved DNS. */
export async function authorizeScanRequest(
  rawRequest: unknown,
  authenticatedActorId: string,
  serverPolicy: ServerTargetPolicy,
  dnsResolver: DnsResolver = nodeDnsResolver,
  nowMs: number = Date.now(),
): Promise<TargetAuthorizationResult> {
  const parsed = ScanRequestSchema.safeParse(rawRequest);
  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_REQUEST',
      message: 'Scan request failed schema validation',
    };
  }
  const request: ScanRequest = parsed.data;
  if (request.authorization.actorId !== authenticatedActorId) {
    return {
      ok: false,
      code: 'UNAUTHORIZED_TARGET',
      message: 'Authorization actor does not match authenticated principal',
    };
  }
  const grantedMs = Date.parse(request.authorization.grantedAt);
  const expiresMs = Date.parse(request.authorization.expiresAt);
  if (nowMs < grantedMs || nowMs >= expiresMs) {
    return {
      ok: false,
      code: 'UNAUTHORIZED_TARGET',
      message: 'Scan authorization is not active at current time',
    };
  }

  const target = new URL(request.targetUrl);
  const isLocalDemo =
    target.origin === LOCAL_DEMO_ORIGIN &&
    request.authorization.localDemoOrigin === LOCAL_DEMO_ORIGIN;

  if (isLocalDemo) {
    if (!serverPolicy.allowLocalDemoOrigin) {
      return {
        ok: false,
        code: 'UNAUTHORIZED_TARGET',
        message: 'Local demo origin is not enabled by server policy',
      };
    }
    return {
      ok: true,
      origin: target.origin,
      hostname: target.hostname,
      pinnedIps: ['127.0.0.1'],
      isLocalDemo: true,
    };
  }

  for (const origin of request.authorization.allowedOrigins) {
    if (!serverPolicy.allowedOrigins.includes(origin)) {
      return {
        ok: false,
        code: 'UNAUTHORIZED_TARGET',
        message: 'Requested origin is outside server allowlist',
      };
    }
  }

  return validateNavigationTarget(
    request.targetUrl,
    request.authorization.allowedOrigins,
    false,
    dnsResolver,
  );
}

/** Validate every browser navigation, redirect, frame, or subrequest destination against SSRF & allowlists. */
export async function validateNavigationTarget(
  urlString: string,
  allowedOrigins: readonly string[],
  allowLocalDemo: boolean,
  dnsResolver: DnsResolver = nodeDnsResolver,
): Promise<TargetAuthorizationResult> {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return {
      ok: false,
      code: 'UNAUTHORIZED_TARGET',
      message: 'Malformed navigation URL rejected',
    };
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    return {
      ok: false,
      code: 'UNAUTHORIZED_TARGET',
      message: `Unsupported URL protocol ${url.protocol}`,
    };
  }
  if (url.username || url.password) {
    return {
      ok: false,
      code: 'UNAUTHORIZED_TARGET',
      message: 'Credential-bearing URLs are forbidden',
    };
  }
  if (!allowedOrigins.includes(url.origin)) {
    return {
      ok: false,
      code: 'UNAUTHORIZED_TARGET',
      message: 'Destination origin is outside authorized scan scope',
    };
  }
  if (url.origin === LOCAL_DEMO_ORIGIN && allowLocalDemo) {
    return {
      ok: true,
      origin: url.origin,
      hostname: url.hostname,
      pinnedIps: ['127.0.0.1'],
      isLocalDemo: true,
    };
  }

  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        code: 'UNAUTHORIZED_TARGET',
        message: 'Literal private or reserved IP address rejected',
      };
    }
    return {
      ok: true,
      origin: url.origin,
      hostname: host,
      pinnedIps: [host],
      isLocalDemo: false,
    };
  }

  let addresses: readonly string[];
  try {
    addresses = await dnsResolver.resolveAddresses(host);
  } catch {
    return {
      ok: false,
      code: 'UNAUTHORIZED_TARGET',
      message: 'Authoritative DNS resolution failed for target host',
    };
  }
  if (addresses.length === 0) {
    return {
      ok: false,
      code: 'UNAUTHORIZED_TARGET',
      message: 'Target host resolved to no addresses',
    };
  }
  for (const addr of addresses) {
    if (isPrivateOrReservedIp(addr)) {
      return {
        ok: false,
        code: 'UNAUTHORIZED_TARGET',
        message:
          'Target host resolved to a private or reserved network address',
      };
    }
  }
  return {
    ok: true,
    origin: url.origin,
    hostname: host,
    pinnedIps: addresses,
    isLocalDemo: false,
  };
}

/** Resolve a relative path inside a workspace root, blocking traversal, symlink escapes, and immutable files. */
export function resolveSafeWorkspacePath(
  workspaceRoot: string,
  relativePosixPath: string,
  immutablePaths: readonly string[] = [],
): string {
  const safePath = SafePathSchema.parse(relativePosixPath);
  if (immutablePaths.includes(safePath)) {
    throw new Error(`Path is immutable and cannot be modified: ${safePath}`);
  }
  const rootReal = realpathSync(resolve(workspaceRoot));
  const candidate = resolve(rootReal, ...safePath.split('/'));

  // Walk up to the deepest existing ancestor to defeat symlink escapes even for new files.
  let probe = candidate;
  const suffixParts: string[] = [];
  while (!existsSync(probe)) {
    const parent = dirname(probe);
    if (parent === probe) {
      throw new Error('Could not resolve existing workspace ancestor');
    }
    suffixParts.unshift(relative(parent, probe));
    probe = parent;
  }
  const realAncestor = realpathSync(probe);
  const relFromRoot = relative(rootReal, realAncestor);
  if (relFromRoot.startsWith('..') || isAbsolute(relFromRoot)) {
    throw new Error(`Symlink escape rejected for path: ${safePath}`);
  }
  const finalPath = resolve(realAncestor, ...suffixParts);
  const finalRel = relative(rootReal, finalPath);
  if (finalRel.startsWith('..') || isAbsolute(finalRel)) {
    throw new Error(`Path escapes workspace root: ${safePath}`);
  }
  return finalPath;
}

export type CommandTemplateName =
  | 'node-test'
  | 'git-diff'
  | 'git-apply-check'
  | 'git-bisect'
  | 'git-checkout';

const SAFE_ARG_PATTERN = /^[A-Za-z0-9_./:@=+-]{1,200}$/;

const FORBIDDEN_GIT_FLAGS = [
  'core.hookspath',
  'core.fsmonitor',
  'uploadpack',
  'receivepack',
  'protocol.ext',
];

/** Validate an allowlisted command template and argument array before sandboxed execution. */
export function validateCommandArgs(
  template: CommandTemplateName,
  args: readonly string[],
): { readonly executable: string; readonly args: readonly string[] } {
  for (const arg of args) {
    if (!SAFE_ARG_PATTERN.test(arg) || arg.includes('..')) {
      throw new Error(`Unsafe command argument rejected`);
    }
    const lower = arg.toLowerCase();
    for (const forbidden of FORBIDDEN_GIT_FLAGS) {
      if (lower.includes(forbidden)) {
        throw new Error(`Forbidden git configuration flag rejected`);
      }
    }
  }
  switch (template) {
    case 'node-test':
      return { executable: 'node', args: ['--test', ...args] };
    case 'git-diff':
      return {
        executable: 'git',
        args: ['-c', 'core.hooksPath=/dev/null', 'diff', ...args],
      };
    case 'git-apply-check':
      return {
        executable: 'git',
        args: ['-c', 'core.hooksPath=/dev/null', 'apply', '--check', ...args],
      };
    case 'git-bisect':
      return {
        executable: 'git',
        args: ['-c', 'core.hooksPath=/dev/null', 'bisect', ...args],
      };
    case 'git-checkout':
      return {
        executable: 'git',
        args: ['-c', 'core.hooksPath=/dev/null', 'checkout', ...args],
      };
  }
}
