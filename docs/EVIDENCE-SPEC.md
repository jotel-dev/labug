# Proposed evidence and integrity specification v1

Wire version: **`1.0.0-proposed.1`**. Canonical profile: **`labug-jcs-i53-v1`**. Status: proposed until Members 2 and 3 review the manifest, signer boundary and contract identifiers. B0 implements serialization/hashing and validation; it does not execute scans, sign evidence or register proofs.

## Data model

All fourteen required types are inferred from strict runtime schemas, exported through `@labug/shared/v1`:

| Type                         | Meaning and required distinction                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `ScanRequest`                | Versioned target/repository, explicit authorization, resource limits and seed.                                            |
| `ScanJob`                    | Queued/running/completed/failed/cancelled lifecycle, phase and counts.                                                    |
| `ScanEvent`                  | Ordered per-scan discriminator/payload; no free-form model-command execution.                                             |
| `BugReport`                  | Suspected reports have no reproduction; confirmed reports require a baseline assertion failure.                           |
| `ReproductionEvidence`       | Classification, immutable test artifact, steps, optional real screenshot and failing baseline execution.                  |
| `PatchArtifact`              | Original/patched commits, diff artifact, permitted changed paths and unchanged reproduction digest.                       |
| `ValidationResult`           | Passed, failed or explicitly not-run reproduction/regression validation. A pass requires at least one passing regression. |
| `SabotageResult`             | Removed patch fails and restored patch passes with the same reproduction digest; failed/not-run are distinct.             |
| `BisectResult`               | Identified good/bad/culprit commits and test digest, or inconclusive/not-run with a reason.                               |
| `FuzzResult`                 | Seed, bounded executed case count, failures, duration and output artifact, or not-run with a reason.                      |
| `StellarTransactionEvidence` | Simulated outcome, local not-submitted state, or actual testnet Horizon observation.                                      |
| `EvidenceManifest`           | Repository/agent identities and the reproduction, patch, validation, sabotage, bisect, fuzz and transaction evidence.     |
| `ProofReceipt`               | Simulated fixture, real-but-unregistered evidence, or actual Soroban testnet registration.                                |
| `VerificationResult`         | Fixture-only, unverified, or integrity-verified, with correctness always not-established.                                 |

Supporting schemas include artifacts, test executions, detached signatures, fix jobs/requests and API envelopes. No signing key is a field in any schema.

## Evidence classifications

- `simulated`: synthetic fixture data, including example execution outcomes. Transactions are labelled fixtures, have no transaction-hash field, and cannot be mixed with genuine observations. A simulated manifest is never attestable and cannot have a genuine receipt or an integrity-verified on-chain result.
- `local`: actual authorized browser/code execution without a genuine Stellar payment observation. Local transaction entries say not-submitted. A real local software fix can still register its evidence hash on Stellar testnet.
- `stellar-testnet`: actual testnet observations are present, including transaction hash, ledger, account balances, UI/Horizon outcomes and the captured Horizon response artifact. Simulated observations are forbidden.

The manifest's classification and each observation's classification must agree. Registration network and evidence classification are separate concepts: a testnet receipt can attest real local evidence. It cannot attest a simulated manifest.

**Classification is trusted provenance, not a model-selected flag.** The trusted orchestrator must derive it from the actual runner/adapter configuration and immutable artifact store. The signer/attestor must reopen and validate those records. A schema cannot establish that a submitted screenshot, claimed chain response or boolean is truthful. Do not promote a fixture by relabelling JSON.

## Artifact and execution identities

`ArtifactSchema` is `{ path, sha256, bytes, mediaType }`. `path` is a safe relative POSIX bundle path, never an absolute path, URL, command, secret path or permission grant. Resolve real paths and reject symlink escapes in the artifact store. `sha256` hashes the exact artifact bytes after approved redaction; lengths must match. State clearly if a capture was redacted, without manufacturing screenshots.

`TestExecutionSchema` records `commit`, `testSha256`, `outcome`, `exitCode`, `assertionFailures`, `durationMs` and a hashed output artifact. A failed reproduction requires a nonzero exit and actual assertion failures. Runner errors are `error`, never confirmed bugs. A passing run requires exit 0 and no assertion failures. Store every referenced test source by content digest in the evidence bundle/store, including regression sources. The store must resolve `testSha256` to exact bytes; a file name alone is insufficient. The golden fixtures check that every execution digest resolves to a real labelled source artifact.

The reproduction artifact digest must match baseline, patch metadata, patched reproduction, removed/restored executions and identified bisect result. The patch cannot include that artifact path. Baseline/removed executions use the original commit; patched/restored/regression runs use the patch commit. Real filesystem immutability and command/result collection are Member 3 controls, beyond schema equality checks.

An attestable manifest requires real evidence, a public agent key, passed validation and sabotage, identified bisect and passed bounded fuzzing. Incomplete/inconclusive data can be stored and reviewed but cannot be labelled a fully attestable fix. Fuzz output must record its PRNG algorithm/version, seed, bounds, case ordering and failures; the implementation is pinned by `agent.buildCommit`. Member 3 must agree that algorithm before genuine replayable fuzz evidence is emitted.

## Canonical serialization

The profile follows [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html) serialization for its restricted domain:

1. Validate the manifest against the exact versioned schema. Do not insert defaults, trim strings, drop unknown fields or change types during hashing.
2. Accept null, booleans, well-formed Unicode strings, dense plain arrays, plain objects and safe integers from −9,007,199,254,740,991 through 9,007,199,254,740,991. Reject fractions, negative zero, non-finite numbers, unsafe integers, BigInt, undefined, symbols, functions, cycles, accessors, hidden properties and class instances.
3. Sort object property names recursively by unsigned **UTF-16 code units**, independent of locale. Numeric-looking names use that same lexical ordering. Preserve array order. Rust implementations must explicitly reproduce this ordering.
4. Use ECMAScript JSON string escaping, lowercase control escapes, no Unicode normalization, and no inter-token whitespace. Preserve Unicode scalar content exactly.
5. Encode as UTF-8 with no BOM or trailing newline. Limits: 256 KiB, nesting depth 64, 10,000 nodes. These are part of the profile; schema maxima do not override the aggregate limits.

Store amounts, u64 statistics/timestamps and values needing greater numeric range as canonical decimal strings. Git commits are 40 lowercase hex characters in this proposal; Git SHA-256 repository support requires a reviewed version change.

Raw verification accepts only these exact canonical bytes. `parseCanonicalManifest` rejects duplicates, alternative whitespace, trailing newlines, BOM and malformed UTF-8 instead of silently reparsing them into an apparently equivalent signed document. The canonicalizer never calls getters or `toJSON`.

## Hashes, signatures and lookup identifiers

- `manifestSha256 = SHA256(canonicalManifestBytes)`, displayed as 64 lowercase hex characters without `0x`.
- `proofId = recordId = manifestSha256`. A transaction hash is a different identifier and is never substituted for a proof ID.
- `repoId = SHA256(UTF8(repository.url))`, using the exact validated canonical HTTPS URL. URL identities with and without `.git` are distinct; coordinate a single agreed identity. Do not silently rewrite repository names.
- Contract `commit` is the full original failing Git commit decoded from 40 hex characters into 20 bytes. The manifest also carries the patched and culprit commits.
- Detached signature envelope: `{ algorithm: 'ed25519', publicKeyHex, signatureHex, signedHash }`. The public key is 32 raw bytes encoded as 64 lowercase hex characters; the signature is 64 bytes encoded as 128 lowercase hex characters. `signedHash` is the manifest digest.
- Signing message: UTF-8/ASCII bytes of `LABUG-EVIDENCE-V1` followed by one NUL byte, followed by the **32 raw digest bytes**. Total length: 50 bytes. Prefix hex: `4c414255472d45564944454e43452d563100`.
- Use pure Ed25519 over this message according to [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032.html). The trusted external signer owns keys. The registry agent account must decode through the Stellar SDK to this public key; a regex-shaped address does not prove that relationship.

The manifest contains neither its own digest nor a signature/receipt, avoiding circular hashing. Store its detached signature and receipt beside it in `ProofBundle`. The bundle's runtime validator checks structural relationships; the verifier must independently recompute hashes, validate actual signatures and read the actual registry/network data.

## Golden vectors and fixture digest

`packages/shared/fixtures/canonical-vectors.json` includes five hand-specified canonical strings, exact UTF-8 hex and SHA-256 values. The complete golden manifest is `manifest.fixture.canonical.json`, SHA-256:

```text
a2e2e140a23f9e039c6480cc139ec4ecc620b074b224cd4969f6a649d330e537
```

Node crypto and Windows .NET independently agreed on every vector and this manifest during B0. Shared unit tests check canonical bytes, hashes, artifact lengths/digests and schema classifications. **These are not Rust/contract execution results.** Member 2 must run the same vectors in Rust before accepting the profile/ABI. No private signing key or alleged on-chain receipt is part of the fixtures.

## Independent verification procedure

1. Verify configured testnet network identity and retrieve the actual transaction through the appropriate RPC/Horizon interface. Identify an invocation/event from the expected registry contract; transaction success alone is insufficient.
2. Retrieve the record by proof hash and compare its agent, repository ID, commit and hash against the claimed record. Archived/unavailable state is unverified, not evidence that no record ever existed.
3. Load authorized canonical manifest bytes, validate version/classification, recompute SHA-256 and compare the record. Check every required artifact and test-source digest before replay.
4. Verify the detached signature on the exact 50-byte message and bind its public key to the registered Stellar account.
5. Report integrity, signature and registry results separately. Replay fail/pass/fail/pass from pinned commits in isolated execution if requested. Preserve the reproduction source.
6. Display the trust limit: registered evidence integrity and successful replay do not prove that the diagnosis is right, the patch is safe, or the application is bug-free.
