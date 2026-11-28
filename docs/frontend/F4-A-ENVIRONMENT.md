# F4-A frontend integration configuration

Only the following allowlisted settings are consumed by the frontend. `apps/web/.env.example` contains placeholders only, following the root convention. Do not commit real `.env*` files or copy placeholder values into a build. Use process environment variables or a private `apps/web/.env.local`.

| Variable                 | Actual default          | Meaning / validation                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LABUG_API_URL`          | `/api`                  | Documented API prefix on the same origin. Alternatively, a trusted HTTPS backend origin with optional `/api` suffix. Explicit loopback HTTP (`127.0.0.1`, `localhost`, `[::1]`) is accepted for local backend development only. Credentials, queries, fragments, arbitrary paths, percent escapes, traversal and protocol-relative URLs are rejected. |
| `LABUG_WEB_MODE`         | `api`                   | Default product data source: `api` or `fixture`. Invalid values stop configuration rather than enabling simulation.                                                                                                                                                                                                                                   |
| `LABUG_API_TIMEOUT_MS`   | `10000`                 | Integer 1000–30000; bounds each HTTP attempt, including its response body.                                                                                                                                                                                                                                                                            |
| `LABUG_API_READ_RETRIES` | `0`                     | Integer 0–2. Only transient GET failures can be retried, and only when retryable. Delays are 250/500 ms. POSTs are never automatically retried, even with an idempotency key.                                                                                                                                                                         |
| `LABUG_WEB_ORIGIN`       | `http://127.0.0.1:3000` | Existing shared-origin-validated social metadata setting; not an API address or authorization scope.                                                                                                                                                                                                                                                  |

`api` means the live HTTP boundary, not a claim that an engine or network operation exists. `?mode=fixture` explicitly selects the simulated adapter; `?mode=api` explicitly selects HTTP, including when the configured default is fixture. Unknown/repeated mode parameters resolve to API, never simulation. Product links preserve the selected mode and **Exit simulation** explicitly selects API. Failed requests cannot select fixture mode.

The server serializes only API URL, default mode, timeout and read retry budget into `ProductProvider`. The full environment is never passed to the client. These four values are intentionally public. Landing, design and product routes render dynamically; the CORS test verifies configuration supplied to a production start process. Set values before dev/build/start and restart/full-reload when changing them: a mounted provider retains its configuration. Set static social metadata before building. This phase adds no public runtime configuration endpoint. See [Next.js environment guidance](https://nextjs.org/docs/app/guides/environment-variables).

## Local commands that work now

From the feature checkout root, with pinned Node 24.15.0 / pnpm 12.16.1 and dependencies installed:

```powershell
# Explicit simulation, no API key, backend or wallet required.
$env:LABUG_WEB_MODE = 'fixture'
Remove-Item Env:LABUG_API_URL -ErrorAction SilentlyContinue
pnpm.cmd dev
```

Open `http://127.0.0.1:3000/dashboard?mode=fixture`; payment demo is `http://127.0.0.1:3001`. Stop servers before production/browser checks.

To exercise unavailable API mode today, or connect a reviewed local API once Member 3 supplies one:

```powershell
$env:LABUG_WEB_MODE = 'api'
$env:LABUG_API_URL = 'http://127.0.0.1:3002/api'
$env:LABUG_API_TIMEOUT_MS = '10000'
$env:LABUG_API_READ_RETRIES = '0'
pnpm.cmd dev
```

**No API process is started by this command.** Port 3002 matches the latest inspected engine's default, but that implementation is not merged into this frontend checkout. Authentication/CORS and production pipeline wiring also remain blocked; setting a URL cannot resolve them. Do not activate genuine target execution from this phase.

The latest remote engine now provides these commands, to be used only in a reviewed engine/integration checkout **after** owners configure private API tokens, provider/runtime/isolation policy and the browser-auth/CORS agreement:

```sh
pnpm --filter @labug/shared build
pnpm --filter @labug/core build
pnpm --filter @labug/api build
pnpm --filter @labug/api start
```

They were inspected, not executed in F4-A. `LABUG_API_HOST` defaults to `127.0.0.1`, `LABUG_API_PORT` to `3002`, `LABUG_DATABASE_PATH` to `:memory:` and `LABUG_CORS_ORIGINS` to the local web origin. Persistent SQLite requires an explicit private file/volume, not the in-memory default. `LABUG_API_TOKENS` is a private backend token-to-actor map; no example usable token is published here.

After testing, clear local overrides before default-config checks:

```powershell
Remove-Item Env:LABUG_WEB_MODE, Env:LABUG_API_URL, Env:LABUG_API_TIMEOUT_MS, Env:LABUG_API_READ_RETRIES -ErrorAction SilentlyContinue
pnpm.cmd check
```

On other shells, use equivalent process-scoped exports and `pnpm`. Fresh setup remains `pnpm install --frozen-lockfile --ignore-scripts` and `pnpm --dir tests/browser exec playwright install chromium`.

## Authentication, origins and cancellation

Relative `/api` requests use same-origin cookies; explicit backend origins use `credentials: include`. Redirects are rejected. The API provides bearer-authenticated owner scope, but a reviewed browser session/CSRF/origin flow is still needed; a submitted `actorId` or checkbox is not authentication. Cross-origin requests require exact trusted frontend origins, credentials enabled, `GET/POST/OPTIONS`, and allowed `Content-Type` / `Idempotency-Key` headers. A credentialed response cannot use wildcard origin. Cookie SameSite/Secure/domain policy and browser third-party-cookie restrictions must be tested with the real hosting arrangement. Prefer a reviewed same-origin HTTPS routing layer when practical; none is implemented here. See [CORS documentation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS).

**Latest backend compatibility gap:** inspected engine `fc6e831` currently authenticates owner routes with `Authorization: Bearer`, not a browser cookie/session, and its CORS registration does not enable credentialed responses. The frontend does not expose `LABUG_API_TOKENS` or invent a login route. Its real CORS test uses a controlled compatible server; it is not proof of authentication against this Fastify implementation. Lead/Member 3 must agree a safe browser session or a reviewed trusted auth bridge and corresponding CORS policy before genuine private API activation. Do not disable authentication or publish a static service token to make the UI work. See [current readiness](F4-A-READINESS.md).

An HTTPS page refuses a configured HTTP API rather than relying on mixed-content exceptions. The frontend makes no claim of target SSRF protection; API address configuration is separate from server-authorized scan origins. The sole local **target** exception remains exactly `http://127.0.0.1:3001`, granted explicitly per scan.

Cancellation aborts the frontend HTTP request and prevents stale UI updates. It is not a backend job cancellation or rollback; v1 has no cancel endpoint. An aborted/timed-out mutation can still complete on the server. The UI retains the request's idempotency key while that view remains mounted; the server must persist idempotency and jobs atomically. Reconcile an ambiguous result before submitting a new request after navigation/reload.

Response bodies are bounded to 1 MiB while reading bytes, decoded as UTF-8, parsed as JSON and checked against shared schemas and identity/cursor invariants. Error bodies preserve validated code/status/request ID/retryability. Schema-invalid content, conflicting identities and nonretryable responses never become simulated records. Request timeouts and user cancellation are distinct. No unbounded background retry is added.

## Stellar and secret configuration

Stellar testnet and its passphrase remain fixed by shared runtime schemas. The frontend needs **no** Horizon URL, RPC URL, Friendbot URL, contract environment value or wallet connection: supplied observations/receipts carry public fields. It shows actual supplied hashes, outcomes, ledger, balances, agent/contract IDs and verification status; it does not create observations or perform chain operations. Registration can be unavailable/pending without an invented receipt.

Backend-only settings include database/scope/signer/network values from the root example and current engine/API configuration: `LABUG_DATABASE_PATH`, `LABUG_ALLOWED_ORIGINS`, `LABUG_SIGNER_SOCKET`, `STELLAR_NETWORK`, `STELLAR_HORIZON_URL`, `STELLAR_RPC_URL`, `STELLAR_FRIENDBOT_URL`, `LABUG_REGISTRY_CONTRACT_ID`, `LABUG_API_TOKENS` and `LABUG_CORS_ORIGINS`. Latest engine additionally documents `AI_PROVIDER`, inference budgets, `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `OLLAMA_BASE_URL` and sandbox/artifact settings. Root's historical `ANTHROPIC_API_KEY` placeholder is not a frontend setting or evidence of current provider availability. Read the exact engine-tip environment guide before configuring backend-only values; no provider secret or whole environment is serialized here.

Never add AI keys, wallet secrets, signing keys or backend bearer tokens to `NEXT_PUBLIC_*`, client props, UI scripts or browser storage. Contract IDs must come from an approved observed deployment. Keep the simulated demo adapter until helpers, network/accounts, authorization and trusted signing have been independently verified.
