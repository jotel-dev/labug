# Labug Remote Execution Architecture (GitHub Actions & Codespaces)

When team laptops lack hardware virtualization (VT-x / Hyper-V) or local Docker support, Labug can execute isolated Docker verification remotely on GitHub without relaxing `docs/SECURITY.md` or removing Member 1's frontend mutation gate.

## 1. Fastest Feasible Approach

1. **Primary Remote Verification Environment: GitHub-hosted `ubuntu-24.04` Actions (`workflow_dispatch`)**
   - `jotel-dev/labug` is a **public** repository, so standard GitHub-hosted Ubuntu runners receive unmetered free Actions minutes with preinstalled Docker Engine (`docker build`, `docker run`), Node `24.15.0`, and `pnpm@12.16.1`.
   - Workflow: [`.github/workflows/remote-execution.yml`](../../.github/workflows/remote-execution.yml).
   - Builds `infra/Dockerfile.runner` (`labug-runner:24.15.0-v1`), runs `pnpm --filter @labug/core smoke:sandbox`, runs `packages/core/dist/remote-report.js` inside `DockerExecutionSandbox` (`infra/seccomp-labug.json`, `--network=none`, `--read-only`, `--cap-drop=ALL`, `uid=65532`, immutable `/repro/` hash check), optionally runs host-side `pnpm --filter @labug/core smoke:ai` when `secrets.GROQ_API_KEY` is configured, and uploads a redacted report bundle (`retention-days: 7`).

2. **Live Interactive Fallback: GitHub Codespaces (`docker-in-docker`)**
   - Free personal tier includes **120 core-hours/month** (60 wall-hours on 2-core machines) and **15 GB storage/month**.
   - Recommended only when live interactive Next.js (`apps/web`) + Fastify (`apps/api`) + demo app (`apps/demo`) + Docker execution must run simultaneously.
   - Requires team-lead approval for a minimal `.devcontainer/devcontainer.json` enabling `ghcr.io/devcontainers/features/docker-in-docker:2` with forwarded ports `3000`, `3001`, and `3002` kept private by default.

## 2. Required Configuration & Current Repository Prerequisites

1. **Actions Secret (`GROQ_API_KEY`)**
   - Currently unset (`gh secret list` returned empty). Repository admin must add `GROQ_API_KEY` under GitHub Repository **Settings → Secrets and variables → Actions**.
2. **`workflow_dispatch` Default Branch Requirement**
   - GitHub only enables manual `workflow_dispatch` runs once `.github/workflows/remote-execution.yml` is merged into `main`. Before merge, `pull_request` verifies the Docker runner build and sandbox smoke checks automatically (with zero secrets).
3. **Demo Application Branch Alignment (`apps/demo` & `apps/web`)**
   - On `main`, `apps/demo` and `apps/web` currently live on `origin/feat/frontend`. Full browser exploration against `apps/demo` inside remote CI requires integrating `feat/frontend` into `main` first (the workflow records `demoAppPresentInBranch` accurately in the report).

## 3. Security Model & Remaining Isolation Boundaries

- **Least-Privilege Workflow**: `permissions: contents: read`, `actions/checkout` with `persist-credentials: false`, SHA-pinned actions matching `.github/workflows/check.yml`, `timeout-minutes: 15`, and explicit boolean `confirm_authorized` gate on `workflow_dispatch`.
- **Credential Isolation**: `DockerExecutionSandbox` spawns `docker run` with `{ env: { PATH } }` only. Neither `GITHUB_TOKEN`, `GROQ_API_KEY`, nor Stellar signing keys enter untrusted containers. All report text is filtered through `redactSecrets()`.
- **Important Remaining Gap — Browser Containerization**: `PlaywrightBrowserRunner` currently launches Chromium directly on the host process rather than inside a separate container. Running on an ephemeral single-use `ubuntu-24.04` Actions VM reduces host persistence risk, **but does not replace containerizing Playwright**. Member 1's frontend mutation gate must remain enforced until end-to-end integration and browser isolation are complete.
- **No Unapproved Testnet Broadcasts**: Stellar keys and live testnet transaction signing remain outside the remote execution workflow.

## 4. Latency & 3-Minute Live Pitch Suitability

- **GitHub Actions cold workflow startup** (`ubuntu-24.04` checkout + `pnpm install --frozen-lockfile --ignore-scripts` + `docker build`) typically takes tens of seconds to ~1–2 minutes before test logic starts. Triggering a fresh workflow run **during** a 3-minute live pitch risks waiting on queue/build startup.
- **Recommended Pitch Pattern**:
  - Run `workflow_dispatch` before the presentation to generate a verified, SHA-256 checksummed remote execution artifact bundle (`labug-remote-execution-<run_id>`).
  - During the 3-minute pitch, verify the pre-generated evidence bundle live via CLI/UI and, if an interactive scan is shown live, pre-warm either the verified Fastify API + Groq pipeline or a pre-built Codespace before stepping on stage.
