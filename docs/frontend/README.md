# Member 1 — Frontend development

The separately authorized [CLI/web workspace integration](CLI-WORKSPACE.md) is isolated on `feat/cli-dashboard-integration`. Installation guidance is being verified independently; persistent listing, client metadata and dashboard URL changes require Member 3's implementation or approval in [issue #7](https://github.com/jotel-dev/labug/issues/7). Execution gates and the accepted implementation history remain preserved.

**F4-B accepted; frontend feature development is frozen.** See the [current dependency status](DEPENDENCY-STATUS.md): Member 3's genuine Groq inference is verified; Docker/browser isolation, Stellar handoff and complete production pipeline verification remain pending. Existing implementation, tests and evidence are preserved; the phase reports below retain their historical observations.

Current integration: **F4-B** reconciles main and the approved free-provider update into `feat/frontend`, preserving all previous work. Use [current startup/authentication](F4-LIVE-STARTUP.md), [execution handoff and blockers](F4-B-HANDOFF.md), [timed demo/Q&A](F4-DEMO-SCRIPT.md), and the [submission draft](SUBMISSION-README.md). Read-only browser requests now reach the actual Fastify API through an authenticated local server bridge; live scan/fix execution stays blocked pending verified isolation. Earlier F3/F4-A reports below are historical phase records, not current claims of missing API source.

Labug's F3 frontend runs on `feat/frontend`, building on the verified F2 history. Member 1 owns `apps/web`, `apps/demo`, `tests/browser` and `docs/frontend`. Member 2 owns Stellar/contract work; Member 3 owns the engine/API/CLI/sandbox. Root configuration and shared wire interfaces remain team-lead owned. F3 changes no teammate implementation, shared schema, dependency, demo source or immutable reproduction test.

F4-A completes configurable, cancellable HTTP consumption and cursor-event readiness while preserving the F3 UI. See [current team/dependency readiness](F4-A-READINESS.md), [actual environment settings and commands](F4-A-ENVIRONMENT.md) and [zero-budget deployment assessment](F4-A-DEPLOYMENT.md). API mode is a real HTTP boundary, not a claim of an implemented engine; missing services remain unavailable. Fixture mode never becomes a fallback for a failed API request.

The [F4-A handoff](F4-A-HANDOFF.md) records implementation, verification, commits, remaining blockers and the recommended F4-B scope.

Read root `AGENTS.md`, architecture, ownership, API, evidence, security and integration documents before implementation. Interfaces are still `1.0.0-proposed.1`, pending Members 2/3 acceptance.

## Start locally

Run from this checkout's root. On Windows, use `pnpm.cmd` if PowerShell blocks the `pnpm` shim. Use pinned Node **24.15.0** and pnpm **12.16.1**.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm --dir tests/browser exec playwright install chromium
pnpm dev
```

The root dev command builds shared exports and starts both applications on loopback:

- Web: `http://127.0.0.1:3000`.
- Explicit simulated walkthrough: `http://127.0.0.1:3000/dashboard?mode=fixture`.
- Payment demonstration: `http://127.0.0.1:3001`.

Do not expose the payment fixture through a public tunnel. No credentials are needed for the simulated walkthrough. It runs no target browser, model, shell, tests, wallet or blockchain operation. Its hashes are real digests of labelled synthetic manifest bytes, not genuine receipts.

To run one app:

```sh
pnpm --filter @labug/shared build
pnpm --filter @labug/web dev
# Separate terminal, when required:
pnpm --filter @labug/demo dev
```

Production preview after a successful build, with ports 3000/3001 free:

```sh
pnpm --filter @labug/web start
# Separate terminal:
pnpm --filter @labug/demo start
```

## Product routes

| Route               | Purpose                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `/`                 | Landing page, interactive illustrative preview, workflow, trust limits, CLI preview.      |
| `/dashboard`        | API connection and history known to the current browser session.                          |
| `/scans/new`        | Full shared request configuration and explicit authorization.                             |
| `/scans/[scanId]`   | Shared cursor-event timeline, findings and recorded scan phase/state.                     |
| `/bugs/[bugId]`     | Reproduction, supplied patch/hunks, sabotage, regression/bisect/fuzz and human review.    |
| `/proofs/[proofId]` | Canonical manifest download, browser hash/signature checks and supplied receipt metadata. |
| `/verify`           | Public transaction-hash lookup; no wallet connection.                                     |
| `/verify/[txHash]`  | Reported verification and independent checks of available manifest bytes.                 |
| `/foundation`       | Source-owned design system reference.                                                     |

Add `?mode=fixture` for an explicitly simulated data source. Mode persists through product links and never activates as an error fallback. API mode uses the documented `/api` routes with the configured base URL. The remote engine now implements those routes, but it is unmerged here and browser authentication/CORS and production pipeline wiring require agreement. Absent or incompatible services display errors and never activate fixtures; no backend credentials are exposed by this frontend.

The seeded fixture scan is `scan_fixture_v1`; its confirmed report is `bug_fixture_v1`, and its suspected report is `bug_fixture_v1_suspected`. Obtain its actual canonical proof ID from the dashboard's **Fixture package** link. New fixture scans start queued and advance only through **Advance simulated step**. Reloading resets session records and review acknowledgements. The seeded proof's digest remains stable.

## Quality gates

```sh
pnpm check
# Focused commands:
pnpm --filter @labug/web test
pnpm --filter @labug/demo test
pnpm build
pnpm test:browser
# Independent planted-target evidence: deliberately exits 1 on the current demo.
pnpm --dir tests/browser test:repro
```

Stop dev/preview servers before browser gates: managed production servers refuse existing listeners. Root `pnpm check` runs formatting, lint, strict typechecking, production builds, unit tests and every available component test. Integration and Rust checks explicitly report unavailable until implemented; neither is counted as passed.

The main browser suite verifies product behavior, safety, all eight requested widths, keyboard interactions and labelled verification fixtures. Mobile/desktop full-page screenshots are generated under `tests/browser/test-results/`; generated outputs are ignored. A reviewed set of 24 public UI captures is included in the [F3 screenshot gallery](screenshots/README.md). All transaction/account/contract data in the genuine-result **presentation tests** are synthetic test sentinels. No ledger is contacted.

Historical payment oracles stay separate from the passing product suite, with no skips, retries or expected-failure annotations. Preserve their source bytes and independently test the baseline and introducing commits. See the private [fixture inventory](fixture-inventory.md), [F1 handoff](HANDOFF.md) and [F2 handoff](F2-HANDOFF.md). **Never mount those files or the prewritten browser oracle into the runtime AI planner.**

## Design and integration

White canvas, restrained neutral borders, Geist Sans/Mono, one blue action accent, explicit severity/status text and original trace/bracket SVG branding. Fonts are self-hosted; builds do not fetch Google Fonts. Source-owned shadcn Button, Lucide icons, copy/code/diff/status/notice components, reduced-motion support, focus indicators and responsive navigation are reused throughout. [F3 design research](F3-DESIGN.md) records references and decisions.

[F3 integration boundaries](F3-INTEGRATION.md) describe the injected shared client, HTTP transport, bounded cursor polling, artifact reader, canonical hashing and verification limits. The browser verifies detached signatures only; it holds no signing key. A trusted verifier must establish registered-account binding and ledger observations. A registered hash does not prove software correctness.

The [verified F3 handoff](F3-HANDOFF.md) records milestone commits, checks, preserved history, live integration prerequisites and the recommended F4 plan.

The proposed API has no history-list, artifact-fetch, cancellation, merge or deployment endpoint. The frontend does not invent them. Private artifact delivery, authoritative actor/authentication, server authorization/SSRF/sandbox enforcement, proof associations, live testnet wallets and registry outcomes remain integration prerequisites. The demo's existing typed payment adapter remains simulated until Member 2 supplies verified helpers and a gated trusted signer.

## Workspace and versions

The root catalog and lockfile are authoritative. F3 adds no dependency. Current pins include Next **16.4.6**, React/React DOM **19.3.1**, TypeScript **6.0.3**, Tailwind **4.3.5**, Geist **1.9.2**, Lucide **1.82.0**, Playwright **1.65.1**, ESLint **9.39.1** and Prettier **3.7.4**. `components.json` supports reviewed future shadcn additions; coordinate dependency changes with the lead.

Generated `next-env.d.ts` stays ignored and Next-owned. App `tsconfig.json` serves editors/dev; `tsconfig.check.json` checks active production route validators and excludes stale dev copies. `skipLibCheck` and build-error bypasses remain disabled. `agentRules: false` prevents generated app-level rules from competing with reviewed root `AGENTS.md`. Scripts never install implicitly.

F3 authorizes implementation, verified feature commits and pushes only. Main merges, deployments and chain broadcasts require separate human approval.
