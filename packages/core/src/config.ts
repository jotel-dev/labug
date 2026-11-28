import { resolve } from 'node:path';
import { z } from 'zod';
import {
  CountSchema,
  GitCommitSchema,
  IdentifierSchema,
  OriginSchema,
} from '@labug/shared/v1';

export const SandboxModeSchema = z.enum(['docker', 'disabled']);
export const AiProviderModeSchema = z.enum(['anthropic', 'deterministic-test']);

export const EngineConfigSchema = z.strictObject({
  agentId: IdentifierSchema,
  agentBuildCommit: GitCommitSchema,
  allowedOrigins: z.array(OriginSchema).max(32),
  allowLocalDemoOrigin: z.boolean(),
  maxConcurrentScans: z.number().int().min(1).max(16),
  artifactRootDir: z.string().min(1).max(512),
  sandboxMode: SandboxModeSchema,
  dockerImage: z.string().min(1).max(200),
  aiProvider: AiProviderModeSchema,
  anthropicModel: z.string().min(1).max(120),
  maxActionsPerScan: CountSchema.min(1).max(200),
  commandTimeoutMs: CountSchema.min(1000).max(120_000),
  evidenceMaxBytes: CountSchema.min(1024).max(52_428_800),
});

export type EngineConfig = z.infer<typeof EngineConfigSchema>;

const ZERO_COMMIT = '0'.repeat(40);

/** Load and validate engine configuration from environment variables without reading secrets into config. */
export function loadEngineConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): EngineConfig {
  const rawOrigins = (env['LABUG_ALLOWED_ORIGINS'] ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  const allowLocalDemoOrigin =
    env['LABUG_ALLOW_LOCAL_DEMO'] === 'true' ||
    rawOrigins.includes('http://127.0.0.1:3001');

  const sandboxRaw = env['LABUG_SANDBOX_MODE'];
  const sandboxMode =
    sandboxRaw === 'docker' || sandboxRaw === 'disabled'
      ? sandboxRaw
      : 'disabled';

  const aiRaw = env['LABUG_AI_PROVIDER'];
  const aiProvider =
    aiRaw === 'anthropic' || aiRaw === 'deterministic-test'
      ? aiRaw
      : 'anthropic';

  return EngineConfigSchema.parse({
    agentId: env['LABUG_AGENT_ID'] ?? 'labug-engine',
    agentBuildCommit: env['LABUG_BUILD_COMMIT'] ?? ZERO_COMMIT,
    allowedOrigins: rawOrigins,
    allowLocalDemoOrigin,
    maxConcurrentScans: Number.parseInt(
      env['LABUG_MAX_CONCURRENT_SCANS'] ?? '2',
      10,
    ),
    artifactRootDir: resolve(env['LABUG_ARTIFACT_DIR'] ?? '.labug-artifacts'),
    sandboxMode,
    dockerImage: env['LABUG_RUNNER_IMAGE'] ?? 'labug-runner:24.15.0-v1',
    aiProvider,
    anthropicModel: env['LABUG_ANTHROPIC_MODEL'] ?? 'claude-sonnet-4-20250514',
    maxActionsPerScan: Number.parseInt(env['LABUG_MAX_ACTIONS'] ?? '50', 10),
    commandTimeoutMs: Number.parseInt(
      env['LABUG_COMMAND_TIMEOUT_MS'] ?? '30000',
      10,
    ),
    evidenceMaxBytes: Number.parseInt(
      env['LABUG_MAX_EVIDENCE_BYTES'] ?? String(52_428_800),
      10,
    ),
  });
}

/** Resolve the Anthropic API key only in trusted backend code; never include in EngineConfig or logs. */
export function resolveAnthropicApiKey(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  const value = env['ANTHROPIC_API_KEY']?.trim() ?? '';
  if (
    value.length === 0 ||
    value.startsWith('<') ||
    value === 'changeme' ||
    value === 'placeholder'
  ) {
    return null;
  }
  return value;
}
