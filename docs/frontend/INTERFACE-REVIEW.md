# Frontend interface compatibility — F2

All shared interfaces remain **proposed**, version `1.0.0-proposed.1`, pending Members 2/3 acceptance. F2 does not change `packages/shared`. Imports use `@labug/shared/v1`, its strict runtime validators and inferred types. No separate frontend wire model is introduced.

## Compatibility map

| Shared type                | Frontend boundary                                                                                                                                        |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ScanRequest                | Validated before an injected `LabugApiClient.createScan` call. The local draft is intentionally incomplete and is never cast to this type.               |
| ScanJob                    | Validated after create/get; a get response must match the requested scan ID.                                                                             |
| ScanEvent                  | Validated inside `ScanEventsResponse`; response scan/cursor must match the requested page.                                                               |
| BugReport                  | Validated after list/get, preserving suspected versus confirmed branches and response identity.                                                          |
| ReproductionEvidence       | Validated inside `ProofBundle.manifest` and confirmed reports; the baseline test digest is retained.                                                     |
| PatchArtifact              | Validated inside the manifest; its reproduction digest must agree and its paths cannot include the reproduction source.                                  |
| ValidationResult           | Validated inside the manifest; failed/not-run states are preserved.                                                                                      |
| SabotageResult             | Validated inside the manifest; removed/restored test identities must agree.                                                                              |
| BisectResult               | Validated inside the manifest; identified/inconclusive/not-run remain distinct.                                                                          |
| FuzzResult                 | Validated inside the manifest, preserving bounded case counts, seed and explicit not-run status.                                                         |
| StellarTransactionEvidence | Fixture UI results map to the strict `simulated` branch; genuine observations require Member 2 provenance.                                               |
| EvidenceManifest           | Validated through `ProofBundleSchema`, including all nested cross-field checks.                                                                          |
| ProofReceipt               | Validated through `ProofBundleSchema`; fixture receipts cannot carry genuine chain fields.                                                               |
| VerificationResult         | Validated after the injected verification call. Labels preserve fixture/local/testnet classification; parsing never establishes cryptographic integrity. |

`apps/web/src/lib/integration.ts` wraps the shared client interface; it implements no HTTP routes, authentication, queue, persistence or scanning. Transport exceptions propagate rather than becoming successful jobs or receipts. Member 3 supplies the real transport. Structural validation is separate from trusted provenance, fresh authorization, artifact hashing, signature verification and registry comparison.

`apps/demo/src/lib/evidence.ts` consumes the local `PaymentResult` view model and produces shared simulated evidence. UI request/result/account types stay local because they describe form/session state rather than API wire records. No transaction hash is invented and no fixture is relabelled as genuine evidence.

## Review issues and implementation prerequisites

1. **Genuine payment observations:** the existing UI payment result is insufficient for the shared testnet branch, which needs a ledger, observation timestamp, balances and captured Horizon artifact. Member 2 must define a coordinated trusted helper/backend response with these actual observations. Until then the mapper refuses testnet-shaped inputs; no synthetic conversion is provided.
2. **Authorization draft:** the UI currently collects only target URL and user confirmation. The API additionally requires authenticated actor binding, repository commit, authorization expiry/scope, limits and seed. Member 3 and the lead must agree how the real session supplies these fields. F2 does not fabricate them or start a scan.
3. **Transport acceptance:** use the existing cursor-poll interface. Authentication, idempotency persistence, event retention/fix correlation, API availability and error transport remain Member 3 review/implementation work. Do not silently invent SSE, cancellation or a second API.
4. **Evidence verification:** schema compatibility is established by controlled fixture tests. It does not mean that genuine local/testnet evidence, signatures, receipts or a verification service exist. Attestation and independent cryptographic checks remain blocked on reviewed backend/Stellar implementation.

These are integration prerequisites and proposed-contract review items, not changes to the shared specification. They do not prevent frontend fixture development. The planted inventory and reproduction oracle must remain outside runtime planner inputs.
