# F3 frontend product handoff

Owner: Member 1 / frontend and product lead. Date: **2026-11-28, Africa/Lagos**. Branch: **`feat/frontend`**. Implementation head: **`5aee27000dc091c22a6ed33d7673dc505fe38063`**. A following documentation-only commit records this handoff; obtain its exact final SHA from `git rev-parse HEAD` and the phase completion report.

F3 delivers the complete fixture-backed frontend journey and a compatible validated HTTP client boundary. It does **not** deliver the absent engine, API server, private artifact store, CLI, trusted signer or Rust contract. Real scans, sandbox execution, live payments and registry operations remain unavailable. No merge, deployment, wallet funding or transaction broadcast occurred.

## Implemented experience

| Area                     | Delivered behavior                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and design      | Original trace/bracket symbol, wordmarks, light/dark SVG variants, favicon, SVG social asset and a real PNG social endpoint. Geist Sans/Mono, white/neutral surfaces, one blue action accent, written severity/status labels.                                                                                                                                                                        |
| Landing                  | Audience and authorization, interactive four-stage illustrative preview, workflow, sabotage mechanism, Stellar trust limit, source link and copyable planned CLI names. No claim of npm publication.                                                                                                                                                                                                 |
| Dashboard                | Data from the selected adapter, browser-session history, status filtering, derived finding counts, known proof links, recent activity, empty/loading/error/retry views. No invented account-wide history endpoint.                                                                                                                                                                                   |
| Authorization            | Shared `ScanRequest` validation for target/repository/full commit, actor, exact local exception, deterministic seed, limits and explicit permission. Schema errors, focused error summary and scoped idempotency keys. Real submission requires available API engine; server authorization is still necessary.                                                                                       |
| Scan workspace           | Documented cursor-poll JSON events; current job phase/state; recorded activity; confirmed/suspected findings; supplied screenshot capability; proof-ready links. Error/reconnect preserves the last valid snapshot/cursor. Failed/cancelled/completed states are distinct. Fixture steps advance only by explicit action.                                                                            |
| Report and review        | Impact, supplied reproduction steps/source, byte/hash-checked artifacts, syntax coloring, unified/supplied-hunk split diff, regression/bisect/fuzz metadata, identifiers and provenance. Missing expected/actual prose or commands stay missing. Isolated fix request uses the immutable test digest and base commit; suspected findings cannot request fixes. Review acknowledgement is local only. |
| Sabotage                 | Four supplied executions: original fail, patched pass, removed fail, restored pass. Durations/exit/output only from records. Missing executions remain not run. The page explains test sensitivity rather than universal correctness.                                                                                                                                                                |
| Proof inspection         | Actual shared canonical manifest bytes, browser SHA-256 comparison, detached Ed25519 verification where supplied, canonical manifest download, provenance and receipt classification. This is not a complete artifact/replay archive.                                                                                                                                                                |
| Public verification      | `/verify/[txHash]`, actual shared variants, explicit hash/signature failures, missing record/network errors, verifier-versus-browser checks, supplied contract/agent/repository data, copy actions and testnet explorer links for supplied genuine-kind records. No wallet connection.                                                                                                               |
| Responsive/accessibility | All eight requested widths; local table scrolling; wrapped hashes/code/buttons; semantic labels/landmarks; skip link and visible focus; mobile Escape/focus return; error focus; copy feedback; reduced motion; tested contrast and 44px button/input/select heights.                                                                                                                                |

The fixture adapter cannot produce a genuine blockchain receipt. Its canonical hash is real math over labelled synthetic bytes; sample test metadata is not an execution result. Public verifier presentation tests use explicitly synthetic API fixtures, with ephemeral non-wallet test keys confined to Node. Published screenshots of that branch include a prominent test-only banner.

## Files and architecture

All F3 edits are within `apps/web`, `tests/browser` and `docs/frontend`. There are no dependency/version/lockfile changes. `apps/demo`, the original browser oracle, shared interfaces, root configuration, CI and teammate implementations are unchanged from F2.

| Location                   | Main contents                                                                                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/public/brand/`   | SVG symbol/wordmark variants and social preview.                                                                                                                                                                          |
| `apps/web/src/app/`        | Landing, dashboard, scan creation/workspace, bug review, proof inspection, verification lookup/result, design reference, favicon and PNG social route.                                                                    |
| `apps/web/src/components/` | Product provider/shell/navigation, dashboard/form/feed/report/proof/verification views, sabotage timeline and reusable copy/download/code/artifact/status/notice primitives.                                              |
| `apps/web/src/lib/`        | Existing validated shared client plus HTTP transport, explicit pure fixture adapter, session services, scalar form mapping, cursor/diff helpers, browser hashing/signature helpers and fixed public fixture asset loader. |
| `tests/browser/`           | Existing foundation/safety tests preserved; new brand/product/review/verification/responsive tests; immutable reproductions remain separate.                                                                              |
| `docs/frontend/`           | [Startup/routes](README.md), [design research](F3-DESIGN.md), [integration dependencies](F3-INTEGRATION.md), this handoff and [24 inspected captures](screenshots/README.md).                                             |

Existing pinned dependencies were reused. The source-owned shadcn Button and Lucide icons are integrated without a new library. Self-hosted fonts avoid build-time external font requests. Shared wire version remains **`1.0.0-proposed.1`**; frontend code does not finalize an absent teammate's API or ABI.

## Verified milestone history

Each implementation milestone was independently checked, committed and pushed without rewriting history.

| Milestone                     | Exact commit                               | Local gate                  | GitHub Actions                                                         |
| ----------------------------- | ------------------------------------------ | --------------------------- | ---------------------------------------------------------------------- |
| F3-A design/brand             | `f351fac336449a75a49087cbedafd1240e5ce3cd` | 49 unit + 7 browser passed  | [Success](https://github.com/jotel-dev/labug/actions/runs/46132413301) |
| F3-B landing/dashboard/form   | `9f547fe491824cb48b103946e41cd666dd63bf29` | 55 unit + 9 browser passed  | [Success](https://github.com/jotel-dev/labug/actions/runs/46134228807) |
| F3-C workspace/review         | `09edd13e7132b9f9817588e638a02e4eb31a36c4` | 58 unit + 12 browser passed | [Success](https://github.com/jotel-dev/labug/actions/runs/46135109025) |
| F3-D sabotage/verification    | `70ec07f74fffebe4b5c0b6bdc67c4132f0a745da` | 63 unit + 18 browser passed | [Success](https://github.com/jotel-dev/labug/actions/runs/46136580472) |
| F3-E responsive/accessibility | `5aee27000dc091c22a6ed33d7673dc505fe38063` | 63 unit + 32 browser passed | [Success](https://github.com/jotel-dev/labug/actions/runs/46138186243) |

## Actual checks and limits

Final implementation `pnpm check` completed with exit **0**: formatting, lint without warnings, strict TypeScript, shared/app production builds, **63 unit tests** (9 repository gates + 27 shared + 21 web + 6 demo) and **32 browser tests**. Tests use one worker and no retries. Integration tests explicitly report **unavailable** because Member 3 has not implemented them; Rust checks explicitly report **unavailable** because no contract exists. Neither is counted as passed.

The eight responsive runs cover 11 major page/state views each. The full synthetic verifier view is also checked at every width: **96 page/viewport combinations**. Actual mobile/desktop captures comprise those 11 views plus the full verifier result, **24 PNGs**. Every image was opened and inspected; the gallery records the visual corrections and reproduction commands. The height assertion covers buttons, non-checkbox inputs and selects. This is Chromium coverage, not exhaustive cross-browser or assistive-technology certification.

The first expanded browser run had two failures in new test code: CSS shorthand parsing in the contrast helper and an alert locator also matching Next's route announcer. The helper now normalizes colors through browser-computed RGB and checks the actual input border; the locator scopes to the application's main landmark. No functional assertion, prior test, reproduction, strict compiler setting or retry policy was weakened. Screenshot review separately exposed mobile table compression and the input border cascade; both product defects were corrected before the final passing run. A formatter check also caught a newly wrapped chained expression; formatting was corrected and the gate rerun.

Available local diagnostic logs are ignored under `.labug/f3-e-final-check.log` and `.labug/f3/`. They are development verification records, not attestation receipts. No private evidence or secrets were committed.

## Preserved fixture history

This section and the historical inventory must remain outside the runtime AI planner's accessible input. Reproduction source SHA-256 stayed exactly:

```text
2743dc0e90a5e3178a2d65aec43ffe9a5f5543f6035e9b403affe8bb3bdec6f0
```

The historical checks were rerun separately against fresh production builds in the existing detached worktree. They use the unchanged oracle, without expected-failure annotations or skips:

| Historical commit                          | Focus                                     | Observed result                                                      |
| ------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------------- |
| `7919529f2a9205585e5d51e4f732c6d0acc2ed86` | Known-good baseline, all three assertions | **3 passed**, exit 0.                                                |
| `e15a5d787800a32a9d9f9d7938bb93e6494c983d` | Outcome introduction                      | **1 assertion failure**, exit 1.                                     |
| `459f889389332f8a03b97fa64cb90c2e7ef8928c` | Validation introduction                   | **1 assertion failure**, exit 1.                                     |
| `67636538e38fdcef425237f74e8423174bb10499` | Duplicate introduction                    | **1 assertion failure**, exit 1.                                     |
| F3 implementation tree                     | All planted defects                       | **3 assertion failures**, exit 1; no runner/compiler/network errors. |

The historical helper verifies source digests before and after, JSON report counts, absence of runner errors/skips/flakiness and assertion-failure classification. These intentional failures are fixture evidence, not passing product tests or a fabricated sabotage proof. The exact final HEAD is checked once more after the documentation commit; its result and SHA are reported in the phase completion message.

Preserved main remains `8b17d01fca606a73660ab353ec224507f808886d`, with a clean main checkout. Original F2 `99dbebe22cec611284c89a55761c0e868d5c97cb`, all F1 introducing commits and baseline remain ancestors. Original stash `16049167fb972920762d552de4fd09d5775527d3` is retained. No branch/stash was deleted, no force push occurred, and main was not merged or deployed.

## Live integration readiness and blockers

The frontend is ready to consume reviewed shared responses. The overall live product is **not ready** until these dependencies are implemented and verified:

1. **Member 3 / lead:** accept or version the proposed schemas/API; authenticated actor/session binding; exact allowlist/DNS/redirect/subrequest policy; restricted runner containers/resource limits; job persistence and cursor-event delivery.
2. **Member 3 / lead:** agree owner-scoped artifact delivery and authorization. Current API artifact reader returns unavailable. Decide retained proof associations/history and whether expected/actual prose or reviewed reproduction recipes need versioned fields. No undocumented route is assumed.
3. **Member 2:** review ABI and implement Rust registry, authorized-agent binding, SDK/Horizon/RPC helpers and verified disposable testnet accounts. The frontend requires normalized genuine receipt/verification responses, not direct wallet access.
4. **Member 2 / Member 3:** trusted signer outside model/browser execution; actual canonical artifact collection, immutable fail/pass/fail/pass, real bisect and bounded seeded fuzz results before any honest seal. All provided execution metadata must retain provenance.
5. **Human / team lead:** approve deployment and any registry broadcast separately. A real testnet transaction hash/contract ID must come from observed outcomes; none is invented here.

## Recommended F4 plan

F4 is a recommendation, not executed work. Begin with joint schema/ABI acceptance and explicit API deployment/routing configuration. Connect authenticated health/create/read/event operations while retaining explicit source mode and failure states. Verify server rejection of unauthorized targets, redirect escapes and private-network access before using any target browser.

Then connect a digest-scoped authorized artifact reader, persist/associate real proof metadata and show actual reproduction/patch/regression/sabotage/bisect/fuzz outputs. Keep the prewritten oracle and planted inventory outside planner inputs, and pin the baseline/test digest across all fix stages.

After Member 2 verifies testnet accounts and network and humans approve chain operations, replace the demo adapter with bounded trusted SDK helpers. Observe actual Horizon payment outcomes/balances and retain transaction hashes only when supplied by the network. Run the Rust registry checks, register a real signed digest through Soroban RPC, and independently verify the returned receipt, signature/account binding and package bytes in web and CLI.

Finish with integrated failure-path tests, a full available gate, reviewed mobile/desktop screenshots of genuine observations, pinned replay instructions and a human diff review. Explain which actions are automated, fixture-prepared, blocked or manually approved. Stellar records evidence integrity; it never establishes universal software correctness.

## Exact startup commands

From the feature checkout root, using the pinned versions and with free loopback ports:

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm --dir tests/browser exec playwright install chromium
pnpm dev
```

On this Windows shell, use `pnpm.cmd` for each command. Open `http://127.0.0.1:3000/dashboard?mode=fixture` for the complete explicit simulation, or `http://127.0.0.1:3000` for the landing page. The independent demo is `http://127.0.0.1:3001`. No wallet, Claude API key, testnet account or signing secret is required for this frontend walkthrough. See [frontend development](README.md) for individual app and production-preview commands.
