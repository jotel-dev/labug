# Frontend integration boundary — F3

Wire version remains `1.0.0-proposed.1`, pending Members 2/3 acceptance. This phase changes no shared schema, contract ABI, engine, API server, database or CLI implementation.

## Data sources

API mode uses the nine operations of `LabugApiClient` through the exact `/api` routes in `docs/API.md`. Requests use same-origin cookies, rejected redirects, bounded response display and a 10-second request timeout. Inputs and responses pass shared runtime validation and identity/cursor checks. A request failure remains an error; entering fixture mode always requires an explicit navigation carrying `mode=fixture`.

Fixture mode is a local adapter, not a backend or execution engine. It creates schema-valid simulated records, emits shared events when the user advances a step and protects duplicate scan requests with scoped idempotency keys. No target URL is fetched and no model, Playwright runner, shell, Git, wallet, Horizon, RPC or signing operation is invoked. Generic fixture findings disclose none of the planted demo inventory.

Fixture manifests stay `simulated`, signatures stay null and receipts stay fixture-only. Evidence hashes are actual SHA-256 digests of the exact canonical fixture manifest bytes. The supplied UI demonstration diff is hashed from its real text bytes. Those facts establish fixture-byte consistency, not actual testing or a working patch. Synthetic commit identifiers are labelled. The fixture adapter cannot verify a ledger transaction or issue a genuine receipt.

## Scope of implemented frontend helpers

- Browser-session history indexes only known scan IDs. It never calls an invented list-scans endpoint or claims account-wide history.
- Activity uses cursor-poll JSON `ScanEventsResponse`, not SSE or a competing event protocol. It drains full pages, limits the display to 2,000 events, bounds automatic API polling to ten minutes, stops on error and retains the last validated snapshot for reconnection. Fixture progression is manual.
- `proofForBug` is local adapter metadata/cache, not a new API operation. A real proof's manifest supplies its bug association after a proof-ready event or explicit proof lookup.
- Artifact reads are a separate frontend integration capability. Fixed public synthetic files are supplied by the server layout; the browser rechecks artifact byte length/hash before display. API artifact delivery remains unavailable rather than guessing a URL.
- Labels, text rendering and syntax coloring never execute supplied source. The split view shows only supplied diff hunks, not reconstructed full source files.
- Human review acknowledgement is local UI state only. Requesting an isolated fix uses the existing API with the immutable reproduction digest/base commit. No review, merge or deployment operation is invented.
- `/proofs/[proofId]` recomputes SHA-256 from shared canonical manifest bytes and downloads those exact bytes. This is a manifest download, not an assembled replay archive; referenced artifacts still require authorized delivery.
- Browser Ed25519 checks verify the shared domain-separated evidence message using the supplied raw public key. They neither sign nor establish that a key belongs to a registered Stellar account. Unsupported browser crypto is shown as unavailable, not passed.
- `/verify/[txHash]` keeps the shared verifier's result separate from an independent package check. If a public summary is available but its private package is not, the page says the verifier reports a match rather than claiming an independent match. A supplied package hash/signature failure overrides a successful API claim. Genuine-result presentation is covered by explicitly synthetic API fixtures, not live ledger evidence.

## Unresolved shared dependencies

| Dependency                                         | Current honest behavior                                                                                                                                | Required coordination                                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Authenticated actor and authoritative target scope | The form collects the shared request fields; real submission is gated on engine readiness. User confirmation is not authentication or SSRF protection. | Member 3 binds actor/session, allowlist, fresh expiry, DNS/redirect/subrequest policy and sandbox limits.               |
| Account-wide scan history                          | Display only records known to this browser session. Reloading resets that local index.                                                                 | Member 3/lead may propose a versioned history endpoint; do not silently add one.                                        |
| Bug-to-proof lookup                                | Fixture mapping or a validated proof manifest already opened in this session. Otherwise show missing linkage.                                          | Review whether proof-ready events plus retained proof metadata are sufficient, or version an explicit association.      |
| Private artifact delivery                          | Show metadata/unavailable until a trusted reader is connected. Never fetch arbitrary artifact URLs.                                                    | Agree owner-scoped digest lookup, authorized downloads, retention and screenshot delivery.                              |
| Expected/actual behavior prose                     | Show supplied impact/assertion outcome; separate prose is marked not supplied.                                                                         | Propose/version fields if needed.                                                                                       |
| Reproduction runner/command                        | Copy the supplied source/path; mark an execution command unavailable.                                                                                  | Member 3 supplies a reviewed runner recipe or versioned command metadata. Never guess an executable command.            |
| Registry/signature diagnostics                     | Use existing verification variants and reason text; do not invent new wire states.                                                                     | Member 2/3 must return actual normalized outcomes and reviewed account/signature/contract bindings.                     |
| Real demo payments                                 | Existing payment app stays clearly simulated and unchanged.                                                                                            | Member 2 helpers, verified disposable accounts/network and a reviewed gated backend; signing outside the browser/model. |

## Configuration and safety

`LABUG_WEB_ORIGIN` optionally sets public social metadata to an exact HTTP(S) origin. Its value passes `OriginSchema`; default is local `http://127.0.0.1:3000`. It is not an API endpoint, a secret or a deployment instruction. No public domain or published npm package is assumed.

All runtime display fixtures are generic and separate from `docs/frontend/fixture-inventory.md`, historical handoffs and immutable browser oracle. None of those private discovery hints should be mounted into Member 3's planner. The engine, not this frontend, must enforce that isolation.

Keep testnet identity, evidence provenance, signature validity, registry integrity, replay and software correctness separate. A registered digest never establishes that an application is bug-free. All main merges, deployment and chain broadcasts remain outside this phase.
