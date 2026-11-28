# Member 2 — Stellar and Soroban handoff

Status: proposed shared interface review required. No Member 2 implementation has been started by B0.

## Starting point

Starting branch: **`chore/bootstrap`**. Verified implementation anchor: **`40114750c7759c52e45145374e355dc56bef66d4`**. This snapshot contains the complete shared implementation, quality gates and foundational documentation. A later documentation-only commit pins these handoffs to that immutable snapshot. Use this latest handoff from `origin/chore/bootstrap` before creating your working branch. Proposed assigned feature branch: `feat/stellar`; inspect an existing branch rather than replacing it.

```sh
git clone --branch chore/bootstrap https://github.com/jotel-dev/labug.git
cd labug
git fetch origin
git switch -c feat/stellar 40114750c7759c52e45145374e355dc56bef66d4
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
```

## Ownership and tools

Own `contracts/`, `packages/stellar/`, `docs/stellar/`. Suggested crate path: `contracts/labug_registry/` under a required `contracts/Cargo.toml` workspace and tracked `contracts/Cargo.lock`. Deployment records belong in `docs/stellar/` only after approved, verified operations. Do not modify Member 1 adapters/UI, Member 3 engine/API/CLI or shared/root configuration without coordination.

Node 24.15.0, pnpm 12.16.1, TypeScript 6.0.3, root-pinned Rust 1.96.1, rustfmt/clippy and wasm32v1-none. Proposed TypeScript SDK catalog pin: `@stellar/stellar-sdk` 17.4.0. Select and verify an exact compatible Rust `soroban-sdk` and Stellar CLI version, coordinate pins with the lead and commit Cargo.lock. Rust toolchain installation may require network access; report installation failures rather than substituting an unverified toolchain.

Read `AGENTS.md`, `docs/OWNERSHIP.md`, `docs/ARCHITECTURE.md`, `docs/EVIDENCE-SPEC.md`, `docs/SECURITY.md`, `docs/API.md` and `docs/INTEGRATION.md` before implementation.

## Shared imports and boundaries

```ts
import {
  AttestableManifestSchema,
  ProofReceiptSchema,
  StellarTransactionEvidenceSchema,
  evidenceSigningMessage,
} from '@labug/shared/v1';
import type {
  StellarRegistryReader,
  TrustedEvidenceSigner,
  StellarAttestor,
} from '@labug/shared/v1';
import { hashManifest, repositoryId } from '@labug/shared/node';
```

Use `packages/shared/fixtures/canonical-vectors.json` and the exact canonical manifest bytes/expected digest. Run Rust golden tests hashing those exact bytes; any Rust canonicalizer must match the restricted profile including UTF-16 ordering. Full JSON serialization need not run inside the compact on-chain registry.

## Responsibilities and acceptance criteria

1. Review/accept or amend the proposed five-operation registry ABI, constructor/admin authorization, compact records, proof-hash record IDs, duplicate policy, numeric errors and storage TTL/archival behavior. Coordinate/version changes before binding consumers.
2. Implement real Rust registry logic and tests for unauthorized registration/attestation, unregistered agents, correct lookup/verify, idempotent identical proofs, conflicting duplicates and unique stats increments. Do not write a decorative registry or fake deployment record.
3. Implement independently testable TypeScript readers/attestor using the official SDK, Horizon for payment/balance observations and Soroban RPC for contract operations. Parse SDK data safely; check StrKey checksums and account/public-key binding rather than relying on regex shape.
4. Keep the signer outside the model/browser/untrusted runner. Sign the exact 50-byte domain-separated message; validate artifact provenance, canonical hash and complete real evidence before signing/attesting. Never attest simulated fixtures.
5. Use testnet only. Verify network identity and actual disposable-account authorization/funding/balance before live operations. A pre-ledger failure is not a genuine ledger failure observation; do not invent a Horizon result or transaction hash. Poll confirmed outcomes with bounded retries.
6. Provide helpers for the frontend-owned payment adapter through coordination with Member 1. A gated trusted backend/signing flow is required; do not introduce browser keys or unrestricted public submission. Genuine failed-transaction UI mismatch evidence remains blocked until this works.
7. Deployment requires explicit human approval after reviewed tests. Only then record actual network, contract ID, deployment transaction hash, deployed source commit/toolchain and verification results.

## Checks

Bootstrap checks already work without your implementation. After adding source and real tests:

```sh
pnpm --filter @labug/stellar lint
pnpm --filter @labug/stellar typecheck
pnpm --filter @labug/stellar build
pnpm --filter @labug/stellar test
pnpm test:contracts
pnpm check
```

`pnpm test:contracts` currently exits 2 as unavailable. Once a contract exists, it requires lockfile/toolchain, formatting, cargo check, clippy with warnings denied, real tests and release Wasm compilation. No contract test is claimed to have passed by B0. Add meaningful package scripts/tests; empty/pretend passing scripts are unacceptable.

## Dependencies and blockers

The shared wire/profile/ABI is proposed, not accepted. No deployed registry, registered agent, signer, wallet, testnet payment result or Member 3 engine exists. These do not block unit/contract implementation against reviewed interfaces and golden vectors. They do block claims of live end-to-end registration/verification. Return explicit unavailable/unregistered results until real components are ready. Coordinate any shared-schema changes through the lead.
