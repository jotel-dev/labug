import { z } from 'zod';
import { IdentifierSchema, OriginSchema } from '@labug/shared/v1';
import {
  EngineConfigSchema,
  loadEngineConfig,
  type EngineConfig,
} from '@labug/core';

export const ApiConfigSchema = z.strictObject({
  host: z.string().min(1).max(120),
  port: z.number().int().min(0).max(65535),
  databasePath: z.string().min(1).max(512),
  corsOrigins: z.array(OriginSchema).max(32),
  authTokens: z.record(z.string().min(16), IdentifierSchema),
  sessionSecret: z.string().min(16).nullable(),
  requirePaidRepair: z.boolean().optional(),
  engine: EngineConfigSchema,
});

export type ApiConfig = z.infer<typeof ApiConfigSchema>;

/** Load validated Fastify API configuration without exposing secret tokens in serialized errors. */
export function loadApiConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ApiConfig {
  const engine: EngineConfig = loadEngineConfig(env);
  const rawCors = (env['LABUG_CORS_ORIGINS'] ?? 'http://127.0.0.1:3000')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  let authTokens: Record<string, string> = {};
  const rawTokens = env['LABUG_API_TOKENS']?.trim();
  if (rawTokens) {
    const parsed: unknown = JSON.parse(rawTokens);
    authTokens = z.record(z.string().min(16), IdentifierSchema).parse(parsed);
  }

  const rawSessionSecret = env['LABUG_SESSION_SECRET']?.trim() ?? '';
  const sessionSecret =
    rawSessionSecret.length >= 16 && !rawSessionSecret.startsWith('<')
      ? rawSessionSecret
      : null;

  return ApiConfigSchema.parse({
    host: env['LABUG_API_HOST'] ?? '127.0.0.1',
    port: Number.parseInt(env['LABUG_API_PORT'] ?? '3002', 10),
    databasePath: env['LABUG_DATABASE_PATH'] ?? ':memory:',
    corsOrigins: rawCors,
    authTokens,
    sessionSecret,
    requirePaidRepair: env['LABUG_REQUIRE_PAID_REPAIR'] === 'true',
    engine,
  });
}
