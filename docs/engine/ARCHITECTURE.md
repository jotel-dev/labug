# Labug Engine Architecture (Member 3)

## Directory Structure

- `packages/core/src/`:
  - `config.ts`, `ids.ts`: Validated configuration (`EngineConfigSchema`), timestamps, IDs, `EngineError`.
  - `security.ts`: Target authorization (`authorizeScanRequest`), SSRF & DNS rebinding protection (`isPrivateOrReservedIp`, `validateNavigationTarget`), secret redaction (`redactSecrets`), workspace path/symlink escape checks (`resolveSafeWorkspacePath`), allowlisted command templates (`validateCommandArgs`).
  - `sandbox.ts`: `ExecutionSandbox` interface, hardened `DockerExecutionSandbox`, and fail-closed `DisabledExecutionSandbox`.
  - `ai.ts`: Injectable `AiProvider` (`AnthropicAiProvider` via `@anthropic-ai/sdk` and `DeterministicTestAiProvider`).
  - `playwright-runner.ts`, `explorer.ts`: Playwright Chromium `PlaywrightBrowserRunner` (with strict egress/download blocking) and `AutonomousBugExplorer`.
  - `artifacts.ts`, `runner-parser.ts`, `reproducer.ts`, `patcher.ts`: Content-verified `ArtifactStore`, assertion vs runner-error classification, `ImmutableReproducer`, and `IsolatedRepairEngine`.
  - `sabotage.ts`, `bisect.ts`, `fuzz.ts`: `FourStageSabotageValidator`, `BoundedGitBisector`, and `SeededFuzzRunner` (`labug-splitmix64-v1` PRNG).
  - `evidence.ts`: `CanonicalEvidenceBuilder` (`labug-jcs-i53-v1` via `@labug/shared/node`) and `verifyProofBundle`.
  - `orchestrator.ts`: `ScanOrchestrator` and `InMemoryScanEventStore`.
- `apps/api/src/`:
  - `config.ts`, `store.ts` (`node:sqlite` `LabugSqliteStore`), `server.ts` (Fastify v1 endpoints), `client.ts` (`HttpLabugApiClient`), `main.ts`.
- `apps/cli/src/`:
  - `cli.ts`, `bin.ts` (`labug init | scan | fix | verify`).
- `infra/`:
  - `Dockerfile.runner`, `sandbox-policy.json`, `seccomp-labug.json`, `README.md`.
- `tests/integration/`:
  - `e0-foundation.test.mjs`, `e2e-engine.test.mjs`.

## Fuzz PRNG Specification

- Algorithm ID: `labug-splitmix64-v1` (`SplitMix64Prng`).
- Seed: 16-lowercase-hex-character unsigned 64-bit integer from `ScanRequest.seed`.
- Case categories: `empty`, `boundary`, `invalid-format`, `oversized`, `unicode`, `repeated-submission`.
