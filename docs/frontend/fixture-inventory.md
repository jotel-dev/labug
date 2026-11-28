# Controlled fixture inventory — exclude from the runtime planner

This document is for human reviewers and Member 3's fixture maintainer. It must not appear in planner input, browser pages, served assets or the browser execution container. Mount only the running target; do not mount this directory or `tests/browser` into the exploratory planner. The demo's visible disclosure identifies it as a testing fixture without disclosing this inventory.

## Safety and limitations

The current adapter is an explicitly labelled local simulation, not Stellar testnet evidence. No real account, signed envelope, Horizon result or transaction hash exists. It has no network or signing capability. Live payment operations remain disabled. A genuine failed-testnet payment mismatch cannot be claimed until Member 2 supplies verified testnet helpers and accounts. Both apps bind to 127.0.0.1; authorization for Member 3 is an exact origin exception for `http://127.0.0.1:3001`, never a blanket internal-network exception. Each session allows at most 10 locally simulated submissions, and reload resets the session. No real funds are involved.

## Baseline and introducing commits

The baseline will be recorded after all available F1 checks pass. Subsequent fixture-only commits introduce each defect independently. The immutable reproduction suite is `tests/browser/reproductions/payment.spec.ts`. Preserve its byte content across all introducing commits. A final handoff records exact commit IDs and observed test results.

1. Payment outcome presentation: submit more than the displayed fixture balance; an authoritative adapter rejection must be displayed as failed. The planted variant will incorrectly display success while preserving the rejection message. Current reproduction is simulated; genuine failed-testnet evidence is blocked.
2. Form validation: zero/negative/non-decimal inputs must be rejected before adapter submission. The planted UI variant will allow invalid numeric values while the authoritative fixture adapter continues to reject them.
3. Duplicate submission: a rapid double click must cause one adapter submission. The planted variant will remove the in-flight guard and pending button lock; bounded, local duplicate requests become observable in the submission counter.

Run `pnpm --dir tests/browser test:repro` against each commit's built app. The suite passes on the known-good baseline, then exposes the increasing set of intentional regressions. Do not interpret an intentional reproduction failure as a successful payment or a completed engine validation. The normal frontend/safety suite must continue passing.
