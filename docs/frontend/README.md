# Member 1 — Frontend development

Member 1 owns `apps/web`, `apps/demo`, `tests/browser` and `docs/frontend`. Work is on `feat/frontend`. Member 2 owns contracts and Stellar helpers; Member 3 owns the engine, API, CLI, infrastructure and integration tests. The team lead owns root configuration, CI and shared interfaces. F2 authorizes the root workspace integration; it does not authorize another member's feature implementation or a merge into main.

## Current boundaries

F2 merges shared main `8b17d01fca606a73660ab353ec224507f808886d` into the existing frontend history without rewriting it. Read root `AGENTS.md`, ownership, architecture, API, evidence, security and integration documentation before implementation. Proposed interfaces remain `1.0.0-proposed.1`, pending Members 2/3 review. Shared schemas are consumed, not independently amended.

Neither app implements scanning, patching, proof registration or blockchain verification. The web app is a usable product foundation with responsive navigation, a local authorization draft and a design-system reference. Drafts cause no outbound request and are not saved. The demo is an independent, visibly labelled, local payment simulation. Live payment work is blocked pending Member 2 helpers and verified disposable testnet accounts.

## Exact dependencies

Use root-pinned Node **24.15.0** and pnpm **12.16.1**. Frontend manifests now use the existing exact root catalog: Next **16.4.6**, React/React DOM **19.3.1**, TypeScript **6.0.3**, Tailwind/PostCSS integration **4.3.5**, PostCSS **8.5.34**, Geist **1.9.2**, Lucide **1.82.0**, ESLint **9.39.1**, eslint-config-next **16.4.6**, Prettier **3.7.4** and Playwright **1.65.1**. F2 adds only `workspace:*` links to `@labug/shared`; it introduces no third-party dependency or version upgrade. Further changes require lead coordination.

The shadcn/ui Button is source-owned and adapted from the official new-york registry. `components.json` enables future shadcn/ui additions. Radix Slot, class-variance-authority, clsx and tailwind-merge are pinned in the web manifest. Geist Sans and Geist Mono are self-hosted through the Geist package; builds do not fetch Google Fonts.

## Root workspace setup

Run from the checkout root. On Windows with a blocked PowerShell shim, use `pnpm.cmd` in place of `pnpm`.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm --dir tests/browser exec playwright install chromium
pnpm dev
```

`pnpm dev` builds shared exports and starts both applications. Web: `http://127.0.0.1:3000`. Demo: `http://127.0.0.1:3001`. Both bind only to `127.0.0.1`; do not expose the demo through a public tunnel. Root `pnpm-workspace.yaml` and `pnpm-lock.yaml` are authoritative. The six redundant app/browser workspace and lockfiles have been removed.

To start one application after setup:

```sh
pnpm --filter @labug/shared build
pnpm --filter @labug/web dev
# Or, in another terminal:
pnpm --filter @labug/demo dev
```

## Verification

```sh
pnpm check
# Focused commands after the shared build:
pnpm --filter @labug/web test
pnpm --filter @labug/demo test
# Production servers, no existing listeners on 3000/3001:
pnpm build
pnpm test:browser
# Separate fixture evidence run: deliberately exits 1 on the planted target.
pnpm --dir tests/browser test:repro
```

Root `pnpm check` runs formatting, lint, strict types, production builds, all registered unit tests and normal browser/safety tests. Browser tests start production servers and refuse existing listeners. Generated `next-env.d.ts` declarations are owned by Next.js, untracked and excluded from formatting/lint; typegen recreates them before checking consumers. Authored TypeScript and dependency declarations remain checked. Both Next configs disable generated app-level agent rules so the reviewed root `AGENTS.md` stays authoritative. Integration and Rust checks remain explicitly unavailable until their owners implement them.

Immutable reproduction tests assert correct payment behavior. They pass at the known-good baseline and intentionally fail after the corresponding defects. They remain a separate fixture-evidence command, without skips or expected-failure annotations. Their unchanged source digest and historical results belong in the private frontend handoffs, outside planner access.

## Design decisions

White primary background, neutral borders, Geist Sans for interface text and Geist Mono for identifiers; one blue action accent. Emerald, amber and red statuses always include a written label. Keyboard focus, skip links, semantic landmarks, responsive navigation and reduced-motion support are built in. No fixture defect is present in Labug's web app.

## Integration handoff

See [the private fixture inventory](fixture-inventory.md) for the known-good baseline and introducing commits. **Do not mount or supply that inventory or browser reproduction tests to the runtime AI planner.** Member 3's planner receives only the authorized running target and neutral user-facing instructions, never the planted bug list. Source access, when needed for fixing, should be limited to `apps/demo` and its own engine-generated immutable reproduction artifact; the prewritten regression oracle stays outside all planner inputs. The engine must enforce this boundary; this frontend phase does not claim to implement it.

The web's `src/lib/integration.ts` wraps an injected shared `LabugApiClient` with request/response validation. It implements no HTTP transport or backend. The draft is incomplete and never presented as a `ScanRequest`; no actor identity, repository commit, permission grant or limits are fabricated. The demo's `src/lib/evidence.ts` maps fixture results to shared `StellarTransactionEvidence` with `kind: simulated`. It rejects testnet-shaped results rather than guessing chain provenance.

Member 2 should implement or coordinate the local `PaymentAdapter` using verified testnet helpers. Its UI request/result/account shapes are deliberately local view models, not a second shared wire contract. A UI payment result lacks ledger, balances and captured Horizon artifacts, so it cannot manufacture a genuine shared testnet observation. Return public account data only; keep keys outside the browser/model. Live use requires verified network/accounts, bounded amount/recipient authorization and a reviewed gated backend. Current fixture outcomes have no transaction hash.

## Official references

- [Next.js App Router](https://nextjs.org/docs/app/getting-started)
- [shadcn/ui Radix Button](https://ui.shadcn.com/docs/components/radix/button)
- [shadcn/ui source registry](https://ui.shadcn.com/r/styles/new-york/button.json)
- [Playwright managed web servers](https://playwright.dev/docs/test-webserver)
- [pnpm workspace settings](https://pnpm.io/settings)
- [Next.js TypeScript configuration](https://nextjs.org/docs/app/api-reference/config/typescript)

F2 is workspace reconciliation only. No redesign, frontend merge into main, deployment or live chain operation is authorized.

See [the verified F1 handoff](HANDOFF.md) for exact baseline and introducing commits, observed test outcomes and integration blockers. This handoff and the fixture inventory must stay outside the runtime AI planner's accessible files.

Scripts never install implicitly (`verifyDepsBeforeRun: false`). Install explicitly with the single frozen root lockfile. TypeScript extends the strict shared base while preserving Next's bundler/JSX/DOM settings. Root typecheck prepares shared build exports before checking consumers. Full dependency declaration checks remain enabled; Node types stay pinned to 24.19.4.

Both apps use `tsconfig.json` for editor/development typing and `tsconfig.check.json` for production typegen/build checks. The editor follows the active declarations imported by generated `next-env.d.ts`; the production config includes active generated route validators and excludes the stale development copy. This avoids duplicate `LayoutProps` declarations when both caches exist, without enabling `skipLibCheck` or `ignoreBuildErrors`. Stop development servers before running the production browser gate.
