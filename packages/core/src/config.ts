import { resolve } from 'node:path';
import { z } from 'zod';
import {
  CountSchema,
  GitCommitSchema,
  IdentifierSchema,
  OriginSchema,
} from '@labug/shared/v1';

export const SandboxModeSchema = z.enum(['docker', 'disabled']);
export const AiProviderModeSchema = z.enum([
  'groq',
  'gemini',
  'openrouter',
  'ollama',
  'deterministic-test',
]);

export type AiProviderMode = z.infer<typeof AiProviderModeSchema>;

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
  aiModel: z.string().min(1).max(160),
  geminiModel: z.string().min(1).max(160),
  openRouterModel: z.string().min(1).max(160),
  ollamaBaseUrl: z.string().min(1).max(300),
  ollamaModel: z.string().min(1).max(160),
  aiFallbackEnabled: z.boolean(),
  aiMaxRequestsPerScan: CountSchema.min(1).max(200),
  aiMaxRetries: z.number().int().min(0).max(5),
  aiAllowPaidModels: z.boolean(),
  aiRequestTimeoutMs: CountSchema.min(1000).max(60_000),
  consentExternalAiTransfer: z.boolean(),
  maxActionsPerScan: CountSchema.min(1).max(200),
  commandTimeoutMs: CountSchema.min(1000).max(120_000),
  evidenceMaxBytes: CountSchema.min(1024).max(52_428_800),
});

export type EngineConfig = z.infer<typeof EngineConfigSchema>;

export interface AiCredentials {
  readonly groqApiKey: string | null;
  readonly geminiApiKey: string | null;
  readonly openRouterApiKey: string | null;
}

const ZERO_COMMIT = '0'.repeat(40);

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const norm = value.trim().toLowerCase();
  if (norm === 'true' || norm === '1' || norm === 'yes') return true;
  if (norm === 'false' || norm === '0' || norm === 'no') return false;
  return fallback;
}

function cleanSecret(raw: string | undefined): string | null {
  const value = raw?.trim() ?? '';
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

/** Load and validate engine configuration from environment variables without embedding secrets. */
export function loadEngineConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): EngineConfig {
  const rawOrigins = (env['LABUG_ALLOWED_ORIGINS'] ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  const allowLocalDemoOrigin =
    parseBoolean(env['LABUG_ALLOW_LOCAL_DEMO'], false) ||
    rawOrigins.includes('http://127.0.0.1:3001');

  const sandboxRaw = env['LABUG_SANDBOX_MODE'];
  const sandboxMode =
    sandboxRaw === 'docker' || sandboxRaw === 'disabled'
      ? sandboxRaw
      : 'disabled';

  const providerRaw = (
    env['AI_PROVIDER'] ??
    env['LABUG_AI_PROVIDER'] ??
    'groq'
  ).trim();
  const parsedProvider = AiProviderModeSchema.safeParse(providerRaw);
  const aiProvider: AiProviderMode = parsedProvider.success
    ? parsedProvider.data
    : 'groq';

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
    aiModel: env['AI_MODEL']?.trim() || 'openai/gpt-oss-120b',
    geminiModel: env['GEMINI_MODEL']?.trim() || 'gemini-2.5-flash-lite',
    openRouterModel: env['OPENROUTER_MODEL']?.trim() || 'openrouter/free',
    ollamaBaseUrl: env['OLLAMA_BASE_URL']?.trim() || 'http://127.0.0.1:11434',
    ollamaModel: env['OLLAMA_MODEL']?.trim() || 'qwen2.5-coder:7b',
    aiFallbackEnabled: parseBoolean(env['AI_FALLBACK_ENABLED'], true),
    aiMaxRequestsPerScan: Number.parseInt(
      env['AI_MAX_REQUESTS_PER_SCAN'] ?? '20',
      10,
    ),
    aiMaxRetries: Number.parseInt(env['AI_MAX_RETRIES'] ?? '2', 10),
    aiAllowPaidModels: parseBoolean(env['AI_ALLOW_PAID_MODELS'], false),
    aiRequestTimeoutMs: Number.parseInt(
      env['AI_REQUEST_TIMEOUT_MS'] ?? '20000',
      10,
    ),
    consentExternalAiTransfer: parseBoolean(
      env['AI_CONSENT_EXTERNAL_TRANSFER'],
      true,
    ),
    maxActionsPerScan: Number.parseInt(env['LABUG_MAX_ACTIONS'] ?? '20', 10),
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

/** Resolve AI provider API keys solely in trusted backend code; never store in config or logs. */
export function resolveAiCredentials(
  env: Readonly<Record<string, string | undefined>> = process.env,
): AiCredentials {
  return {
    groqApiKey: cleanSecret(env['GROQ_API_KEY']),
    geminiApiKey: cleanSecret(env['GEMINI_API_KEY']),
    openRouterApiKey: cleanSecret(env['OPENROUTER_API_KEY']),
  };
}
