/** Public frontend configuration only. These are not shared wire types or credentials. */
export type SourceMode = 'api' | 'fixture';
export type WebConfiguration = Readonly<{
  apiBaseUrl: string;
  defaultMode: SourceMode;
  timeoutMs: number;
  readRetries: number;
}>;
export function apiBaseUrl(value = '/api'): string {
  if (value === '/api') return value;
  try {
    const url = new URL(value);
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    if (
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username ||
      url.password ||
      value.includes('?') ||
      value.includes('#') ||
      !['/', '/api', '/api/'].includes(url.pathname) ||
      /[\\\s%]/.test(value) ||
      value.includes('..')
    )
      throw new Error();
    return `${url.origin}/api`;
  } catch {
    throw new Error(
      'LABUG_API_URL must be /api or an HTTPS backend origin with optional /api. HTTP is permitted only for an explicitly configured loopback backend. Credentials, query strings and other paths are forbidden.',
    );
  }
}
export function resolveSourceMode(
  value: string | string[] | undefined,
  fallback: SourceMode = 'api',
): SourceMode {
  if (value === undefined) return fallback;
  return value === 'fixture' ? 'fixture' : 'api';
}
export function webConfiguration(
  env: Readonly<Record<string, string | undefined>>,
): WebConfiguration {
  const mode = env['LABUG_WEB_MODE'] ?? 'api';
  if (mode !== 'api' && mode !== 'fixture')
    throw new Error('LABUG_WEB_MODE must be api or fixture.');
  function integer(name: string, fallback: number, min: number, max: number) {
    const raw = env[name];
    const value =
      raw === undefined ? fallback : /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(value) || value < min || value > max)
      throw new Error(`${name} is outside its supported range.`);
    return value;
  }
  return {
    apiBaseUrl: apiBaseUrl(env['LABUG_API_URL']),
    defaultMode: mode,
    timeoutMs: integer('LABUG_API_TIMEOUT_MS', 10_000, 1000, 30_000),
    readRetries: integer('LABUG_API_READ_RETRIES', 0, 0, 2),
  };
}
