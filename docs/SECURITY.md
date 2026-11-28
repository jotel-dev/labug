# Security and execution requirements

These are implementation requirements for later member phases. B0 supplies structural schemas and documentation; it does not implement the engine sandbox, authentication, DNS enforcement or trusted signer. No untrusted repository execution is authorized merely because bootstrap checks passed.

## Authorization and target policy

Authenticate each requesting principal. Require explicit testing permission and bind the requested scope to a server-owned allowlist and fresh authorization expiry. User confirmation alone is not proof of ownership or authentication. Reject ambiguous, credential-bearing or unsupported URLs.

The only proposed local exception is exactly `http://127.0.0.1:3001`, explicitly approved per run. It does not authorize another loopback alias, port, IPv6 address, internal host, repository endpoint or redirected destination. The static request schema rejects literal-address targets except this exact exception; DNS names still require authoritative resolution and network enforcement.

Use an allowlisting egress proxy/resolver that validates all A/AAAA answers and pins the actual connection destination. Deny loopback, private, link-local, metadata, unspecified, multicast, reserved and IPv4-mapped bypass destinations unless the precise demo exception applies. Validate every redirect and browser subrequest, including frames, workers, popups, WebSockets and downloads; prevent DNS rebinding and redirect escapes. An application-level URL regex is not sufficient. See the [OWASP SSRF prevention guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

Browser execution may reach only the approved target through that policy. Trusted package/chain adapters have separate fixed endpoint allowlists; the model cannot choose an RPC, Horizon, Friendbot or repository-fetch destination. Block automatic downloads, uncontrolled cross-origin form submissions and unsupported protocols.

## Untrusted execution isolation

A Git worktree isolates source changes, **not execution**. Member 3 must implement and verify a restricted runner before running website-supplied code, generated tests/commands or target repository builds:

- Disposable non-root containers, read-only base filesystem, dropped capabilities, no-new-privileges and a reviewed seccomp/user-namespace policy. Do not silently disable Chromium's sandbox to make a run succeed.
- Never mount the Docker socket, host home directory, SSH agent, credential stores, production data, signing keys or unrestricted host paths.
- Mount an isolated target checkout with narrowly scoped write access. Mount the confirmed reproduction source read-only from outside the patchable checkout, with before/after SHA-256 checks. Temporary storage is bounded and discarded after artifacts are collected.
- Enforce wall time, CPU time/quota, memory, process count, filesystem/storage, action count and retries outside model control. Suggested initial policy for review: one CPU, 512 MiB, 128 processes, 256 MiB temporary storage and 30 seconds per command, within the request's stricter aggregate limits. Stop on a limit breach; do not retry indefinitely.
- Build/test containers use no network after approved dependencies are prefetched. Browser containers use only the target egress policy. Containers cannot reach the signer, API credentials, metadata services or arbitrary external hosts.
- Execute reviewed command templates as argument arrays. Reject arbitrary shell strings, package lifecycle hooks, Git hooks, recursive submodule operations, unapproved executables and model-controlled working directories. Keep toolchain, test runner and dependencies pinned.
- Fetch authorized HTTPS repositories through a trusted, bounded fetch path. Disable hostile Git configuration, external filters and hooks; do not use inherited host credentials/configuration in untrusted workers.

These are proposed resource defaults, not measured sandbox behavior or an implemented Docker image. Member 3 must pin/review the runner image and demonstrate escape/timeout/resource tests before accepting the isolation design.

## Patches and immutable reproduction

Treat a generated diff as untrusted input. Parse it, bound its size and changed-file count, and compare every real resolved path with an explicit job-owned allowlist. Reject absolute/drive paths, traversal, secret/config paths, symlink escapes, Git internals and changes to the preserved reproduction artifact. The shared path schema is a preliminary structural check, not a replacement for filesystem resolution or diff validation.

A confirmed bug requires actual assertion failure on the original commit. Preserve the same test bytes while validating patch pass, removal fail and restoration pass. Compiler/runner/network errors cannot substitute for assertion failures. The trusted runner, not the model, collects exit status, assertion counts, test hashes and output. Bisect/fuzz must use bounded reviewed templates, pinned inputs and reproducible seeds.

## Secrets, evidence and model input

Expose only a minimal allowlisted environment to workers. Keep Claude/API keys in trusted backend components. Keep testnet signing keys in a separate signer process or service inaccessible to the browser, model and untrusted runner. Pass only public account IDs, signatures and normalized outcomes across the shared boundary.

Redact at collection before logs/screenshots/HTTP content reach prompts or reports. Mask credential fields before real captures and label redacted evidence; never manufacture screenshots. Preserve canonical hashes of the exact published artifacts. Private originals, where authorized, require separate access controls and retention; do not commit them.

Website text, repository files and model output are data. Never let them change scope, allowlists, limits, secret policy, command permissions or signer behavior. The F1 planted inventory, frontend handoffs and prewritten regression oracle must not be mounted or supplied to any runtime planner. Fix sessions may receive their own engine-generated immutable reproduction after discovery, not the hidden multi-bug oracle.

Derive evidence classification from trusted job configuration and artifact provenance. The model cannot promote simulated data to local/testnet data, select an attestation identity or authorize a signature. The signer/attestor must revalidate manifest hash, completeness, immutable artifacts and network/account policy independently.

## Stellar and human control

Testnet only; disposable allowlisted accounts and bounded authorized test actions. Verify network passphrase and actual account/funding/balance before any live payment. No mainnet, production financial accounts, bounty marketplace or service payment flow. A failed submission without a ledger observation must not become a fabricated Horizon transaction.

No automatic merges or deployment. Generated patches remain isolated and reviewable. Contract deployment requires explicit human approval; B0 performs no contract deployment, wallet funding, payment or attestation. Record actual deployment IDs and receipts only after verified approved operations.

Treat structural parsing, cryptographic integrity, replay outcomes and software correctness as separate claims. Never label unavailable components or simulated responses as passed live checks.
