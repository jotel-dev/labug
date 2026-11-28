# Labug Engine Architecture (Member 3)

## Directory Structure

- `packages/core/src/`:
  - `config.ts`, `ids.ts`: Validated configuration (`EngineConfigSchema`), free-tier AI env vars (`AI_PROVIDER`, `AI_MODEL`, `AI_MAX_REQUESTS_PER_SCAN`, `AI_ALLOW_PAID_MODELS`), timestamps, IDs, `EngineError`.
  - `security.ts`: Target authorization (`authorizeScanRequest`), SSRF & DNS rebinding protection (`isPrivateOrReservedIp`, `validateNavigationTarget`), secret redaction (`redactSecrets` covering Groq/Gemini/OpenRouter/Anthropic/Stellar keys), workspace path/symlink escape checks (`resolveSafeWorkspacePath`), allowlisted command templates (`validateCommandArgs`).
  - `sandbox.ts`: `ExecutionSandbox` interface, hardened `DockerExecutionSandbox`, and fail-closed `DisabledExecutionSandbox`.
  - `ai.ts`, `ai-providers.ts`: Provider-independent typed `AiProvider` interface, free-only model policy (`assertFreeModelAllowed`), `GroqAiProvider` (`openai/gpt-oss-120b`), `GeminiAiProvider` (`gemini-2.5-flash-lite`), `OpenRouterAiProvider` (`:free`), `OllamaAiProvider`, `DeterministicTestAiProvider`, and `ResilientAiRouter` (request budgets, `Retry-After` backoff, bounded fallback).
  - `playwright-runner.ts`, `explorer.ts`: Playwright Chromium `PlaywrightBrowserRunner` (egress/download blocking) and `AutonomousBugExplorer` (compact DOM/accessibility summaries, vision-gated screenshot passing, usage tracking).
  - `artifacts.ts`, `runner-parser.ts`, `reproducer.ts`, `patcher.ts`: Content-verified `ArtifactStore`, assertion vs runner-error classification, `ImmutableReproducer`, and `IsolatedRepairEngine`.
  - `sabotage.ts`, `bisect.ts`, `fuzz.ts`: `FourStageSabotageValidator`, `BoundedGitBisector`, and `SeededFuzzRunner` (`labug-splitmix64-v1` PRNG).
  - `evidence.ts`: `CanonicalEvidenceBuilder` (`labug-jcs-i53-v1` via `@labug/shared/node`) and `verifyProofBundle`.
  - `orchestrator.ts`: `ScanOrchestrator` and `InMemoryScanEventStore`.
- `apps/api/src/`:
  - `config.ts`, `store.ts` (`node:sqlite` `LabugSqliteStore`), `server.ts` (Fastify v1 endpoints), `client.ts` (`HttpLabugApiClient`), `main.ts`.
- `apps/cli/src/`:
  - `cli.ts`, `bin.ts` (`labug init | scan | fix | verify`).
- `infra/`:
  - `Dockerfile.runner`, `sandbox-policy.json`, `seccomp-labug.json`.
- `tests/integration/`:
  - `e0-foundation.test.mjs`, `e2e-engine.test.mjs`.

## Deterministic vs AI Operations

- **Deterministic (zero AI tokens):** Playwright browser actions/capture, console/network collection, test execution, runner classification, four-stage sabotage, git bisect, SplitMix64 fuzzing, SHA-256 hashing, Ed25519 signature verification, canonical JCS serialization, Stellar proof lookup.
- **AI-assisted (bounded by `AI_MAX_REQUESTS_PER_SCAN=20`):** Exploration action selection, observation analysis, bug classification, reproduction test proposals, and minimal patch proposals.

## Fuzz PRNG Specification

- Algorithm ID: `labug-splitmix64-v1` (`SplitMix64Prng`).
- Seed: 16-lowercase-hex-character unsigned 64-bit integer from `ScanRequest.seed`.
- Case categories: `empty`, `boundary`, `invalid-format`, `oversized`, `unicode`, `repeated-submission`.
