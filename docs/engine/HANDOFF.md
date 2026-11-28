# Member 3 Handoff — Engine, API & CLI

## Delivered Components

1. **Core Engine (`packages/core`)**: Configuration, target/SSRF/DNS/path/command security policies, `DockerExecutionSandbox` + fail-closed `DisabledExecutionSandbox`, `LocalGitWorkspaceAdapter`, provider-independent zero-budget AI router (`GroqAiProvider` `openai/gpt-oss-120b` primary, `GeminiAiProvider` `gemini-2.5-flash-lite` fallback, `OpenRouterAiProvider` `:free` backup, `OllamaAiProvider`, `DeterministicTestAiProvider`), real Playwright Chromium `PlaywrightBrowserRunner`, `AutonomousBugExplorer`, `ImmutableReproducer`, `IsolatedRepairEngine`, `FourStageSabotageValidator`, `BoundedGitBisector`, `SeededFuzzRunner` (`labug-splitmix64-v1`), `CanonicalEvidenceBuilder`, `verifyProofBundle`, and `smoke:ai` / `smoke:sandbox`.
2. **Fastify Backend (`apps/api`)**: All 9 documented endpoints from `docs/API.md`, SQLite persistence (`node:sqlite`), atomic `Idempotency-Key` tracking, bearer-token + HMAC `labug_session` cookie authentication, credentialed CORS (`credentials: true`), `Cache-Control: no-store`, stage timing logs, and `HttpLabugApiClient`.
3. **Developer CLI (`apps/cli`)**: Commander CLI (`init`, `scan`, `fix`, `verify`) sharing `@labug/api` + `@labug/core` + `@labug/shared`.
4. **Execution Infra (`infra`)**: `Dockerfile.runner`, `sandbox-policy.json`, `seccomp-labug.json`.
5. **Integration Suite (`tests/integration`)**: E0 foundation and full E2E pipeline tests.

## Verified Genuine AI Smoke Test (Phase E9)

Executed `pnpm.cmd --filter @labug/core smoke:ai` against the live Groq Cloud API with server-side `GROQ_API_KEY` (never printed or committed):

- **Provider:** `groq`
- **Model:** `openai/gpt-oss-120b`
- **Duration:** `808ms`
- **Requests used:** `1`
- **Total tokens:** `395`
- **Fallback count:** `0`
- **Structured output (`BugClassificationSchema`):** `severity: "high"`, `category: "validation"`, `requiresReproduction: true`

## Free-Tier AI Quotas & Limitations

- **Groq (`openai/gpt-oss-120b`):** Text-only; free tier enforces `30 RPM`, `1,000 RPD`, `8,000 TPM`, `200,000 TPD`. Prompts are compacted (`<= 10,000` chars) and screenshots are omitted for text-only providers.
- **Gemini (`gemini-2.5-flash-lite`):** Supports structured JSON and optional image inputs on the Google AI Studio free tier; free-tier inputs may be used by Google to improve products (use only public/approved demo code).
- **OpenRouter (`openrouter/free`):** Free models only (`20 RPM`, `50 RPD` on zero-credit accounts).
- **Automated CI:** Uses `DeterministicTestAiProvider` so CI consumes zero live API quotas.

## Known Limitations & Remaining Blockers

- **Docker container runtime (E10):** `Virtualization Enabled In Firmware: No` on the current Windows 11 Pro host (`HP N81 Ver. 01.33`), and WSL2/Docker Desktop are not installed. `DisabledExecutionSandbox` remains fail-closed until BIOS VT-x + WSL2/Docker Desktop are enabled or a Docker-capable team laptop builds `infra/Dockerfile.runner` and runs `pnpm.cmd --filter @labug/core smoke:sandbox`.
- **Member 2 Stellar adapters (E13):** `feat/stellar` is absent remotely (`91d8bf1` on `main` added only an empty `Smart-Contract` marker). `TrustedEvidenceSigner`, `StellarAttestor`, and `StellarRegistryReader` are wired as injectable boundaries and verified against test doubles; live testnet attestation awaits Member 2's implementation and approved contract deployment.
- **Member 1 F4-A frontend integration (E12):** `apps/web` and `apps/demo` remain on `feat/frontend` (`7669a68`) awaiting coordinated integration.
