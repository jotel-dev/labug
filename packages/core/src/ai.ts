import { z } from 'zod';
import { SafePathSchema } from '@labug/shared/v1';
import { EngineError } from './ids.js';

export const ProposedBrowserActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('click'),
    selector: z.string().min(1).max(300),
    rationale: z.string().min(1).max(300),
  }),
  z.strictObject({
    kind: z.literal('fill'),
    selector: z.string().min(1).max(300),
    value: z.string().max(1000),
    rationale: z.string().min(1).max(300),
  }),
  z.strictObject({
    kind: z.literal('submit'),
    selector: z.string().min(1).max(300),
    rationale: z.string().min(1).max(300),
  }),
  z.strictObject({
    kind: z.literal('navigate'),
    url: z.string().min(1).max(2048),
    rationale: z.string().min(1).max(300),
  }),
  z.strictObject({
    kind: z.literal('reload'),
    rationale: z.string().min(1).max(300),
  }),
  z.strictObject({
    kind: z.literal('back'),
    rationale: z.string().min(1).max(300),
  }),
  z.strictObject({
    kind: z.literal('set-viewport'),
    width: z.number().int().min(320).max(1920),
    height: z.number().int().min(480).max(1200),
    rationale: z.string().min(1).max(300),
  }),
  z.strictObject({
    kind: z.literal('finish'),
    summary: z.string().min(1).max(500),
    suspectedIssue: z
      .strictObject({
        title: z.string().min(1).max(200),
        severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
        impact: z.string().min(1).max(1000),
      })
      .nullable(),
  }),
]);

export type ProposedBrowserAction = z.infer<typeof ProposedBrowserActionSchema>;

export const ObservationAnalysisSchema = z.strictObject({
  pageSummary: z.string().min(1).max(500),
  anomalies: z.array(z.string().min(1).max(300)).max(10),
  suggestedProbes: z.array(z.string().min(1).max(200)).max(10),
});

export type ObservationAnalysis = z.infer<typeof ObservationAnalysisSchema>;

export const BugClassificationSchema = z.strictObject({
  severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
  category: z.enum([
    'validation',
    'runtime-exception',
    'duplicate-submission',
    'state-mismatch',
    'navigation',
    'other',
  ]),
  impact: z.string().min(1).max(1000),
  requiresReproduction: z.literal(true),
});

export type BugClassification = z.infer<typeof BugClassificationSchema>;

export const ReproductionProposalSchema = z.strictObject({
  testFilePath: SafePathSchema,
  testSource: z.string().min(20).max(32_768),
  expectedBehavior: z.string().min(1).max(500),
});

export type ReproductionProposal = z.infer<typeof ReproductionProposalSchema>;

export const PatchProposalSchema = z.strictObject({
  summary: z.string().min(1).max(500),
  unifiedDiff: z.string().min(10).max(65_536),
  targetFiles: z.array(SafePathSchema).min(1).max(20),
});

export type PatchProposal = z.infer<typeof PatchProposalSchema>;

export interface PlanningContext {
  readonly stepIndex: number;
  readonly maxSteps: number;
  readonly url: string;
  readonly title: string;
  readonly interactiveSummary: string;
  readonly recentConsoleErrors: readonly string[];
  readonly recentNetworkFailures: readonly string[];
  readonly history: readonly string[];
  readonly screenshotPng?: Uint8Array;
}

export interface ObservationAnalysisContext {
  readonly url: string;
  readonly title: string;
  readonly interactiveSummary: string;
  readonly visibleTextExcerpt: string;
  readonly consoleErrors: readonly string[];
  readonly screenshotPng?: Uint8Array;
}

export interface BugClassificationContext {
  readonly title: string;
  readonly observedError: string;
  readonly steps: readonly string[];
}

export interface ReproductionContext {
  readonly bugTitle: string;
  readonly targetUrl: string;
  readonly steps: readonly string[];
  readonly observedError: string;
}

export interface PatchContext {
  readonly bugTitle: string;
  readonly reproductionSource: string;
  readonly failureOutput: string;
  readonly relevantFiles: Readonly<Record<string, string>>;
}

export type AiProviderKind =
  | 'groq'
  | 'gemini'
  | 'openrouter'
  | 'ollama'
  | 'deterministic-test';

export interface AiProviderCapabilities {
  readonly structuredJson: boolean;
  readonly vision: boolean;
  readonly freeTier: boolean;
  readonly maxInputChars: number;
  readonly maxOutputTokens: number;
}

export interface AiUsageSnapshot {
  readonly requestsUsed: number;
  readonly requestsRemaining: number;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
  readonly fallbackCount: number;
  readonly activeProvider: string;
  readonly activeModel: string;
}

export interface AiProvider {
  readonly id: string;
  readonly kind: AiProviderKind;
  readonly model: string;
  readonly capabilities: AiProviderCapabilities;
  isAvailable(): boolean;
  getUsage(): AiUsageSnapshot;
  planBrowserAction(context: PlanningContext): Promise<ProposedBrowserAction>;
  analyzeObservation(
    context: ObservationAnalysisContext,
  ): Promise<ObservationAnalysis>;
  classifyBug(context: BugClassificationContext): Promise<BugClassification>;
  proposeReproduction(
    context: ReproductionContext,
  ): Promise<ReproductionProposal>;
  proposePatch(context: PatchContext): Promise<PatchProposal>;
}

const APPROVED_FREE_GROQ_MODELS = new Set([
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'qwen/qwen3-32b',
]);

const APPROVED_FREE_GEMINI_MODELS = new Set([
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
]);

/** Enforce the zero-budget free-tier model policy unless explicitly overridden. */
export function assertFreeModelAllowed(
  provider: AiProviderKind | 'anthropic',
  model: string,
  allowPaidModels: boolean,
): void {
  if (allowPaidModels) return;

  if (provider === 'anthropic') {
    throw new EngineError(
      'UNAUTHORIZED_TARGET',
      'Paid provider anthropic is rejected when AI_ALLOW_PAID_MODELS=false',
    );
  }
  if (provider === 'deterministic-test' || provider === 'ollama') {
    return;
  }
  if (provider === 'groq') {
    if (!APPROVED_FREE_GROQ_MODELS.has(model)) {
      throw new EngineError(
        'UNAUTHORIZED_TARGET',
        `Groq model ${model} is not in the approved free-tier allowlist`,
      );
    }
    return;
  }
  if (provider === 'gemini') {
    if (model.includes('pro') || !APPROVED_FREE_GEMINI_MODELS.has(model)) {
      throw new EngineError(
        'UNAUTHORIZED_TARGET',
        `Gemini model ${model} is not an approved free-tier model`,
      );
    }
    return;
  }
  if (provider === 'openrouter') {
    if (model !== 'openrouter/free' && !model.endsWith(':free')) {
      throw new EngineError(
        'UNAUTHORIZED_TARGET',
        `OpenRouter model ${model} must be openrouter/free or end with :free`,
      );
    }
  }
}

export function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1]?.trim() ?? trimmed;
}

export class ProviderRequestError extends EngineError {
  readonly statusCode: number;
  readonly retryAfterMs: number | null;
  readonly fallbackEligible: boolean;

  constructor(
    message: string,
    options: {
      readonly statusCode: number;
      readonly retryAfterMs?: number | null;
      readonly fallbackEligible: boolean;
    },
  ) {
    super(
      options.statusCode === 429
        ? 'RESOURCE_LIMIT'
        : options.statusCode === 408 || options.statusCode === 504
          ? 'TIMEOUT'
          : 'UPSTREAM_FAILED',
      message,
      options.fallbackEligible,
    );
    this.statusCode = options.statusCode;
    this.retryAfterMs = options.retryAfterMs ?? null;
    this.fallbackEligible = options.fallbackEligible;
  }
}

export function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Math.min(Math.ceil(Number(trimmed) * 1000), 10_000);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 10_000);
  }
  return null;
}
