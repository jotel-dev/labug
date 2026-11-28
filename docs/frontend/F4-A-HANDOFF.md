# F4-A verified integration preparation handoff

Member 1 / frontend integration and technical lead. Date: 2026-11-28 (Africa/Lagos). Branch: `feat/frontend`. Input F3 HEAD: `9fceb581424715888309fa2543fd9f53c1d27350`.

F4-A completes frontend **integration readiness**, not the absent full-stack engine or registry. It preserves F3's product experience and separates supplied evidence from actual independent network verification. No teammate branch was merged or modified, no integration branch was created, no dependency installed/upgraded, and no deployment, wallet funding, signing-service operation or transaction broadcast occurred.

## Implemented changes

- `product-api.ts`: all nine documented HTTP operations, unchanged shared schemas/identity checks, configurable validated API origin, credential policy, rejected redirects, bounded byte-stream/UTF-8/JSON reads, per-attempt deadlines, caller cancellation, validated error metadata and opt-in finite transient GET retries. No automatic POST retry or fixture fallback.
- `api-config.ts`, `web-config.server.ts`, provider/routes: only four public settings cross the server/client boundary. Explicit fixture/API links override a configured default, including landing/design navigation. Invalid mode parameters do not activate fixtures. Server-side credentials never become public configuration.
- `product-services.ts`, `use-resource.ts` and consuming views: per-effect/mutation request scopes share API session metadata, remain isolated from fixture metadata and abort when the page leaves. HTTP abort is not a backend job cancellation or mutation rollback.
- `use-scan-feed.ts`, `event-view.ts`: existing cursor-poll JSON with ordered validated pages; identical local replay deduplicates; conflicting duplicates/gaps fail. Reconnect retains the accepted snapshot/cursor; terminal work stops polling; effect cleanup cancels requests/timers. Existing strict F3 append helper/tests remain intact.
- `StellarObservations` / `stellar-view.ts`: supplied shared transaction outcomes, ledger/account/hash, exact stroop-to-XLM balance display and UI/Horizon comparison. Simulated, not-submitted and testnet branches remain distinct. No SDK, RPC, signing key or contract call is added. API artifact delivery remains explicitly unavailable.
- `http-adapter.test.ts`, `event-integration.test.ts`, `stellar-view.test.ts`, `live-adapter.spec.ts`: controlled real loopback HTTP tests, request/response/error/cancellation/retry checks, browser reconnection and fixture separation, invalid proof/signature states and an actual browser CORS/configuration test using disposable test servers. None demonstrates AI execution or a live ledger result.

## Team status and prerequisites

The [readiness report](F4-A-READINESS.md) records exact remote SHAs, each component's dependency, owner decisions, conflicts and merge sequence. **Remotes advanced during F4-A.** Latest observed `feat/engine` is `fc6e83119053b51dc7bebcedf05c7931c9fab9d1`, with all nine Fastify routes, SQLite/CLI, actual engine phase classes and a free-provider router; [its CI passes](https://github.com/jotel-dev/labug/actions/runs/46141390492). The earlier shared-export typecheck failure was resolved by Member 3 in `3af5c58`. These implementations were inspected, not merged/executed here; deterministic/injected E2E tests do not establish live discovery or blockchain use.

`feat/stellar` is absent. Alternate `Smart-Contract` remains `8b17d01fca606a73660ab353ec224507f808886d`. Remote main advanced externally to `91d8bf1f194c99da891bbcb609400b43dbef5b8e`, containing the engine merge through `3af5c58` and a one-byte root marker, not a Rust contract. Local main remains clean at the original bootstrap SHA. No accepted ABI, Rust/Wasm artifact, SDK helper, account/deployment record or trusted signer is available. Shared version `1.0.0-proposed.1` remains proposed and unchanged.

Live activation is blocked by a concrete browser-auth/CORS mismatch: the inspected API accepts bearer tokens for owner routes, not a browser session, and does not enable credentialed CORS responses. The frontend does not publish backend tokens or invent login endpoints. Production API bootstrap also omits repair/evidence/registry dependency injection despite those classes existing, and actual browser/runner isolation remains unverified. Member 2's testnet helpers/signer and shared acceptance are still missing. Private artifact/history/proof linkage and trusted reproduction commands require reviewed interfaces. No teammate code is changed to hide these gaps.

With zero paid API budget, latest engine now offers free-provider/local adapter source, but credentials, actual model/organization quotas, privacy consent or local model/hardware still need verification. CI uses test doubles. The [deployment assessment](F4-A-DEPLOYMENT.md) links current official capabilities and explains why free frontend/API preview hosting does not establish persistent Docker workers or SQLite/artifact durability. The working local fixture fallback requires no provider; no cloud infrastructure is provisioned.

## Actual verification

- Frontend unit runner: **33 passed**, including all original 21 and 12 new HTTP/event/Stellar display cases.
- Browser runner: **41 passed**, including all original 32 and nine new integration cases; one worker, no retries/skips. Existing eight-width coverage remains active.
- Lint, strict typechecking and production builds passed. Authored/dependency checking remains strict; no `skipLibCheck`, ignored build errors, expected-failure markings or test bypasses were introduced.
- Complete available frontend-branch `pnpm check`: **75 unit tests** (9 repository + 27 shared + 33 web + 6 demo) and **41 browser tests**, plus formatting/lint/strict types/builds. Engine integration and Rust checks report unavailable **in this unmerged checkout**; their remote source/CI status is documented separately and is not counted as a local pass.
- Historical baseline **3 passed**; each of the three introducing commits produced **one intended focused assertion failure** (exit 1); current implementation produced **three intended assertion failures**, with no runner/compiler/network errors. The oracle bytes stayed unchanged.

The real CORS test starts a disposable Next production process on loopback port 3012 with an explicit API origin and fixture default. A separate loopback HTTP fixture serves validated degraded health with exact-origin credentialed CORS. The test switches explicitly to API, observes an actual cross-origin request, verifies no fixture history crosses over and checks that a sentinel server credential is absent from page content. These are adapter integration observations, not a working Fastify/AI engine.

New-test issues encountered and resolved: two fixture IDs initially failed schema prefixes before reaching the intended identity assertion; a JSON-import request required `ScanRequestSchema.parse` for strict literal typing; one browser status locator also matched copy feedback and was scoped to the actual failure message. Assertions and the 95 original tests were preserved. No failure was hidden to pass CI.

The existing immutable oracle SHA-256 remains `2743dc0e90a5e3178a2d65aec43ffe9a5f5543f6035e9b403affe8bb3bdec6f0`. Historical logs/JSON reports live separately under ignored `.labug/f4-a/`; ordinary check logs are `.labug/f4-a-*.log`. Historical work reuses the unchanged baseline web production build (web source identical across all introducing commits) and rebuilds demo source for each tested commit. Intentional assertion failures stay separate from passing product checks. These records are not signed attestation evidence.

Updated mobile/desktop fixture proof views were inspected; F3's checked-in screenshot gallery remains an unchanged historical snapshot. No private evidence, production configuration or signing material is committed.

## Commits and CI

| Commit                                     | Verified change                                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `f7e3526a04b099f6937e043586a12e2428175e21` | Validated configurable/cancellable API boundary, scoped consumers and supplied Stellar observation display.         |
| `2cd5301615eddc192c81126b41f3b22368c1fd91` | Cursor-event integration, cancellation and local replay/conflict tests.                                             |
| `c8538f0918ca8ef5f30d82de592d929cd43f6940` | Browser HTTP/CORS/mode tests and configuration-aware navigation.                                                    |
| Following documentation commit             | Readiness, environment, deployment and this handoff; exact final SHA and CI URL are in the phase completion report. |

The full available gate runs before the final push; exact-HEAD GitHub Actions and branch synchronization are checked afterward. No CI success is assumed from a local test or from an earlier commit. Main, original stash, baseline/introducing ancestry, all original tests, demo, schemas and root pins/configuration remain preserved.

## Startup and reliable fallback

From this feature checkout root, with Node 24.15.0 / pnpm 12.16.1 and installed dependencies, PowerShell:

```powershell
$env:LABUG_WEB_MODE = 'fixture'
pnpm.cmd dev
```

Open `http://127.0.0.1:3000/dashboard?mode=fixture`. The separate simulated payment lab is `http://127.0.0.1:3001`. No AI API key, backend, signing key, wallet or chain access is required. The [environment guide](F4-A-ENVIRONMENT.md) includes fresh setup, explicit API-origin commands and inspected engine-start commands for a future reviewed integration checkout. Setting a URL does not merge/start that service or solve the auth/runtime blockers.

## Recommended F4-B execution

Do not start F4-B or merge automatically. Obtain separate approval for `integration/f4-b` from the latest main, which already contains engine through `3af5c58`. Agree browser auth/CORS and shared API/evidence/ABI decisions first. Merge verified frontend, the newer engine delta, then an actual reviewed Stellar tip; reconcile importer sets with pinned pnpm and verify a clean frozen install. Register available component checks and require full CI without weakening strictness.

Member 3 completes a safe browser auth flow and production dependency wiring, proves durable state/artifacts and restricted browser/execution topology, and verifies the selected zero-budget provider. Member 2 verifies Rust/SDK/testnet/account/signer prerequisites. Require genuine isolated discovery, immutable fail/pass/fail/pass, bisect/fuzz, canonical artifacts and independent signature/account/registry outcomes before claiming end-to-end success. Human approval remains necessary for deployment, broadcast, merging and release. Stellar proves referenced evidence integrity, not software correctness.
