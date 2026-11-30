# Labug — Pay Per Verified Fix Architecture

**Find it. Fix it. Prove it. Pay for results.**

Labug evolves from an autonomous AI testing and cryptographic evidence toolkit into a non-custodial **Pay Per Verified Fix** developer platform on Stellar Testnet.

## 1. Payment Economics

- **Free CLI Installation:** `@labug/cli` (`npm install -D @labug/cli`, pending publication).
- **Free Authorized Scans & Bug Reports:** Developers pay `0` per AI request or scan.
- **Pay Per Verified Fix:** Developers fund an escrow-protected `RepairOrder` only when requesting a verified repair for a confirmed bug (default `5.00 XLM` = `50,000,000` stroops on Stellar Testnet Native XLM SAC).
- **Free Evidence Verification:** Anyone can verify canonical evidence hashes and Soroban records via `/verify` or `labug verify`.
- **Automatic Refunds:** Failed or deadline-expired repair orders refund `100%` of locked funds back to the developer.

## 2. Smart Contract State Machine (`LabugEscrow`)

`contracts/labug_escrow` is a separate Soroban contract that composes with `contracts/labug_registry` (`CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ`):

```
[awaiting-funding] ──create_and_fund(developer)──▶ [Funded]
                                                      │
         ┌────────────────────────────────────────────┼───────────────────────────────────┐
         ▼ (admin: failed)                            ▼ (developer: > deadline)            ▼ (provider: valid LabugRegistry proof)
     [Refunded]                                   [Refunded]                      [EvidenceSubmitted]
                                                                                          │
                                                 ┌────────────────────────────────────────┼────────────────────────────────────┐
                                                 ▼ (developer)                            ▼ (provider: > window)               ▼ (developer: <= window)
                                             [Settled]                                [Settled]                            [Disputed]
                                                                                                                               │
                                                                                                                   ┌───────────┴───────────┐
                                                                                                                   ▼ (admin: true)         ▼ (admin: false)
                                                                                                               [Settled]               [Refunded]
```

### Security Invariants Enforced On-Chain

- **No Unilateral Provider Release:** `submit_evidence` only records the proof and transitions to `EvidenceSubmitted`; the provider cannot release funds until either the developer calls `accept_and_settle` or the bounded `dispute_window_secs` expires without a dispute.
- **Cross-Contract Proof Binding:** `submit_evidence` verifies `repro_hash`, `repo_id`, and `base_commit` against the funded order AND calls `LabugRegistry.verify(proof_hash, repo_id, base_commit)` on-chain.
- **No Duplicate Settlement or Double Refunds:** Terminal states (`Settled`, `Refunded`) reject all subsequent settlement or refund calls with `EscrowError::InvalidState`.
- **Integer Token Amounts & Allowlisted Token:** `amount > 0` (`i128` stroops) and `token == config.allowed_token` are enforced before transfer.

## 3. Threat Model & Non-Custodial Boundaries

- **Wallet Keys:** Browser wallet integration (`apps/web/src/lib/stellar-wallet.ts`) uses Freighter (`window.freighterApi`). Secret keys are never requested, stored, or transmitted to Labug servers or CLI configs.
- **Evidence Integrity vs. Correctness:** A `LabugRegistry` proof hash proves evidence integrity, timestamping, and 4-stage sabotage execution (`FAIL -> PASS -> FAIL -> PASS`), not universal software correctness.
- **Execution Isolation:** Untrusted reproduction/patch/sabotage runs remain gated by `DockerExecutionSandbox` (`--network=none`, `--read-only`, `--cap-drop=ALL`, `uid=65532`, seccomp).

## 4. Current Remaining Limitations

- `LabugEscrow` (`contracts/labug_escrow`) is implemented and unit-tested in Rust, pending Ubuntu CI verification and human-approved Stellar Testnet deployment.
- `LabugRegistry` (`CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ`) requires admin/constructor resolution before live `attest` broadcasts.
- `@labug/cli` publication to npm is pending 2FA OTP completion.
- Production `apps/api` + `apps/web` bridge requires `LABUG_EXECUTION_VERIFIED=true` and `GROQ_API_KEY` in the Codespaces backend before enabling live mutations.
