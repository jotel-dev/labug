# Member 3 Handoff — Engine, API & CLI (`feat/engine`)

## Delivered Components

1. **Core Engine (`packages/core`)**: Configuration, target/SSRF/DNS/path/command security policies, `DockerExecutionSandbox` + fail-closed `DisabledExecutionSandbox`, `AnthropicAiProvider` + `DeterministicTestAiProvider`, real Playwright Chromium `PlaywrightBrowserRunner`, `AutonomousBugExplorer`, `ImmutableReproducer`, `IsolatedRepairEngine`, `FourStageSabotageValidator`, `BoundedGitBisector`, `SeededFuzzRunner` (`labug-splitmix64-v1`), `CanonicalEvidenceBuilder`, and `verifyProofBundle`.
2. **Fastify Backend (`apps/api`)**: All 9 documented endpoints from `docs/API.md`, SQLite persistence (`node:sqlite`), atomic `Idempotency-Key` tracking, bearer-token authentication, restricted CORS, `Cache-Control: no-store`, and `HttpLabugApiClient`.
3. **Developer CLI (`apps/cli`)**: Commander CLI (`init`, `scan`, `fix`, `verify`) sharing `@labug/api` + `@labug/core` + `@labug/shared`.
4. **Execution Infra (`infra`)**: `Dockerfile.runner`, `sandbox-policy.json`, `seccomp-labug.json`.
5. **Integration Suite (`tests/integration`)**: E0 foundation and full E2E pipeline tests.

## Known Limitations & Remaining Dependencies

- **Docker container runtime**: Docker/WSL is not installed on this local Windows development host; `DisabledExecutionSandbox` blocks untrusted host execution until Docker is available and `LABUG_SANDBOX_MODE=docker` is configured with the built `labug-runner:24.15.0-v1` image.
- **Live AI planner**: `ANTHROPIC_API_KEY` is not yet provisioned in the local environment; unit/integration suites exercise the explicitly labelled `deterministic-test` provider.
- **Member 2 Stellar adapters**: `TrustedEvidenceSigner`, `StellarAttestor`, and `StellarRegistryReader` are wired as injectable boundaries and verified against test doubles; live testnet attestation awaits Member 2's `packages/stellar` implementation and approved contract deployment.
- **Member 1 F1/F2 demo & frontend integration**: `apps/web` and `apps/demo` remain on `feat/frontend`. Once reconciled onto an integration branch, start `apps/demo` at `http://127.0.0.1:3001` and point `apps/web` to `http://127.0.0.1:3002`.
