# Controlled fixture inventory — exclude from the runtime planner

This document is for human reviewers and Member 3's fixture maintainer. It must not appear in planner input, browser pages, served assets or the browser execution container. Mount only the running target; do not mount this directory or `tests/browser` into the exploratory planner. The demo's visible disclosure identifies it as a testing fixture without disclosing this inventory.

## Safety and limitations

The current adapter is an explicitly labelled local simulation, not Stellar testnet evidence. No real account, signed envelope, Horizon result or transaction hash exists. It has no network or signing capability. Live payment operations remain disabled. A genuine failed-testnet payment mismatch cannot be claimed until Member 2 supplies verified testnet helpers and accounts. Both apps bind to 127.0.0.1; authorization for Member 3 is an exact origin exception for `http://127.0.0.1:3001`, never a blanket internal-network exception. Each session allows at most 10 locally simulated submissions, and reload resets the session. No real funds are involved.

## Baseline and introducing commits

The verified baseline is `7919529f2a9205585e5d51e4f732c6d0acc2ed86`. Subsequent fixture-only commits introduce each defect independently. The immutable reproduction suite is `tests/browser/reproductions/payment.spec.ts`. Its SHA-256 is `2743dc0e90a5e3178a2d65aec43ffe9a5f5543f6035e9b403affe8bb3bdec6f0`; its bytes are unchanged in every introducing commit. This is the test source digest, not an evidence manifest hash or blockchain receipt.

| History point               | Exact commit                               | Observed verification                                                                                        |
| --------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Known-good baseline         | `7919529f2a9205585e5d51e4f732c6d0acc2ed86` | All 3 reproduction tests passed.                                                                             |
| Outcome presentation defect | `e15a5d787800a32a9d9f9d7938bb93e6494c983d` | Focused reproduction failed: expected failed, received successful.                                           |
| Form validation defect      | `459f889389332f8a03b97fa64cb90c2e7ef8928c` | Focused reproduction failed: no validation error; one invalid request submitted and rejected by the adapter. |
| Duplicate submission defect | `67636538e38fdcef425237f74e8423174bb10499` | Full reproduction suite failed all 3 assertions; duplicate test observed 2 submissions instead of 1.         |

Each introducing commit passed the demo's formatting, lint, full typecheck, production build and 4 adapter tests. At the final fixture commit, all 5 product/safety browser tests also passed. The deliberate reproduction failures are retained and are not marked skipped or expected-failure in the test source. See [the verified handoff](HANDOFF.md).

1. Payment outcome presentation: submit more than the displayed fixture balance; an authoritative adapter rejection must be displayed as failed. The planted variant will incorrectly display success while preserving the rejection message. Current reproduction is simulated; genuine failed-testnet evidence is blocked.
2. Form validation: zero/negative/non-decimal inputs must be rejected before adapter submission. The planted UI variant will allow invalid numeric values while the authoritative fixture adapter continues to reject them.
3. Duplicate submission: a rapid double click must cause one adapter submission. The planted variant will remove the in-flight guard and pending button lock; bounded, local duplicate requests become observable in the submission counter.

Run `pnpm --dir tests/browser test:repro` against each commit's built app. The suite passes on the known-good baseline, then exposes the increasing set of intentional regressions. Do not interpret an intentional reproduction failure as a successful payment or a completed engine validation. The normal frontend/safety suite must continue passing.
