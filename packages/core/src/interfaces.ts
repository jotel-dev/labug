import type {
  BisectResult,
  BugReport,
  EvidenceManifest,
  FuzzResult,
  PatchArtifact,
  ReproductionEvidence,
  SabotageResult,
  ScanRequest,
  StellarAttestor,
  StellarRegistryReader,
  StellarTransactionEvidence,
  TrustedEvidenceSigner,
  ValidationResult,
} from '@labug/shared/v1';
import type { AiProvider, ProposedBrowserAction } from './ai.js';
import type { ExecutionSandbox } from './sandbox.js';

export interface InteractiveElementSummary {
  readonly tag: string;
  readonly role: string | null;
  readonly name: string;
  readonly selector: string;
  readonly type: string | null;
  readonly disabled: boolean;
}

export interface BrowserObservation {
  readonly url: string;
  readonly title: string;
  readonly interactiveElements: readonly InteractiveElementSummary[];
  readonly visibleTextExcerpt: string;
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
  readonly failedResponses: readonly {
    readonly url: string;
    readonly status: number;
  }[];
  readonly screenshotPng?: Uint8Array;
}

export interface BrowserActionResult {
  readonly ok: boolean;
  readonly action: ProposedBrowserAction;
  readonly observation: BrowserObservation;
  readonly errorMessage: string | null;
}

export interface BrowserSession {
  observe(): Promise<BrowserObservation>;
  execute(action: ProposedBrowserAction): Promise<BrowserActionResult>;
  close(): Promise<void>;
}

export interface BrowserSessionOptions {
  readonly targetUrl: string;
  readonly allowedOrigins: readonly string[];
  readonly allowLocalDemo: boolean;
  readonly timeoutMs: number;
}

export interface BrowserRunner {
  readonly kind: 'playwright' | 'test-double';
  isAvailable(): Promise<boolean>;
  openSession(options: BrowserSessionOptions): Promise<BrowserSession>;
}

export interface ExplorationResult {
  readonly reports: readonly BugReport[];
  readonly actionCount: number;
  readonly evidenceNotes: readonly string[];
}

export interface BugExplorer {
  explore(
    scanId: string,
    request: ScanRequest,
    signal?: AbortSignal,
  ): Promise<ExplorationResult>;
}

export interface ReproductionRunner {
  reproduce(
    scanId: string,
    bug: BugReport,
    request: ScanRequest,
  ): Promise<ReproductionEvidence | null>;
}

export interface PatchEngine {
  repair(
    scanId: string,
    bug: BugReport,
    request: ScanRequest,
  ): Promise<{
    readonly patch: PatchArtifact;
    readonly validation: ValidationResult;
  } | null>;
}

export interface SabotageValidator {
  validateSabotage(
    scanId: string,
    bug: BugReport,
    patch: PatchArtifact,
    request: ScanRequest,
  ): Promise<SabotageResult>;
}

export interface BisectRunner {
  bisect(
    scanId: string,
    bug: BugReport,
    request: ScanRequest,
  ): Promise<BisectResult>;
}

export interface FuzzRunner {
  fuzz(
    scanId: string,
    bug: BugReport,
    request: ScanRequest,
  ): Promise<FuzzResult>;
}

export interface EvidenceBuilderInput {
  readonly scanId: string;
  readonly request: ScanRequest;
  readonly bug: BugReport;
  readonly patch: PatchArtifact;
  readonly validation: ValidationResult;
  readonly sabotage: SabotageResult;
  readonly bisect: BisectResult;
  readonly fuzz: FuzzResult;
  readonly stellarTransactions: readonly StellarTransactionEvidence[];
}

export interface EvidenceBuilder {
  buildManifest(input: EvidenceBuilderInput): Promise<{
    readonly manifest: EvidenceManifest;
    readonly manifestSha256: string;
    readonly canonicalBytes: Uint8Array;
  }>;
}

export interface EngineDependencies {
  readonly ai: AiProvider;
  readonly sandbox: ExecutionSandbox;
  readonly browser: BrowserRunner;
  readonly explorer?: BugExplorer;
  readonly reproducer?: ReproductionRunner;
  readonly patchEngine?: PatchEngine;
  readonly sabotageValidator?: SabotageValidator;
  readonly bisectRunner?: BisectRunner;
  readonly fuzzRunner?: FuzzRunner;
  readonly evidenceBuilder?: EvidenceBuilder;
  readonly signer?: TrustedEvidenceSigner;
  readonly attestor?: StellarAttestor;
  readonly registryReader?: StellarRegistryReader;
}
