# F4-B local integration startup

Run in the `feat/frontend` checkout root with Node **24.15.0**, pnpm **12.16.1**, and its committed lockfile. This branch includes reviewed main plus the separately authorized free-provider update. No command below enables genuine target exploration, funds a wallet, deploys a contract or registers evidence.

## Build and verify

```powershell
pnpm.cmd install --frozen-lockfile --ignore-scripts
pnpm.cmd --dir tests/browser exec playwright install chromium
pnpm.cmd build
pnpm.cmd check
```

Stop development/API processes before checks if they occupy test ports 3000, 3001, 3012 or 3014. Installation is explicit and frozen; do not update package versions to resolve a failing check.

## Start the real Fastify process safely

Use a separate terminal at the checkout root:

```powershell
$env:AI_PROVIDER = 'groq'
$env:AI_ALLOW_PAID_MODELS = 'false'
$env:AI_FALLBACK_ENABLED = 'false'
$env:AI_MAX_REQUESTS_PER_SCAN = '2'
$env:AI_MAX_RETRIES = '1'
$env:AI_REQUEST_TIMEOUT_MS = '10000'
$env:LABUG_API_HOST = '127.0.0.1'
$env:LABUG_API_PORT = '3002'
$env:LABUG_SANDBOX_MODE = 'disabled'
$env:LABUG_ALLOWED_ORIGINS = ''
$env:LABUG_ALLOW_LOCAL_DEMO = 'false'
node apps/api/dist/main.js
```

This starts an actual API with its default in-memory SQLite store. With no provider credential it reports engine unavailable. The browser component checks executable presence, **not container isolation**. Missing Stellar is reported unavailable. Verify the real response in another terminal:

```powershell
curl.exe -i http://127.0.0.1:3002/api/health
```

Expected HTTP 503 is an honest degraded health response, not a successful scan. No browser session opens for a health request. A long-lived demonstration needs an approved private `LABUG_DATABASE_PATH`, durable artifact storage and correct dependency wiring; memory storage resets on restart.

Do not set a provider key here to activate discovery until Member 3 verifies the browser/container topology. Current `PlaywrightBrowserRunner` launches Chromium from its own process; `DisabledExecutionSandbox` alone does not prevent that explorer path. This phase does not call scan/fix on the real engine. Paid Anthropic inference is not used.

## Optional authenticated local owner bridge

The web defaults to same-origin `/api`. The Next route handler delegates **read-only** requests to Fastify; this eliminates browser-to-Fastify CORS and keeps the bearer token server-side. Owner authentication uses a separate HTTP Basic credential on numeric loopback only. Open `/connect` and use the browser's native owner prompt. The backend bearer token is never the password entered into that prompt.

Private configuration files are not committed or copied into the runtime planner. Prepare two approved private files outside the repository, using trusted local tooling. Do not paste credentials into a chat, GitHub comment or shell history:

| Private API process file                                                | Value/purpose                                                                                                          |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `LABUG_API_TOKENS`                                                      | JSON token-to-actor map; independently generated bearer token, at least 16 characters, mapped to the owner identifier. |
| `LABUG_API_HOST`, `LABUG_API_PORT`                                      | `127.0.0.1`, `3002`.                                                                                                   |
| `AI_ALLOW_PAID_MODELS`, `AI_FALLBACK_ENABLED`                           | `false`, `false` for controlled local preparation.                                                                     |
| `LABUG_SANDBOX_MODE`, `LABUG_ALLOWED_ORIGINS`, `LABUG_ALLOW_LOCAL_DEMO` | `disabled`, empty, `false`; do not enable target execution.                                                            |

| Private web process file | Value/purpose                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| `LABUG_LOCAL_BRIDGE`     | `enabled`; omission leaves bridge unavailable.                                                          |
| `LABUG_BRIDGE_ORIGIN`    | Exactly `http://127.0.0.1:3000`, with no trailing slash.                                                |
| `LABUG_BACKEND_URL`      | Exactly `http://127.0.0.1:3002`, with no path/trailing slash.                                           |
| `LABUG_BACKEND_TOKEN`    | The private API token for this one owner; never serialized to React props.                              |
| `LABUG_BRIDGE_USERNAME`  | That owner identifier, for example `member-1`.                                                          |
| `LABUG_BRIDGE_PASSWORD`  | Independently generated printable ASCII owner password, 24–256 characters, distinct from the API token. |
| `LABUG_WEB_MODE`         | `api`. Omit `LABUG_API_URL` so the browser uses `/api`.                                                 |

After stopping earlier servers, launch each process in its own terminal, using the actual private file locations:

```powershell
$apiConfiguration = Read-Host 'Approved private API configuration file path'
if (-not (Test-Path -LiteralPath $apiConfiguration -PathType Leaf)) { throw 'Configuration file missing' }
node --env-file=$apiConfiguration apps/api/dist/main.js
```

```powershell
$webConfiguration = Read-Host 'Approved private web configuration file path'
if (-not (Test-Path -LiteralPath $webConfiguration -PathType Leaf)) { throw 'Configuration file missing' }
node --env-file=$webConfiguration apps/web/node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3000
```

Do not print or inspect file contents in logs. Clear contradictory inherited `LABUG_*` overrides before starting: Node's inherited environment takes precedence over its env file. The two files have separate scopes; a web process needs no AI/signing key. Open `http://127.0.0.1:3000/connect`. Basic credentials can remain cached by the browser; close the browser profile/context to end access and rotate the owner password when necessary. Do not use a shared browser profile.

Latest main supports credentialed exact-origin Fastify CORS and parsing `labug_session` HMAC cookies with `LABUG_SESSION_SECRET`. This bridge does not issue/use those cookies and needs no session secret; its private reads use the existing per-owner bearer contract. A cookie parser alone is not a completed browser login/lifetime flow.

The bridge is deliberately **not a hosted authentication system**. Keep both processes bound to `127.0.0.1`, use a trusted personal workstation, and do not tunnel/reverse-proxy/share the port. Origins other than exact numeric loopback, the demo port, mismatched Host/Origin/Fetch-Metadata and conflicting forwarding headers are rejected. Next's own matching forwarding headers are accepted. No browser cookies/headers are forwarded to Fastify; only the configured per-owner bearer token is added to private reads. Health and public verification receive no token. Responses are capped, decoded and validated against shared schemas. No arbitrary upstream URL, redirects, backend cookies or response headers are relayed.

All scan/fix POSTs return a validated 503 after origin/owner checks, with **no job submitted**. This is an intentional blocked operation while the actual browser/runner topology is unverified. There is no environment switch to bypass that block. Member 3 must provide the reviewed isolated execution path before a follow-up change enables mutations. This is stronger than merely having Docker installed and is not a substitute for API owner authentication. A hosted release also needs real session/CSRF management, credential rotation and an approved network topology; do not deploy this local bridge.

See [Next Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers), [server environment variables](https://nextjs.org/docs/app/guides/environment-variables), [authentication guidance](https://nextjs.org/docs/app/guides/authentication), and [Fetch Metadata](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Fetch_metadata). The loopback restriction is our implementation constraint, not a claim that HTTP Basic is suitable for public hosting.

## Reliable fixture fallback

In the feature checkout, with no real API/provider/wallet required:

```powershell
Remove-Item Env:LABUG_API_URL -ErrorAction SilentlyContinue
$env:LABUG_WEB_MODE = 'fixture'
pnpm.cmd dev
```

Open `http://127.0.0.1:3000/dashboard?mode=fixture`; separate payment fixture: `http://127.0.0.1:3001`. Its payments, AI progress and sample executions are labelled simulations. It is explicitly selected, never a fallback after an API error. Do not claim a genuine failed testnet transaction from this demo adapter.

## Member 3 inference handoff

The approved engine source uses `AI_PROVIDER`, `AI_MODEL`, `GROQ_API_KEY` (or `GEMINI_API_KEY`/`OPENROUTER_API_KEY`), `AI_ALLOW_PAID_MODELS`, `AI_FALLBACK_ENABLED`, `AI_MAX_REQUESTS_PER_SCAN`, `AI_MAX_RETRIES`, and `AI_REQUEST_TIMEOUT_MS`. See the exact [engine environment guide](../engine/ENVIRONMENT.md); do not confuse the retired `LABUG_AI_PROVIDER` provider selector with the current `AI_PROVIDER`.

Member 3 owns the private path and genuine free-only smoke test on his machine. No path or key is confirmed here. Refreshed main includes dedicated `smoke:ai` / `smoke:sandbox` commands and Git-workspace preparation. Once he has verified the account's free-only quota/privacy and set the actual private configuration, run the dedicated real smoke command:

```powershell
# On Member 3's configured machine, not a command to manufacture credentials here.
node --env-file=$approvedProviderConfiguration packages/core/dist/smoke.js ai
```

This command must actually execute and return its structured report; missing credentials are an error. The separate conditional unit-test smoke still skips without keys and is not live evidence. Require a valid structured result, request count, bounds, actual provider/model and redacted non-secret result location. Inspect unit tests separately for mocked rate-limit/retry handling; one successful live response does not prove live rate-limit behavior. Never deliberately exhaust a public service to demonstrate limits. No provider request, even a free one, is represented as run in this phase without its actual result.
