# Member 1 — Phase F1

Member 1 owns `apps/web`, `apps/demo`, `tests/browser` and `docs/frontend`. Work is on `feat/frontend`. Member 2 owns contracts and Stellar helpers; Member 3 owns the engine, API, CLI, infrastructure and integration tests. The team lead owns root configuration, CI and shared interfaces. This phase does not modify those files.

## Current boundaries

The remote initially contained an empty-tree initialization commit, `2fdc3bd3c8e553a3256ddab7b3886d7da9dfa9c1`. No master AGENTS.md, architecture document or field-level shared interfaces were present. The nine-page product plan was supplied in the conversation and read. The master security and engineering instructions from the human apply. Shared API integration is deferred rather than guessed. The earlier bootstrap request was paused when the human assigned F1; its uncommitted files are preserved in a named stash on the separate bootstrap branch.

Neither app implements scanning, patching, proof registration or blockchain verification. The web app is a usable product foundation with responsive navigation, a local authorization draft and a design-system reference. Drafts cause no outbound request and are not saved. The demo is an independent, visibly labelled, local payment simulation. Live payment work is blocked pending Member 2 helpers and verified disposable testnet accounts.

## Exact dependencies

Use Node **24.15.0** and pnpm **12.16.1**. App manifests pin Next **16.4.6**, React/React DOM **19.3.1**, TypeScript **6.0.3**, Tailwind/PostCSS integration **4.3.5**, PostCSS **8.5.34**, Geist **1.9.2**, Lucide **1.82.0**, ESLint **9.39.1**, eslint-config-next **16.4.6** and Prettier **3.7.4**. Browser tests pin Playwright **1.65.1**. Versions and engine/peer requirements were read from the official npm registry on 2026-11-28. The lead must reconcile these exact pins into the shared catalog before parallel dependency changes. No teammate dependency agreement is implied.

The shadcn/ui Button is source-owned and adapted from the official new-york registry. `components.json` enables future shadcn/ui additions. Radix Slot, class-variance-authority, clsx and tailwind-merge are pinned in the web manifest. Geist Sans and Geist Mono are self-hosted through the Geist package; builds do not fetch Google Fonts.

## Local setup while root bootstrap is pending

From the repository root, install each standalone package. On Windows with a blocked PowerShell shim, use `pnpm.cmd` in place of `pnpm`.

```sh
pnpm --dir apps/web install --frozen-lockfile --ignore-workspace --ignore-scripts
pnpm --dir apps/demo install --frozen-lockfile --ignore-workspace --ignore-scripts
pnpm --dir tests/browser install --frozen-lockfile --ignore-workspace --ignore-scripts
pnpm --dir tests/browser exec playwright install chromium
pnpm --dir apps/web dev
# A second terminal:
pnpm --dir apps/demo dev
```

Web: `http://127.0.0.1:3000`. Demo: `http://127.0.0.1:3001`. Both development and production start commands bind only to `127.0.0.1`. Do not expose the demo through a public tunnel. App-local lockfiles are temporary until the lead establishes the workspace lockfile; do not rewrite the root independently.

## Verification

```sh
pnpm --dir apps/web check
pnpm --dir apps/demo check
pnpm --dir tests/browser check
pnpm --dir tests/browser test:repro
```

Build both apps before browser tests; Playwright starts production servers itself on ports 3000/3001 and refuses to reuse existing listeners. The normal browser suite checks product honesty, keyboard focus, mobile layouts, authorization, no outbound traffic, no fabricated hashes, and containment. Immutable reproduction tests assert correct payment behavior. They must pass at the known-good baseline and intentionally fail after the corresponding fixture defects are introduced. Never weaken them or use expected-failure annotations to hide a regression. The lead must run the normal suite in root checks and treat the reproduction suite as an explicit bug-evidence run.

## Design decisions

White primary background, neutral borders, Geist Sans for interface text and Geist Mono for identifiers; one blue action accent. Emerald, amber and red statuses always include a written label. Keyboard focus, skip links, semantic landmarks, responsive navigation and reduced-motion support are built in. No fixture defect is present in Labug's web app.

## Integration handoff

See [the private fixture inventory](fixture-inventory.md) for the known-good baseline and introducing commits. **Do not mount or supply that inventory or browser reproduction tests to the runtime AI planner.** Member 3's planner receives only the authorized running target and neutral user-facing instructions, never the planted bug list. Source access, when needed for fixing, should be limited to `apps/demo` and its own engine-generated immutable reproduction artifact; the prewritten regression oracle stays outside all planner inputs. The engine must enforce this boundary; this frontend phase does not claim to implement it.

Member 2 should implement `PaymentAdapter` from `apps/demo/src/lib/payment.ts` using verified testnet helpers or propose a shared replacement through the lead. Return public account data and normalized outcomes only. Verify the testnet passphrase, Horizon account/balance, disposable account authorization, bounded amount and recipient allowlist before enabling submission. Keep secret keys in a signer outside the model/browser; do not add signing code to this client adapter. Derive transaction hashes from real submission results and verify actual outcomes with Horizon; never manufacture receipts. Current fixture results have no transaction-hash field.

## Official references

- [Next.js App Router](https://nextjs.org/docs/app/getting-started)
- [shadcn/ui Radix Button](https://ui.shadcn.com/docs/components/radix/button)
- [shadcn/ui source registry](https://ui.shadcn.com/r/styles/new-york/button.json)
- [Playwright managed web servers](https://playwright.dev/docs/test-webserver)

Only the requested F1 phase is implemented. No merge or deployment is authorized.

See [the verified F1 handoff](HANDOFF.md) for exact baseline and introducing commits, observed test outcomes and integration blockers. This handoff and the fixture inventory must stay outside the runtime AI planner's accessible files.

The lead must consolidate app-local `pnpm-workspace.yaml` configuration and lockfiles into the agreed root workspace before parallel dependency changes. These local configurations allow F1 to run independently while the shared bootstrap is pending; they are not a replacement for the lead-owned workspace.

Scripts never install implicitly (verifyDepsBeforeRun: false). The explicit frozen installation verifies the lockfile before checks. Install explicitly with the frozen lockfiles. TypeScript 6.0.3 and ES2024 declarations satisfy Next.js 16.4.6. Full dependency declaration checking stays enabled. Node types are pinned to 24.19.4.
