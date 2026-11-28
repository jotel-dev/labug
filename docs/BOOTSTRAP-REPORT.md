# B0 repository inventory and verification

Verified implementation/documentation anchor for both teammates: `40114750c7759c52e45145374e355dc56bef66d4` on `chore/bootstrap`. The final metadata-only commit changes handoff pins and this report, not runtime code or schemas. Read the latest handoff before creating a feature branch from the anchor.

This report describes the completed shared foundation on chore/bootstrap. The final HEAD and complete commit list are reported after push; handoffs pin a verified implementation anchor. All listed paths are additions relative to the empty-tree initialization commit 2fdc3bd3c8e553a3256ddab7b3886d7da9dfa9c1. No F1 implementation file was modified or merged.

## Final tracked structure

```text
.
├── AGENTS.md, README.md and pinned root configuration
├── .github/workflows/check.yml
├── apps/
│   ├── api/package.json                 (Member 3 scaffold)
│   └── cli/package.json                 (Member 3 scaffold)
├── contracts/README.md                  (Member 2 scaffold)
├── docs/
│   ├── OWNERSHIP.md, ARCHITECTURE.md, API.md
│   ├── EVIDENCE-SPEC.md, SECURITY.md, INTEGRATION.md
│   ├── hackathon-rules.md, BOOTSTRAP-REPORT.md
│   └── handoffs/MEMBER-2.md, MEMBER-3.md
├── infra/README.md                      (Member 3 scaffold)
├── packages/
│   ├── core/package.json                (Member 3 scaffold)
│   ├── shared/
│   │   ├── src/schemas/, types.ts, boundaries.ts, version.ts
│   │   ├── src/canonical.ts, node.ts, transitions.ts and exports
│   │   ├── tests/                       (27 real shared tests)
│   │   └── fixtures/ and artifacts/      (labelled synthetic golden data)
│   └── stellar/package.json             (Member 2 scaffold)
├── scripts/                             (9 real gate-behavior tests)
└── tests/integration/package.json       (Member 3 scaffold)
```

The existing apps/web, apps/demo, tests/browser and docs/frontend remain on feat/frontend only. The local ignored frontend worktree is not part of this tree. Proposed docs/stellar, docs/engine and tests/fixtures paths are reserved in OWNERSHIP.md, not duplicate implementations.

## Actual B0 verification

- Frozen workspace installation; formatting, lint, strict full declaration typechecking and shared build.
- 27 shared schema/canonical/hash/artifact/fixture tests and 9 component-gate behavior tests passed.
- Five golden vectors and the full canonical manifest digest independently matched Node crypto and Windows .NET SHA-256.
- Documentation links and both JSON API examples were validated.
- Browser, engine integration and Rust contract tests are unavailable on this branch and are not counted as passed tests. F1's past browser results remain recorded on its unchanged branch.
- No scan, model call, untrusted execution, wallet creation/funding, transaction, signing, deployment or attestation was performed.

GitHub Actions is configured with pinned actions and conditional tool installation. Local checks are not a remote CI result; the post-push report records the observed remote status separately.

## Required reviews and blockers

Members 2/3 must review the proposed wire/profile/ABI, polling and fix correlation, resource policy, PRNG, trusted signer and live payment path. Rust SDK/CLI and engine/image dependencies require verified exact pins before implementation. Those components, credentials, isolation and approved deployments are not supplied by B0. F1 workspace reconciliation requires a later coordinated PR. Main remains unchanged until human approval.

## Complete added-file inventory (66 files)

- `.env.example`
- `.gitattributes`
- `.github/workflows/check.yml`
- `.gitignore`
- `.node-version`
- `.prettierignore`
- `.prettierrc.json`
- `AGENTS.md`
- `README.md`
- `apps/api/package.json`
- `apps/cli/package.json`
- `contracts/README.md`
- `docs/API.md`
- `docs/ARCHITECTURE.md`
- `docs/BOOTSTRAP-REPORT.md`
- `docs/EVIDENCE-SPEC.md`
- `docs/INTEGRATION.md`
- `docs/OWNERSHIP.md`
- `docs/SECURITY.md`
- `docs/hackathon-rules.md`
- `docs/handoffs/MEMBER-2.md`
- `docs/handoffs/MEMBER-3.md`
- `eslint.config.mjs`
- `infra/README.md`
- `package.json`
- `packages/core/package.json`
- `packages/shared/fixtures/README.md`
- `packages/shared/fixtures/artifacts/SIMULATED-fail.txt`
- `packages/shared/fixtures/artifacts/SIMULATED-fuzz.json`
- `packages/shared/fixtures/artifacts/SIMULATED-pass.txt`
- `packages/shared/fixtures/artifacts/SIMULATED.patch`
- `packages/shared/fixtures/artifacts/fixture-regression.ts`
- `packages/shared/fixtures/artifacts/fixture-reproduction.ts`
- `packages/shared/fixtures/canonical-vectors.json`
- `packages/shared/fixtures/development.fixtures.json`
- `packages/shared/fixtures/manifest.fixture.canonical.json`
- `packages/shared/fixtures/manifest.fixture.json`
- `packages/shared/fixtures/manifest.fixture.sha256`
- `packages/shared/package.json`
- `packages/shared/src/boundaries.ts`
- `packages/shared/src/canonical.ts`
- `packages/shared/src/index.ts`
- `packages/shared/src/node.ts`
- `packages/shared/src/schemas.ts`
- `packages/shared/src/schemas/api.ts`
- `packages/shared/src/schemas/evidence.ts`
- `packages/shared/src/schemas/jobs.ts`
- `packages/shared/src/schemas/primitives.ts`
- `packages/shared/src/transitions.ts`
- `packages/shared/src/types.ts`
- `packages/shared/src/version.ts`
- `packages/shared/tests/canonical.test.mjs`
- `packages/shared/tests/fixtures.test.mjs`
- `packages/shared/tests/helpers.mjs`
- `packages/shared/tests/schemas.test.mjs`
- `packages/shared/tsconfig.json`
- `packages/stellar/package.json`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `rust-toolchain.toml`
- `scripts/check-components.mjs`
- `scripts/check-components.test.mjs`
- `scripts/check-contracts.mjs`
- `scripts/check-contracts.test.mjs`
- `tests/integration/package.json`
- `tsconfig.base.json`
