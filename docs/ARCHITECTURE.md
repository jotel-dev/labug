# Proposed Labug architecture

Status: B0 proposal, pending Members 2 and 3 review. This document is the canonical architecture path; do not create a competing lowercase copy on case-insensitive filesystems.

## Components and trust boundaries

```mermaid
flowchart LR
  Web[Next.js website] --> API[Fastify API and SQLite jobs]
  CLI[Commander CLI] --> API
  API --> Policy[Trusted authorization and execution policy]
  Policy --> Sandbox[Restricted browser and code containers]
  Model[Claude planner: no secrets or signing] --> Policy
  Sandbox --> Evidence[Trusted artifact store and canonical manifest]
  Evidence --> Signer[External trusted Ed25519 signer]
  Signer --> Stellar[Stellar SDK adapter]
  Stellar --> Horizon[Horizon transaction and balance reads]
  Stellar --> RPC[Soroban RPC and testnet registry]
  Web --> Verify[Independent evidence verification]
  CLI --> Verify
  Verify --> Evidence
  Verify --> RPC
```

These are planned components and responsibilities, not a claim that B0 has implemented servers, model calls, containers or contracts. B0 implements the shared contract/evidence layer and tooling. F1 applications remain on their existing branch.

## Data flow

1. An authenticated owner explicitly confirms testing permission for an exact URL/repository scope. Server-owned allowlists, expiry and resolved-address policy are authoritative.
2. A queued scan receives a pinned repository commit, deterministic seed and bounded resource policy. The trusted worker starts a real, restricted Playwright session.
3. The Claude planner proposes actions against observed behavior. The policy layer validates actions and paths; website/repository text never becomes executable instructions or authority.
4. Findings remain suspected until a stored immutable reproduction test produces a real assertion failure. Runner/compiler errors are reported separately.
5. A patch is generated in an isolated checkout. Reproduction and regression tests run, the patch is removed and the same reproduction fails, then the patch is restored and the same test passes.
6. Git bisect and bounded seeded fuzzing produce explicit outcomes, including inconclusive/not-run states when appropriate. Such states cannot masquerade as a fully attestable fix.
7. Trusted code gathers redacted artifacts and their byte hashes into a canonical manifest. It hashes the exact bytes, obtains a detached signature from the external signer and calls the independently testable Stellar boundary.
8. Only a registered agent may attest a real evidence manifest on testnet. Compact identifiers/hash stay on-chain; test sources, outputs, diffs and screenshots stay in controlled off-chain storage.
9. Independent verification recomputes artifact/manifest hashes, verifies the detached signature and account identity, and compares the contract record. Replay is a separate result; integrity does not establish correctness.
10. A human reviews the diff and explicitly decides whether to merge or deploy. No component may silently perform those actions.

## Shared implementation

- `@labug/shared/v1`: browser-safe strict schemas, inferred types, lifecycle transitions, canonical serialization and signing-message encoding.
- `@labug/shared/node`: SHA-256 manifest/repository hashing for trusted Node services. No signer implementation or key material.
- `@labug/shared/fixtures/v1.json`: explicitly simulated, validated frontend/API fixtures. No live engine is required to develop against them.
- `StellarRegistryReader`, `StellarAttestor`, `TrustedEvidenceSigner` and `LabugApiClient` are interfaces; their implementations belong to the assigned members.

SQLite should persist scans, fix jobs, bug records, ordered events and evidence metadata transactionally. The artifact store should use immutable content digests and explicit retention/access controls. The filesystem path to an artifact is not a fetch URL or permission grant. Persistence and transport are Member 3 work, not simulated by a bootstrap service.

## Execution versus source isolation

A branch/worktree isolates changes in Git. It does not isolate processes, files, credentials, the network or resource consumption. Untrusted code runs only in the restricted execution design in [SECURITY.md](SECURITY.md). The trusted policy process, signer and artifact verification remain outside the model and untrusted worker contexts.

## Integration state

F1 uses a local `PaymentAdapter` that cannot submit transactions. Member 2 must supply verified testnet helpers before that boundary can be enabled for genuine chain observations. Member 3 can implement the engine/API using shared schemas and fixture bytes without waiting for the completed frontend. Frontend integration later adapts its data layer to the reviewed API; it must not translate fixtures into alleged production results.

No bounty marketplace or service payment flow exists in this architecture. Disposable testnet payments are authorized test actions only.
