# Verified F1 handoff

Historical F1 record. For current workspace startup and integration boundaries, read [frontend development](README.md). F2 preserves every commit and the immutable reproduction source documented below; standalone installation commands describe the original historical checkouts.

Date: 2026-11-28, Africa/Lagos. Owner: Member 1, frontend and product lead. Branch: `feat/frontend`.

## Delivered

- `apps/web`: Next.js App Router, strict TypeScript, Tailwind, source-owned shadcn/ui Button, Lucide, self-hosted Geist Sans and Mono. White/neutral surfaces, blue actions, labelled severity/status tokens, responsive navigation, keyboard focus and a skip link. The workspace truthfully shows that no scans have run. The authorization draft stays in memory and never contacts its target.
- `apps/demo`: independent payment interface with sender/balance, recipient, amount, authorization, pending/result states and local request identifiers. It uses an explicitly labelled typed fixture adapter with no network, funding, signing or broadcast capability. Fixture outcomes never contain transaction hashes.
- `tests/browser`: production Chromium checks, screenshots/traces and an immutable three-test reproduction artifact. The baseline is correct; three distinct commits introduce the demonstration defects.
- `docs/frontend`: startup, ownership, dependency pins, fixture history and integration boundaries. No teammate feature or root configuration was changed in F1.

## Fixture history

| Purpose                               | Exact commit                               |
| ------------------------------------- | ------------------------------------------ |
| Known-good baseline                   | `7919529f2a9205585e5d51e4f732c6d0acc2ed86` |
| Introduce simulated outcome mismatch  | `e15a5d787800a32a9d9f9d7938bb93e6494c983d` |
| Introduce client validation defect    | `459f889389332f8a03b97fa64cb90c2e7ef8928c` |
| Introduce duplicate submission defect | `67636538e38fdcef425237f74e8423174bb10499` |

The source fixture head is the last commit above. A documentation-only handoff commit follows it. Each introducing commit changes only its relevant demo source file. These history points support Member 3's future isolated Git bisect work; no engine bisect implementation is claimed here.

The reproduction source is `tests/browser/reproductions/payment.spec.ts`, SHA-256 `2743dc0e90a5e3178a2d65aec43ffe9a5f5543f6035e9b403affe8bb3bdec6f0`. It is byte-identical at every history point above. LF line endings are pinned in the owned directories. This digest identifies test source; it is not an on-chain proof.

## Observed verification

| Check                                                                          | Result                                                                                |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Web formatting, lint, full TypeScript declaration checks and production build  | Passed                                                                                |
| Demo formatting, lint, full TypeScript declaration checks and production build | Passed at baseline and each introducing change                                        |
| Adapter unit tests                                                             | 4 passed at baseline and each introducing change                                      |
| Browser formatting, lint and typecheck                                         | Passed                                                                                |
| Product/safety Chromium tests                                                  | 5 passed at baseline and final fixture head                                           |
| Baseline reproduction tests                                                    | 3 passed                                                                              |
| Outcome mismatch focused reproduction after its introducing change             | Failed as intended: expected failed, received successful                              |
| Validation focused reproduction after its introducing change                   | Failed as intended: missing form error; invalid request reached the rejecting adapter |
| Final fixture reproduction suite                                               | 3 failed as intended, including 2 submissions where 1 was required                    |

No reproduction assertion was weakened after the verified baseline, skipped or marked as an expected failure. The reproduction command deliberately exits 1 on the planted fixture head. Its failures are evidence of the target defects, not a passing test suite. The normal suite verifies product behavior and containment separately. Screenshots, traces and test output stay under ignored `tests/browser/test-results/`; they are not committed as private evidence.

## Startup and safe target

Use Node `24.15.0` and pnpm `12.16.1`. Historical F1 checkouts use their committed app/test lockfiles. The reconciled checkout uses the single root lockfile and [current setup commands](README.md#root-workspace-setup).

Web: `http://127.0.0.1:3000`. Authorized demo origin for Member 3: exactly `http://127.0.0.1:3001`. Development and production commands bind to 127.0.0.1. Do not publish the target or expose a tunnel. Approve this precise local exception in the engine; it must not authorize other internal addresses, origins or redirected destinations.

The demo requires its authorization checkbox. Values are disposable local fixtures, not funded accounts. The adapter rejects simulated requests beyond its session cap of 10; reloading resets local state. There is no public transaction-submission API. No real funds, secret keys or on-chain receipts are present.

Build both apps before starting browser tests. Let builds finish before Playwright starts production servers. Playwright refuses to reuse existing listeners on 3000/3001, runs one worker with bounded timeouts and shuts its servers down after the run.

```sh
pnpm --dir apps/web check
pnpm --dir apps/demo check
pnpm --dir tests/browser check
# Deliberately returns 1 at the planted fixture head:
pnpm --dir tests/browser test:repro
```

When evaluating a pinned history point, use an isolated checkout, its frozen dependencies and a fresh build. Keep the reproduction artifact immutable throughout fix/remove/restore validation. The engine's container, command and patch restrictions remain Member 3's responsibility.

## Planner isolation

Do not mount `docs/frontend`, `tests/browser` or this handoff into the runtime planner. Supply only the explicitly authorized running target and neutral instructions to explore behavior. The UI discloses that it is a demonstration fixture without listing the planted defects. The prewritten three-test regression oracle must remain outside all planner inputs because its names reveal the inventory. If source is later needed for fixing, constrain access to `apps/demo` and that session's own engine-generated immutable reproduction artifact. These documents specify the boundary; the frontend does not claim to enforce the engine's filesystem policy.

## Blockers and handoffs

**Member 2:** Verified Stellar wallet helpers and disposable testnet accounts were unavailable. The genuine failed-testnet transaction mismatch is therefore blocked. The current mismatch is explicitly simulated and must not be presented as Horizon evidence. Implement or reconcile the typed `PaymentAdapter` boundary in `apps/demo/src/lib/payment.ts` through the lead's shared interfaces. Verify the network passphrase, account/balance through Horizon, disposable-account authorization and recipient/amount limits before enabling live payments. Sign outside the browser and general model context. Return only real transaction hashes and normalized, independently checked outcomes.

**Member 3:** Use the exact origin and pinned history above, keep the inventory inaccessible to discovery, and enforce restricted containers, time/CPU/memory limits, outbound scope, patch paths and immutable reproduction tests. The seed defects support the later engine phase; F1 does not implement discovery, fixing, bisect, fuzzing, signing or Soroban registration.

**Team lead:** The remote contained an empty-tree initialization commit, with no master AGENTS.md, architecture document or field-level shared schema. F1 followed the human's engineering rules and supplied nine-page plan. Agree shared interfaces and reconcile the exact frontend dependency pins, local workspace configurations and lockfiles into the lead-owned monorepo before parallel integration. The earlier unfinished bootstrap is preserved in the named local stash on `chore/bootstrap`; it was not included in this feature branch.

All merges and deployments remain subject to human approval. Blockchain registration, once integrated, records evidence integrity and does not establish software correctness.
