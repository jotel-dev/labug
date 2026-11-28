# F4-A team integration readiness

Member 1 / frontend integration and team lead. Inspection date: 2026-11-28 (Africa/Lagos). Input frontend HEAD: `9fceb581424715888309fa2543fd9f53c1d27350`. **Remote main and engine advanced during this phase; this report supersedes the initial E0-only inspection.** No branches were merged or deployed by this phase, and no teammate implementation was executed or modified.

## Latest observed remote state

| Remote branch    | Exact observed commit                                                                              | Actual inspected contents / CI                                                                                                                                                                                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feat/frontend`  | F3 input `9fceb581424715888309fa2543fd9f53c1d27350`, followed by F4-A commits in the final handoff | F3 UI plus configurable/cancellable validated HTTP, cursor events, controlled integration tests. Final feature SHA/CI reported after push.                                                                                                                                                        |
| `feat/engine`    | `fc6e83119053b51dc7bebcedf05c7931c9fab9d1`                                                         | Nine Fastify routes, SQLite store/idempotency, CLI, actual engine phase classes, provider router and tests. [CI passed](https://github.com/jotel-dev/labug/actions/runs/46141390492). Live capabilities still depend on production wiring, credentials, isolation and Stellar adapters.           |
| `main`           | `91d8bf1f194c99da891bbcb609400b43dbef5b8e`                                                         | Advanced externally: PR #2 merged engine through `3af5c58436f7432a19961dc884cc05e4333a5264`; next commit adds a one-byte root `Smart-Contract` marker. [CI passed](https://github.com/jotel-dev/labug/actions/runs/46141474752). Main does not yet contain the later free-provider engine commit. |
| `feat/stellar`   | **Absent**                                                                                         | No feature tip or implementation to merge.                                                                                                                                                                                                                                                        |
| `Smart-Contract` | `8b17d01fca606a73660ab353ec224507f808886d`                                                         | Alternate remote branch remains bootstrap-only. No Cargo workspace, Rust source, Wasm, contract tests, SDK helpers or deployment record. The similarly named root marker on main is not a contract artifact.                                                                                      |

The local main checkout remains clean at `8b17d01fca606a73660ab353ec224507f808886d`; it was not reset or pulled to overwrite work. The original stash and all F1/F2/F3 history are preserved. Distinguish “main was not changed by this phase” from the external remote advance.

Initially engine `d143c1e4125e446ef703ccd53795240e1427dc53` had only E0 and failed clean typechecking on missing shared build exports ([historical run](https://github.com/jotel-dev/labug/actions/runs/46138665683)). Member 3 subsequently implemented more components and fixed build ordering in `3af5c58`; that failure is **resolved on the latest observed engine tip**. The frontend's F2 shared-build preparation is retained. CI success is not evidence that live model calls, Docker isolation or testnet attestation occurred.

`packages/shared`, `docs/API.md`, `docs/INTEGRATION.md` and the evidence specification did not change between the original and latest engine snapshots. Wire version remains `1.0.0-proposed.1`; implementation consumption is not explicit Member 2/3 acceptance or an accepted ABI.

## Implementation checklist / ownership

- Preserve F3 UI, all 95 original tests and the immutable oracle.
- Complete frontend HTTP configuration, timeouts, cancellation, bounded response reads, documented errors and opt-in finite GET retries; never automatically retry mutations.
- Retain cursor-poll JSON and shared schemas; handle ordering/replay/conflicts, terminal state, disconnection, resumption and cleanup.
- Keep explicit fixture/API separation without fallback; show supplied Stellar observations without signing/querying the chain.
- Add controlled HTTP and browser tests, public environment documentation, current team decisions, deployment assessment and F4-B acceptance gates.
- Run available gates and independent historical checks; push only verified feature commits and check exact-HEAD CI.

Only `apps/web`, `tests/browser` and `docs/frontend` change. No new dependencies, shared types, teammate code, root configuration/lockfile or CI edits. No integration branch is created in F4-A.

## HTTP endpoint and component readiness

All nine documented routes now exist in the **remote engine source**, not in this unmerged frontend checkout. The frontend consumes unchanged shared schemas and does not implement a backend.

| Frontend consumer                     | Exact operation / shared input                                                                        | Remaining integration dependency                                                                                                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ScanDraft`                           | `GET /api/health`, `POST /api/scans` → `ScanJob`                                                      | Authenticated principal, scope/expiry and sandbox admission. UI requires reported engine and browser readiness, with server checks authoritative.                                    |
| `Dashboard`                           | Known-session jobs, bugs, proof cache and health                                                      | No invented global history endpoint. Scoped requests share API session maps, isolated from fixture maps. Durable account-wide history remains a reviewed API decision.               |
| `ScanSummary` / feed                  | `GET /api/scans/:scanId`, `/events?after=N`, `/bugs`                                                  | Actual server persistence/order, owner scope and terminal/fix semantics.                                                                                                             |
| `BugDetails`                          | `GET /api/bugs/:bugId` → `BugReport` / `ReproductionEvidence`; `POST /api/bugs/:bugId/fix` → `FixJob` | Immutable base/test preconditions and production repair dependency wiring. Suspected findings cannot request fixes.                                                                  |
| Code/artifact display                 | Shared artifact descriptors and trusted reader                                                        | No agreed HTTP artifact endpoint. Current API reader returns unavailable; bytes must be delivered through reviewed owner-scoped digest access, never arbitrary repository-path URLs. |
| Patch/regression/sabotage/bisect/fuzz | `ProofBundle.manifest` evidence fields                                                                | Actual trusted execution/provenance; phase entry never implies a pass. No missing result is manufactured.                                                                            |
| Proof / payment observations          | `GET /api/proofs/:proofId` → `ProofBundle`, shared transaction union                                  | Supplied receipt/agent/contract/hash and Horizon/UI/balances; browser hash/signature checks. No SDK/RPC/signer or new payment adapter.                                               |
| Public verification                   | `GET /api/verify/:txHash` → `VerificationResult`; optional authorized proof lookup                    | Injected registry reader, signature/account binding, actual network observations and public/private artifact policy.                                                                 |

## Concrete compatibility blockers found in latest source

1. **Browser authentication/CORS is not agreed.** `apps/api/src/server.ts` authenticates owner routes only through `Authorization: Bearer`, using `LABUG_API_TOKENS` or an injected resolver. It does not implement a browser login/cookie session. The frontend intentionally has no backend bearer token in environment/client props and uses cookies (`include` for explicit origins). The inspected CORS registration sets exact origins/allowed headers but does not enable credentialed responses. Merely pointing this frontend at it cannot authenticate private operations, and cross-origin credentialed reads require CORS agreement. Do not publish a static backend token in `NEXT_PUBLIC_*`, fake login, disable auth or silently select fixtures. Lead/Member 3 must agree a safe browser session or a reviewed trusted same-origin auth bridge and corresponding CORS/CSRF policy before live activation. No bridge/login endpoint is invented here.
2. **Classes exist, but production bootstrap is incomplete.** Latest `apps/api/src/main.ts` injects store/artifacts/AI/browser/sandbox/explorer into `buildApiServer`; it does not inject reproduction/patch/evidence/attestation dependencies. The fix path explicitly fails unavailable when `patchEngine` is missing. Engine phase source and deterministic E2E tests therefore do not establish a working production scan-to-proof bootstrap.
3. **Real isolation remains unverified.** The owner handoff reports Docker/WSL absent locally and uses disabled sandbox by default. `PlaywrightBrowserRunner` now launches real Chromium from its process; this source inspection does not demonstrate browser-in-container deployment. Require an actual restricted execution/browser topology, resource/egress tests and immutable mounts before live target execution. `127.0.0.1:3001` must be reachable inside the reviewed namespace without widening the target exception or using unrestricted host networking.
4. **No live Stellar implementation.** Registry/signer interfaces exist, but there is no accepted ABI, Rust/Wasm deployment or verified account/helper on the inspected branches. Preserve the simulated payment demo and unavailable registration.
5. **Provider availability is not provisioned usage.** Latest engine adds Groq/Gemini/OpenRouter/Ollama and deterministic providers with inference budgets. Its handoff reports no live free-tier keys and CI uses deterministic/mocked inputs. Credentials, actual account/model free allowances, privacy/retention consent or installed local model/hardware must be verified before genuine inference. No provider is automatically enabled by this frontend.

The engine [source at the inspected tip](https://github.com/jotel-dev/labug/tree/fc6e83119053b51dc7bebcedf05c7931c9fab9d1), especially `apps/api/src/main.ts`, `server.ts`, `config.ts`, `docs/engine/API-INTEGRATION.md`, `ENVIRONMENT.md` and `HANDOFF.md`, supports this distinction between implemented source and operational integration. The E7 integration test uses deterministic AI and injected browser/sandbox/signing/registry doubles; its name is not proof of live execution. It was not rerun on this frontend branch.

## Event and transport decisions

The API must return a contiguous ascending page beginning at the requested cursor plus one, at most 200 items. Incorrect HTTP cursors, foreign identities, gaps and malformed duplicates are rejected. A local identical valid page replay is idempotent by `(scanId, sequence)`; changed canonical event content is a conflict. The F3 strict append helper/tests remain preserved.

Polling uses one request chain per mounted effect, 1.5-second intervals, a 10-minute automatic window and 2,000-event display cap. A validated event/job/bug snapshot commits with its cursor; reconnect retains that cursor and data. Terminal pages stop after draining; explicit fix activity can resume on refresh. Cleanup aborts pending reads/timers. Caller cancellation is a frontend transport capability, not a new job-cancel endpoint.

GET retries default to zero; an operator can enable at most two transient retryable attempts beyond the first. Mutations never automatically replay. All bodies/deadlines/budgets are bounded. A cancelled mutation can still finish server-side; reconcile it before a new submission after reload. No shared wire type/status/error code or operation changes.

## Team decisions and integration sequence

| Owner           | Next concrete decision / evidence                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lead + Member 3 | Safe browser auth/CORS/CSRF agreement; authoritative actor mapping, preserved idempotency and actual readiness admission.                                                       |
| Member 3        | Complete production dependency injection, private artifact delivery/proof associations, durable recovery, real restricted browser/runner tests and usable approved AI provider. |
| Member 2 + lead | Actual feature branch, ABI/canonical/signing-profile approval, Rust checks/Wasm, verified testnet helpers/accounts and trusted signer.                                          |
| Member 1        | Consume accepted auth/artifact/network responses after approval; retain clear unavailable/fixture states and regression coverage.                                               |
| Human           | Separate approval for branch merges, deployment, wallet funding/broadcast and release.                                                                                          |

After separate approval, recommend **`integration/f4-b` from the then-current `origin/main`**. Main now already includes engine through `3af5c58`; do not redo that merge or assume it still contains only bootstrap.

1. Record fresh SHAs and approve interface/auth/security decisions. Preserve feature branches, stash, F1 baseline and distinct introducing commits; do not squash that history.
2. Merge the verified frontend tip into the dedicated integration branch. Main/engine and frontend currently overlap only at **`pnpm-lock.yaml`** in branch-delta path comparison. This is a potential reconciliation point, not a confirmed textual merge conflict: no trial merge was performed.
3. Merge the newer `feat/engine` delta (`fc6e831` at inspection), including its free-provider work not yet on the observed main. Reconcile both sets of importers with Node **24.15.0** / pnpm **12.16.1**; do not take one complete lockfile or enable install scripts to silence errors. Require a clean frozen install afterward.
4. Retain authoritative frontend/root catalog pins. Latest engine core uses `playwright@1.65.1`, shared/zod links and native provider HTTP; it no longer declares the initial `@anthropic-ai/sdk` dependency. API declares `fastify@5.12.8`, `@fastify/cors@11.4.3`; CLI declares `commander@15.1.0`. These existing branch declarations were inspected, not newly installed or upgraded here. Owners/lead verify the combined graph and runtime compatibility before acceptance.
5. Merge a real reviewed Member 2 tip when it exists. Reconcile exact Cargo/SDK pins, lockfiles/toolchains, canonical bytes, repository/record IDs, account authorization, duplicate policy, errors, TTL and u64 representations. The bootstrap alternate branch/root marker is not a contract implementation.
6. Run formatting/lint, shared/core build ordering + strict types, package builds/unit tests, available engine/API/CLI integrations and frontend/browser/adapter checks. Run Rust format/check/clippy/test/release Wasm when a contract exists. Re-run historical oracles separately. Require root `pnpm check`, genuine isolated acceptance and exact-branch CI before requesting any main merge or deployment.

These are repository coordination deliverables, not claims that teammates approved them or were sent messages. No teammate code, lockfile reconciliation, merge, deployment or live provider/ledger operation occurred in F4-A.

## F4-B genuine acceptance

Authenticate an owner and authorize an exact target/repository/commit. A restricted real browser discovers behavior without the hidden inventory/oracle. Preserve an actual immutable assertion-failing reproduction through patch pass, removal fail and restoration pass, with real regressions/bisect/bounded seeded fuzz. Runner/compiler/network failures cannot substitute for assertion failures.

Collect redacted immutable artifacts, independently validate canonical bytes/signature/account binding outside model execution and obtain a genuine approved testnet registry outcome. Verify it through web/API/CLI with actual network observations and package hashes. Test auth/scope/private artifact/unavailable network/invalid signature/hash/duplicate paths and persistence/reconnection. Humans review diffs and approve operations. Stellar registers referenced evidence integrity, not software correctness.

Until those gates pass, use the [explicit local fallback](F4-A-ENVIRONMENT.md), [deployment assessment](F4-A-DEPLOYMENT.md) and [verified frontend handoff](F4-A-HANDOFF.md).
