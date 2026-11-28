# Verified F2 frontend reconciliation

Owner: Member 1 / human team lead. Date: 2026-11-28, Africa/Lagos. Branch: `feat/frontend`. This phase integrates main into frontend; it does not merge frontend into main or deploy anything.

## History and workspace

Verified input main: `8b17d01fca606a73660ab353ec224507f808886d`. Original frontend: `4a79f6e73b3ad3e640a473f3223c2fac4442410d`.

The non-destructive merge commit is `a5c18ccc89584a5140bf670fde8fa9e158488d22`, with those original frontend and main commits as its parents. It preserves all six bootstrap commits and all five original frontend commits. No history is squashed or rewritten. The original bootstrap stash remains `16049167fb972920762d552de4fd09d5775527d3`.

The quality-gate registration commit is `ffea644da79dc0e14f6dec323d23d084d4b0e9fa`. The verified development/build transition fix is `d83061ed0bf120653212654577afc2a850d69801`. This handoff follows them in a documentation-only commit; resolve the final branch head with `git rev-parse HEAD` or the phase completion report.

The root workspace registers all three frontend packages. Their manifests use existing exact catalog versions and `workspace:*` shared links. Six redundant local workspace/lockfiles are removed; root Node/pnpm pins and frozen lockfile are authoritative. Next/browser TypeScript extends the strict shared base; Next retains bundler/JSX/DOM settings. Local lint configs reuse the root rules with the existing Next presets. Root dev/typecheck prepares shared exports before consumer commands. There are no third-party additions or dependency upgrades.

Read [interface compatibility](INTERFACE-REVIEW.md) for every required model and remaining review items. The proposed shared version is unchanged. The web wraps an injected `LabugApiClient`; no backend, wallet, signer or transport implementation is introduced. The demo maps only fixture outcomes to shared simulated evidence. Its three deliberate defects remain confined to the demonstration app.

## Actual verification

| Command or check                                          | Observed outcome                                                                                                      |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Root `pnpm install --no-frozen-lockfile --ignore-scripts` | Passed while consolidating the three existing dependency graphs into the root lockfile.                               |
| Root `pnpm install --frozen-lockfile --ignore-scripts`    | Passed after consolidation.                                                                                           |
| Root `pnpm test`                                          | 49 passed: 9 quality-gate, 27 shared, 7 web-boundary and 6 demo-adapter tests.                                        |
| Root `pnpm test:browser`                                  | 6 passed: existing product/safety coverage plus credential-bearing URL rejection with zero outbound traffic.          |
| Direct new boundary tests                                 | 9 passed before registration: 7 web and 2 demo-evidence tests.                                                        |
| Formatting, lint and strict typechecking                  | Passed with authored source and full dependency declarations checked.                                                 |
| Production builds and routes                              | Web `/`, `/foundation`, `/scans/new`, demo `/`, and expected 404/security-header behavior exercised by real Chromium. |
| Desktop screenshots                                       | Actual web/demo captures inspected; the existing design and fixture disclosures remain intact.                        |
| Shared golden evidence                                    | Existing canonical/hash/schema tests remain passing; the byte-level fixture is unchanged.                             |
| Teammate/shared ownership comparison                      | Member 2/3 paths, shared schemas and CI workflow match verified main.                                                 |
| Sensitive paths and secret patterns                       | No indicators found in the reviewed frontend scope; this is not a guarantee against every possible secret.            |

The combined root gate passed with all 49 unit and 6 normal browser tests, including a final run after actual development startup with both generated caches retained. Direct strict editor checks passed for both apps during development. Configuration inspection confirmed that production validators and authored tests remain included, with `strict: true` and `skipLibCheck: false`. [CI for the registered quality gates](https://github.com/jotel-dev/labug/actions/runs/46125694883) also passed at `ffea644da79dc0e14f6dec323d23d084d4b0e9fa`. Final remote status is recorded in the phase completion report. Integration/engine and Rust contract execution remain explicitly unavailable; neither is counted as a passing test.

## Historical fixture checks — separate evidence runs

Historical checkouts were built using their original frozen application/browser lockfiles. Each build finished before its browser run; servers were not reused. The oracle remained byte-identical throughout:

`tests/browser/reproductions/payment.spec.ts`, SHA-256 `2743dc0e90a5e3178a2d65aec43ffe9a5f5543f6035e9b403affe8bb3bdec6f0`.

| Checkout                                                                    | Reproduction selection          | Actual outcome                                                        |
| --------------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------- |
| `7919529f2a9205585e5d51e4f732c6d0acc2ed86`                                  | Entire immutable suite          | 3 passed, exit 0.                                                     |
| `e15a5d787800a32a9d9f9d7938bb93e6494c983d`                                  | `--grep 'rejected payments'`    | 1 assertion failure, exit 1: rejected payment shown as successful.    |
| `459f889389332f8a03b97fa64cb90c2e7ef8928c`                                  | `--grep 'non-positive amounts'` | 1 assertion failure, exit 1: missing client validation error.         |
| `67636538e38fdcef425237f74e8423174bb10499`                                  | `--grep 'rapid double click'`   | 1 assertion failure, exit 1: two submissions instead of one.          |
| Reconciled application source at `a5c18ccc89584a5140bf670fde8fa9e158488d22` | Entire immutable suite          | 3 assertion failures, exit 1, matching the preserved planted defects. |

These are actual assertion failures, not passing regressions or simulated test outputs. No oracle assertion is changed, skipped or marked expected-failure. The normal suite and root CI do not claim to fix intentional defects in the authorized target.

For a historical checkout, install each of its three local packages with `--frozen-lockfile --ignore-scripts`, build web/demo, then run:

```sh
pnpm --dir tests/browser exec playwright test --config playwright.repro.config.ts
# Focus an introducing commit without editing the oracle:
pnpm --dir tests/browser exec playwright test --config playwright.repro.config.ts --grep 'rejected payments'
```

Use detached isolated source checkouts and free ports 3000/3001. A Git worktree is not an execution sandbox; these checks exercise the reviewed team-authored fixture, not untrusted agent-generated code. The engine must provide restricted containers before untrusted execution. Captures, logs, JSON outcomes and caches remain ignored local artifacts, never private evidence committed to Git.

## Failures diagnosed during reconciliation

The first pushed commit's [CI run](https://github.com/jotel-dev/labug/actions/runs/46124703045) failed formatting on generated `next-env.d.ts` files. Next regenerates those declarations, so the formatter now excludes exactly that generated filename, matching existing lint policy. Authored source and declarations remain fully checked.

The development smoke test returned HTTP 200 with expected content for all existing web routes and the demo. It exposed development/production-specific rewrites of tracked `next-env.d.ts` and automatic app-level agent rule generation. Generated declarations are now untracked/ignored and recreated by typegen; `agentRules: false`, supported by the pinned Next version, prevents new managed instructions. Next removed only its generated managed app files; the reviewed root `AGENTS.md` is unchanged. All four development route checks passed again after the changes, and both servers were stopped. See the [official Next.js agent guide](https://github.com/vercel/next.js/blob/canary/docs/01-app/02-guides/ai-agents.mdx); exact option behavior was also read from the installed 16.4.6 documentation.

The first development-to-production check exposed duplicate `LayoutProps` from scanning both generated type trees. This matches the [Next.js maintainer issue](https://github.com/vercel/next.js/issues/91895). Each app now keeps editor/development config separate from its strict production `tsconfig.check.json`, selected through Next's supported `typescript.tsconfigPath`. The editor imports the active generated helper declarations through `next-env.d.ts`; production checks also include all production route validators and exclude the stale dev copy. All authored source/tests and full dependency declarations remain checked. No compiler errors are suppressed, and no generated source is edited to hide an error. Both configs inherit the shared strict settings.

The new safety test initially selected both the form alert and Next's route announcer. Its locator now targets `#target-error`, preserving the same expected message and no-request assertion. A formatter-required line wrap was then applied. A historical attempt stopped with an occupied-port runner error before executing baseline assertions; that attempt is not counted as evidence. Serial reruns produced the results above. No test or server-refusal guard was weakened.

## Frontend structure and changed files

```text
apps/web/
  src/app/{page,layout,globals,foundation/page,scans/new/page}
  src/components/{navigation,scan-draft,status,ui/button}
  src/lib/{utils,integration,integration.test}
  components.json; package.json; tsconfig{,.check}.json; eslint/next/postcss config
apps/demo/
  src/app/{page,layout,globals}
  src/components/payment-form.tsx
  src/lib/{payment,payment.test,evidence,evidence.test}.ts
  package.json; tsconfig{,.check}.json; eslint/next/postcss config
tests/browser/
  foundation.spec.ts; safety.spec.ts
  playwright.config.ts; playwright.repro.config.ts
  reproductions/payment.spec.ts (unchanged)
  package.json; tsconfig.json; eslint.config.mjs
docs/frontend/
  README.md; HANDOFF.md (historical F1); fixture-inventory.md
  INTERFACE-REVIEW.md; F2-HANDOFF.md
```

Reconciliation adds four source/test files (`web/src/lib/integration{,.test}.ts`, `demo/src/lib/evidence{,.test}.ts`), two production TypeScript config files and two frontend documents. It modifies root package/lock/format/Git exclusions; frontend manifests, TypeScript, lint and Next configs; the scan draft, payment-form boundary and foundation browser test; and frontend README/historical handoff pointers. It removes the three owned nested workspace YAML files, three owned lockfiles and two generated `next-env.d.ts` files from version control. Bootstrap files are inherited from main rather than reimplemented. Existing routes, UI components, assets, fixture inventory, payment implementation, immutable oracle and introducing commits are preserved.

## Startup and remaining prerequisites

From the frontend checkout root, with Node 24.15.0 and pnpm 12.16.1:

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm --dir tests/browser exec playwright install chromium
pnpm dev
# Or start independently after building shared:
pnpm --filter @labug/shared build
pnpm --filter @labug/web dev
pnpm --filter @labug/demo dev
```

Web: `http://127.0.0.1:3000`. Demo: exactly `http://127.0.0.1:3001`. The demo requires local authorization, uses disposable simulated values and has no public submission API or chain capability. Do not expose it publicly. Browser tests require free ports and completed production builds.

Remaining prerequisites are acceptance of proposed interfaces; Member 3's authenticated API/transport, bounded authorized runner and job persistence; and Member 2's verified testnet helpers plus gated trusted signing/payment flow. Actual accounts/network must be verified before live payments. Deployment and merging into main require separate human approval. Nothing here proves software correctness or emits a genuine receipt.

## Recommended F3 — plan only

1. Define the frontend product-state matrix against accepted API contracts: unavailable, loading, empty, running, suspected/confirmed, failed, complete and unverified. Reuse the existing typography, layout and accessible tokens.
2. Build scan authorization/review and resumable timeline views, with explicit repository/commit, scope, budgets and seed supplied through agreed session/API boundaries. Keep actual execution gated on the real backend.
3. Build bug and fix review screens showing immutable reproduction, patch, regression, remove/restore, bisect and fuzz results with honest not-run/error states and human decisions.
4. Build `/verify/<tx-hash>` presentation from the real verification boundary, keeping fixture, local execution, testnet observations, registered integrity and correctness claims separate. Show hashes/copy controls and evidence provenance without inventing chain results.
5. Add responsive, keyboard, focus, empty/error and protocol-boundary coverage as these views appear. Use visibly labelled generic fixtures until actual integration exists. Never expose the planted inventory or oracle to the planner.

F3 is not implemented by this phase. No main merge, application/contract deployment, wallet funding, signing or broadcast occurs in F2.

## Exact reconciliation inventory

Against the automatic merge tree of the two verified starting heads, F2 adds 8, modifies 20 and removes 8 files (36 total). Bootstrap files inherited from main are preserved and excluded from this reconciliation-only inventory. `A` means added, `M` modified and `D` removed from version control. The two generated declarations are recreated locally by Next.

```text
M .gitignore
M .prettierignore
M apps/demo/eslint.config.mjs
D apps/demo/next-env.d.ts
M apps/demo/next.config.mjs
M apps/demo/package.json
D apps/demo/pnpm-lock.yaml
D apps/demo/pnpm-workspace.yaml
M apps/demo/src/components/payment-form.tsx
A apps/demo/src/lib/evidence.test.ts
A apps/demo/src/lib/evidence.ts
A apps/demo/tsconfig.check.json
M apps/demo/tsconfig.json
M apps/web/eslint.config.mjs
D apps/web/next-env.d.ts
M apps/web/next.config.mjs
M apps/web/package.json
D apps/web/pnpm-lock.yaml
D apps/web/pnpm-workspace.yaml
M apps/web/src/components/scan-draft.tsx
A apps/web/src/lib/integration.test.ts
A apps/web/src/lib/integration.ts
A apps/web/tsconfig.check.json
M apps/web/tsconfig.json
A docs/frontend/F2-HANDOFF.md
M docs/frontend/HANDOFF.md
A docs/frontend/INTERFACE-REVIEW.md
M docs/frontend/README.md
M package.json
M pnpm-lock.yaml
M tests/browser/eslint.config.mjs
M tests/browser/foundation.spec.ts
M tests/browser/package.json
D tests/browser/pnpm-lock.yaml
D tests/browser/pnpm-workspace.yaml
M tests/browser/tsconfig.json
```
