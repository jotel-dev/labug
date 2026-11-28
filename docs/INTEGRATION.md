# Integration and proposed Stellar boundary

Status: proposed, pending review by Members 2 and 3. B0 supplies contracts/interfaces and fixtures only. No branch merge, signing, funding, financial transaction, deployment or on-chain verification is performed in this phase.

## Branch and dependency sequence

1. Review `chore/bootstrap` and the shared wire/profile/ABI decisions. The human approves any merge into `main`; no agent merges it automatically.
2. Members 2 and 3 may start from the exact verified implementation anchor recorded in their handoffs. They do not need the frontend branch to implement/test the shared contracts.
3. Review an explicit F1 integration PR. Preserve all five F1 commits and the separate good/defect history. The lead must reconcile F1's app-local workspace YAML/lockfiles into the root workspace and review those ownership-boundary configuration changes. Do not merge/copy F1 during B0.
4. Add Member 2 SDK/contract tests and Member 3 engine/API/CLI/integration tests in independent PRs. New source must provide real gates; a declaration of availability is not a passing result.
5. Integrate the reviewed API into the frontend and the verified Stellar helpers into the demo through explicit owner coordination. Keep fixture labels until genuine observations exist.
6. After isolation and actual accounts/network are verified, run one authorized end-to-end flow. Human approval precedes any deployment or merge. Real operations must produce their own recorded transaction/contract IDs.

The exact Node/pnpm/TypeScript/F1 dependency catalog is the common starting point. The proposed TypeScript Stellar SDK pin is 17.4.0; Member 2 must confirm it with the selected exact Rust `soroban-sdk`/Stellar CLI versions and commit Cargo.lock. Member 3 must propose exact Fastify, Playwright/Claude, Commander, SQLite and container-image pins through the lead before adding them. B0 does not invent a compatibility agreement with absent teammates.

## Transport-independent interfaces

`packages/shared/src/boundaries.ts` exports:

- `LabugApiClient`: the nine proposed API operations, without an HTTP implementation.
- `StellarRegistryReader`: `getRecord(recordId)`, `verify(recordId, repoId, commit)`, `agentStats(agentAccount)`.
- `TrustedEvidenceSigner`: `signEvidenceDigest(digestHex)` returns the detached public signature envelope. Keys never cross this boundary.
- `StellarAttestor`: accepts a finished manifest and detached signature and returns an actual testnet `ProofReceipt` after verification/submission.

Member 2 can implement these against SDK/RPC mocks and golden data without a browser. Member 3 can inject a controlled implementation without embedding signing material or RPC logic into its planner. B0 supplies no pretend successful implementation. Shared string/address types express wire shape; the SDK adapter must validate StrKey checksums, byte lengths, account/key binding and actual network data.

The F1 `PaymentAdapter` in `apps/demo` is separate frontend-owned code on its existing branch. It currently always constructs the local fixture adapter. Member 2 provides trusted helpers; Member 1 coordinates a thin adapter/UI integration. A reviewed gated backend/signing path is required before live demo payments are enabled; no unrestricted public payment endpoint is part of this proposed API.

## Proposed Rust Soroban registry ABI

Contract name: `labug_registry`. Rust + `soroban-sdk`, testnet only. These operations and error numbers are a **proposal**, not a finalized/deployed ABI. Member 2 must review argument order/types, constructor/auth, storage TTL, event encoding and generated SDK bindings before acceptance.

| Operation        | Proposed arguments                                                                | Result and authorization                                                                |
| ---------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| constructor      | `admin: Address`                                                                  | Initialize the fixed authorized administrator once; deployment is human-approved.       |
| `register_agent` | `agent: Address`                                                                  | Admin `require_auth`; idempotent registration; no caller-selected admin replacement.    |
| `attest`         | `agent: Address, repo_id: BytesN<32>, commit: BytesN<20>, proof_hash: BytesN<32>` | Registered agent must `require_auth`; return `record_id: BytesN<32>`.                   |
| `get_record`     | `record_id: BytesN<32>`                                                           | Public `Option<Record>` lookup; no mutation.                                            |
| `verify`         | `record_id: BytesN<32>, repo_id: BytesN<32>, commit: BytesN<20>`                  | Public boolean comparing stored identifiers/hash; does not assess software correctness. |
| `agent_stats`    | `agent: Address`                                                                  | Public `u64` count of distinct accepted records; unknown agent returns 0.               |

`record_id = proof_hash`. Proposed compact record: agent Address, repository digest, original commit bytes, proof hash, ledger sequence and ledger timestamp seconds. Off-chain normalized `RegistryRecord` repeats recordId, encodes digests/commit as lowercase hex, represents ledger as a safe integer and timestampSeconds as a decimal u64 string. Stats also cross JSON as decimal strings. Never round a u64 through JavaScript Number.

The exact canonical HTTPS repository URL is hashed as specified in [EVIDENCE-SPEC.md](EVIDENCE-SPEC.md). Hash bytes and hex text are distinct representations. The manifest's original failing commit is attested; patched and culprit commits remain bound inside the manifest hash.

## Duplicate records and errors

The proposed policy is global uniqueness by proof hash. A repeat from the same agent with identical repo/commit/hash returns the existing record ID, does not overwrite storage and does not increment stats. Any conflicting identity/identifier for an existing proof hash returns `ProofAlreadyRegistered`. Invalid fixed-size arguments must fail before mutation. Counters use checked arithmetic.

| Proposed registry error | Numeric code | Meaning                                                  |
| ----------------------- | ------------ | -------------------------------------------------------- |
| Unauthorized            | 1            | Required admin/agent authorization missing.              |
| AgentNotRegistered      | 2            | Attestor is not registered.                              |
| ProofAlreadyRegistered  | 3            | Existing proof conflicts with the proposed registration. |
| InvalidInput            | 4            | Invalid input or unsupported record version.             |
| CounterOverflow         | 5            | Stats cannot be incremented safely.                      |

Do not map an SDK/RPC failure into `true`, a receipt, or an empty successful record. Distinguish not-found, archived state, rate limits, simulation failure, submission failure, timeout and contract error. Preserve sanitized codes for the API. Persistent storage and TTL extension/archival handling require Member 2 design review; a missing live record does not establish that a proof was never registered. See [Stellar persistent storage documentation](https://developers.stellar.org/docs/build/guides/storage/use-persistent).

## Trusted attestation and verification

The trusted attestor reopens canonical evidence from the controlled artifact store, verifies all digests/provenance and `AttestableManifestSchema`, and refuses simulated/incomplete evidence. It checks the detached signature's signed hash and raw public key, decodes the registered Stellar account and checks their identity binding. On-chain `require_auth` authenticates the registry caller; the detached signature remains off-chain with the evidence bundle.

Horizon supplies payment/transaction and balance observations. Contract calls and reads use Soroban RPC, as described by the [official Stellar SDK invocation guide](https://stellar.github.io/js-stellar-sdk/guides/06-invoke-a-contract/). The passphrase is exactly `Test SDF Network ; September 2015`. Treat endpoints as trusted configuration, validate actual network identity before operations and use Friendbot only for verified disposable testnet accounts. Do not infer successful payment or contract execution from a UI success message.

`GET /api/verify/:txHash`, `/verify/<tx-hash>` and `labug verify <tx-hash>` must locate the actual registry invocation/record, recompute canonical manifest/artifact hashes and verify signature/account binding. Report a matching registered hash as integrity, separately from optional replay. No receipt or on-chain success is asserted by B0.

## Review decisions still open

- Accept/amend wire version, endpoint polling/idempotency, fix-job event correlation and one-active-fix proposal.
- Accept the constrained canonical profile, 50-byte signing message, repository identity and proof/record ID relationship.
- Accept/amend ABI, duplicate policy, numeric errors, admin lifecycle, storage TTL and SDK/CLI versions.
- Select and pin fuzz PRNG, runner images, network policy implementation and gated live demo payment flow.
- Confirm artifact retention/access/public-verification policy and signer operation/approval policy.

Any change to signed representations or accepted wire fields must be coordinated and versioned before live evidence is emitted.
