import { webConfiguration, resolveSourceMode } from './api-config.ts';
/** Explicit allowlist: no secret or whole environment object crosses the server/client boundary. */
export function publicWebConfiguration() {
  return webConfiguration({
    LABUG_API_URL: process.env['LABUG_API_URL'],
    LABUG_WEB_MODE: process.env['LABUG_WEB_MODE'],
    LABUG_API_TIMEOUT_MS: process.env['LABUG_API_TIMEOUT_MS'],
    LABUG_API_READ_RETRIES: process.env['LABUG_API_READ_RETRIES'],
  });
}
export function configuredSourceMode(value: string | string[] | undefined) {
  return resolveSourceMode(value, publicWebConfiguration().defaultMode);
}
