# Proposed v1 fixtures and golden vectors

These are **synthetic, simulated schema examples**. No engine run, bug discovery, regression execution, fuzz execution, screenshot, wallet, signature, transaction or contract deployment is represented as real. The generic finding does not disclose the F1 planted inventory.

- `development.fixtures.json`: validated response objects for frontend development without API/engine/Stellar implementations. The enclosing object has `fixture: true`; show fixture labelling in any UI using it. Exposed as `@labug/shared/fixtures/v1.json`.
- `manifest.fixture.json`: readable simulated evidence metadata. The referenced artifact files contain explicitly simulated text and have real byte lengths and SHA-256 digests.
- `manifest.fixture.canonical.json`: exact canonical UTF-8 bytes, with no BOM or trailing newline; do not format or normalize.
- `manifest.fixture.sha256`: expected digest `a2e2e140a23f9e039c6480cc139ec4ecc620b074b224cd4969f6a649d330e537`. Node crypto and Windows .NET SHA-256 independently agreed on this digest during B0.
- `canonical-vectors.json`: five hand-specified canonical strings, their UTF-8 hex and independently checked SHA-256 values. Includes the numeric-property ordering trap and a UTF-16 surrogate-pair ordering case that differs from UTF-8/code-point ordering.
- `artifacts/`: static data, not executable reproduction or regression tests. Their byte representation is protected from formatting and line-ending conversion.

Member 2 should consume the vectors as data in Rust tests; no contract test result is claimed by these TypeScript tests. Rust must match the restricted `labug-jcs-i53-v1` profile in `docs/EVIDENCE-SPEC.md`, including UTF-16 sorting and integer limits. A canonicalizer that simply uses a Unicode-sorted Rust map will fail the surrogate-pair vector.

Fixtures cannot pass `AttestableManifestSchema` and have no on-chain receipt fields. A matching fixture hash is an integrity calculation only. Do not change golden bytes or regenerate expected hashes just to make a failing test pass; investigate and coordinate an explicit schema/profile version change when needed.
