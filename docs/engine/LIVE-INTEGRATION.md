# Live Execution & Full-Stack Integration Guide (Phases E8–E15)

## 1. Branch Ancestry & Verified E9 Baseline

- `origin/main` is at `daa94ef` (PR #3 merged `feat/engine-live-integration`). `feat/engine-live-integration` continues cleanly from `daa94ef` + `9720ee8` (`loadServerDotEnv`).
- **Verified E9 Genuine Inference Smoke Test:** Groq `openai/gpt-oss-120b` passed (`808ms`, `1` request, `395` tokens, `0` fallbacks, `severity: high`, `category: validation`, `requiresReproduction: true`).

## 2. Configure Free-Tier AI Credentials (Phase E9 — Groq Primary)

1. Create a free API key at **https://console.groq.com/keys** (never paste the key into chat or commit it to Git).
2. Export server-side environment variables in your PowerShell session:

```powershell
$env:AI_PROVIDER = "groq"
$env:AI_MODEL = "openai/gpt-oss-120b"
$env:GROQ_API_KEY = "<your-groq-api-key>"
$env:AI_FALLBACK_ENABLED = "true"
$env:AI_MAX_REQUESTS_PER_SCAN = "20"
$env:AI_MAX_RETRIES = "2"
$env:AI_ALLOW_PAID_MODELS = "false"
```

Optional free fallbacks:

- `GEMINI_API_KEY` + `GEMINI_MODEL=gemini-2.5-flash-lite`
- `OPENROUTER_API_KEY` + `OPENROUTER_MODEL=openrouter/free`

3. Run the genuine inference smoke test (does **not** use deterministic test doubles):

```powershell
pnpm.cmd --filter @labug/core build
pnpm.cmd --filter @labug/core smoke:ai
```

## 3. Enable Secure Docker Isolation (Phase E10)

Inspection of this Windows 11 Pro host (`HP N81 Ver. 01.33`) showed:

- `Virtualization Enabled In Firmware: No`
- `WSL` and `Docker` are not installed.

Because untrusted repository execution must **never** bypass `DisabledExecutionSandbox`, either:

- **Option A (this laptop):** Reboot into HP BIOS/UEFI -> enable **Virtualization Technology (VTx)** -> reboot into Windows -> run `wsl --install` -> install Docker Desktop -> reboot -> run:
  ```powershell
  docker build -f infra/Dockerfile.runner -t labug-runner:24.15.0-v1 infra
  pnpm.cmd --filter @labug/core smoke:sandbox
  ```
- **Option B (team laptop):** Run the engine/API on a teammate's Linux/macOS/Windows laptop with Docker/WSL2 enabled.

## 4. Live Frontend Integration (`feat/frontend` F4-A)

Member 1's `apps/web` (`http://127.0.0.1:3000`) sends `credentials: 'include'` and `Idempotency-Key` headers matching `^[A-Za-z0-9._~-]{1,128}$`.

`apps/api` now configures credentialed CORS (`credentials: true`) for exact `LABUG_CORS_ORIGINS` and supports both `Authorization: Bearer <token>` and HMAC-SHA256 `labug_session` cookies (`LABUG_SESSION_SECRET`).

```powershell
$env:LABUG_API_HOST = "127.0.0.1"
$env:LABUG_API_PORT = "3002"
$env:LABUG_DATABASE_PATH = "./.labug-data/labug.sqlite"
$env:LABUG_CORS_ORIGINS = "http://127.0.0.1:3000"
$env:LABUG_ALLOW_LOCAL_DEMO = "true"
$env:LABUG_ALLOWED_ORIGINS = "http://127.0.0.1:3001"
$env:LABUG_SANDBOX_MODE = "docker"   # only when Docker runner is verified
$env:LABUG_API_TOKENS = '{"replace-with-16plus-token":"member-1"}'
$env:LABUG_SESSION_SECRET = "replace-with-random-32-char-session-secret"
pnpm.cmd --filter @labug/api start
```

## 5. Member 2 Stellar Integration Readiness

As of `91d8bf1` on `main`, `feat/stellar` is absent and `Smart-Contract` contains no Rust contract or `packages/stellar` implementation. Once Member 2 supplies `TrustedEvidenceSigner`, `StellarAttestor`, and `StellarRegistryReader`, wire them into `apps/api/src/main.ts` (`buildApiServer` options) while keeping signing keys outside the AI and container contexts.
