# Labug 3-Minute Live Pitch & Integration Runbook

## 1. Current Verified Preconditions

- **Verified AI Provider (E9):** Groq Cloud `openai/gpt-oss-120b` (`808ms`, `395` tokens, `0` fallbacks, strict Zod structured output).
- **Verified Browser Engine:** Playwright Chromium `1.65.1` (`chromium-1255`).
- **Docker Sandbox Requirement (E10):** Untrusted code execution (reproduction tests, isolated patch builds, 4-stage sabotage, `git bisect`) requires a host with hardware virtualization + Docker enabled (`LABUG_SANDBOX_MODE=docker`). Never bypass `DisabledExecutionSandbox` on a non-Docker host.

## 2. Startup Commands (Server-Side Secrets Kept in Current Session / Ignored `.env`)

### Terminal A — Member 3 Fastify API (using your existing session `GROQ_API_KEY`)

```powershell
$env:PATH = "$env:LOCALAPPDATA\Programs\nodejs;$env:PATH"
cd C:\Users\SAMUEL\.gemini\antigravity\scratch\labug-engine

$env:AI_PROVIDER = "groq"
$env:AI_MODEL = "openai/gpt-oss-120b"
$env:AI_ALLOW_PAID_MODELS = "false"
$env:AI_MAX_REQUESTS_PER_SCAN = "20"
$env:LABUG_API_HOST = "127.0.0.1"
$env:LABUG_API_PORT = "3002"
$env:LABUG_DATABASE_PATH = "./.labug-data/labug.sqlite"
$env:LABUG_CORS_ORIGINS = "http://127.0.0.1:3000"
$env:LABUG_ALLOW_LOCAL_DEMO = "true"
$env:LABUG_ALLOWED_ORIGINS = "http://127.0.0.1:3001"
$env:LABUG_SANDBOX_MODE = "disabled" # switch to "docker" on a Docker-enabled host
$env:LABUG_API_TOKENS = '{"dev-member3-token-16chars":"member-3"}'
$env:LABUG_SESSION_SECRET = "replace-with-random-32-char-session-secret"

pnpm.cmd --filter @labug/api build
pnpm.cmd --filter @labug/api start
```

### Terminal B — Member 1 Demo & Frontend (`feat/frontend` checkout)

```powershell
pnpm.cmd --filter @labug/demo start   # http://127.0.0.1:3001
pnpm.cmd --filter @labug/web start    # http://127.0.0.1:3000
```

## 3. Docker Build & Smoke Verification (On Docker-Enabled Host)

```sh
docker build -f infra/Dockerfile.runner -t labug-runner:24.15.0-v1 infra
pnpm --filter @labug/core build
pnpm --filter @labug/core smoke:sandbox
```

## 4. Three-Minute Pitch + Two-Minute Q&A Strategy

1. **0:00–0:45 — Live Target & Autonomous Scan:** Show authorized target (`http://127.0.0.1:3001`), trigger live Playwright + Groq exploration (`--wait` or dashboard polling), highlight real console/DOM anomaly discovery.
2. **0:45–1:45 — Verified Evidence & Sabotage Proof:** Walk through the pre-executed (or live Docker-hosted) immutable failing reproduction, scoped patch diff (never auto-merged), four-stage `FAIL -> PASS -> FAIL -> PASS` sabotage results, `git bisect` culprit commit, and deterministic `labug-splitmix64-v1` fuzz summary. Always state clearly which evidence was generated in an earlier verified run vs live on stage.
3. **1:45–2:45 — Canonical Proof & Verification:** Run `node apps/cli/dist/bin.js verify <txHash-or-proofId> --proof` (and show Web verification), emphasizing SHA-256 `labug-jcs-i53-v1` integrity, Ed25519 signature verification, Stellar testnet registry matching (once Member 2's adapter is wired), and `correctness: "not-established"`.
4. **2:45–3:00 — Summary:** "Find it. Fix it. Prove it." — human review required before any merge or deployment.
