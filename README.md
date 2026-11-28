# Labug

**Find it. Fix it. Prove it.** Independent testing and verification for authorized web applications, starting with Stellar apps. Evidence integrity is not software correctness.

## Repository status

Phase B0 implements shared contracts, canonical evidence/hash helpers, labelled development fixtures, workspace tooling and quality gates. The API, CLI, agent and Stellar packages contain **manifests only**. No engine, wallet, contract, signer service or deployment is implemented by this bootstrap.

F1 is preserved separately on `feat/frontend`, HEAD `4a79f6e73b3ad3e640a473f3223c2fac4442410d`. Its two Next.js applications and browser tests have not been copied or merged here. The preserved known-good demo baseline is `7919529f2a9205585e5d51e4f732c6d0acc2ed86`, followed by three distinct planted-defect commits. See [integration sequencing](docs/INTEGRATION.md).

The shared wire version is **`1.0.0-proposed.1`**. Members 2 and 3 must review it before it becomes accepted. Runtime types live in `packages/shared/src/types.ts` and are inferred from strict Zod schemas; there is no second manually maintained wire model.

## Development

Use Node **24.15.0**, pnpm **12.16.1**, and the committed lockfile. The package-manager and engine pins are enforced during installation. Use `pnpm.cmd` on Windows if PowerShell blocks the `pnpm.ps1` shim. Install pnpm using the [official installation instructions](https://pnpm.io/installation/) with the exact pinned version.

```sh
git clone --branch chore/bootstrap https://github.com/jotel-dev/labug.git
cd labug
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
```

Dependency lifecycle scripts are disabled. Package scripts do not install implicitly: dependency installation and its lockfile verification are explicit steps. Do not run installs that update the lockfile during ordinary verification.

| Command                                        | Behavior                                                                                                    |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                     | Runs available applications; exits 2 with UNAVAILABLE on this bootstrap-only branch.                        |
| `pnpm build`                                   | Builds implemented workspace packages; currently `@labug/shared`.                                           |
| `pnpm typecheck`                               | Full strict TypeScript/declaration checking for implemented packages.                                       |
| `pnpm lint`                                    | Root tooling plus each implemented workspace's lint command.                                                |
| `pnpm format:check`                            | Verifies formatting, excluding immutable canonical bytes and hashed fixture artifacts.                      |
| `pnpm format`                                  | Formats editable source and documentation.                                                                  |
| `pnpm test` / `pnpm test:unit`                 | Gate-behavior tests and implemented workspace unit tests.                                                   |
| `pnpm test:browser`                            | Real browser tests when present; unavailable exits 2.                                                       |
| `pnpm test:integration`                        | Engine integration tests when present; unavailable exits 2.                                                 |
| `pnpm test:contracts` / `pnpm contracts:check` | Rust formatting/check/clippy/tests/Wasm build once a contract exists; unavailable exits 2.                  |
| `pnpm capabilities`                            | Inventory only; explicitly does not execute tests.                                                          |
| `pnpm check`                                   | Inventory, formatting, lint, types, build, unit tests and all available browser/integration/contract gates. |

An unavailable component is not counted as a passing test. Newly implemented workspaces must provide build/typecheck/lint and real test scripts; browser source requires browser tests, and engine/API/CLI source requires integration tests. Rust source without its workspace/lockfile is an error. Normal F1 safety tests will join the combined gate after an approved integration. The intentionally failing planted-fixture reproduction suite remains a separate, visibly red evidence run; never weaken it to make CI green.

## Shared imports

```ts
import { ScanRequestSchema } from '@labug/shared/v1';
import type { ScanRequest, EvidenceManifest } from '@labug/shared/v1';
// Trusted Node processes only; do not import Node crypto into the browser:
import { hashManifest } from '@labug/shared/node';
```

For labelled frontend development data:

```ts
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
// fixtures.fixture === true; display simulation labelling in the UI.
```

Build shared before direct imports/tests. `pnpm check` already builds before unit tests. Fixtures are data, not a running API. No mock transport or teammate feature is silently substituted for a missing component.

## Tools and dependencies

`pnpm-workspace.yaml` contains exact bootstrap and F1 pins, including TypeScript 6.0.3, Zod 4.1.13, React 19.3.1, Next 16.4.6 and Playwright 1.65.1. Rust is pinned to **1.96.1** with rustfmt, clippy and `wasm32v1-none`. `@stellar/stellar-sdk` **17.4.0** is a proposed catalog pin, verified as published and Node-compatible, not installed as a feature. Member 2 must select and pin a compatible Rust `soroban-sdk` and Stellar CLI before contract implementation. No package is published by B0.

## Documents

- [Engineering rules](AGENTS.md) and [ownership](docs/OWNERSHIP.md)
- [Architecture](docs/ARCHITECTURE.md) and [API contract](docs/API.md)
- [Evidence specification and golden vectors](docs/EVIDENCE-SPEC.md)
- [Security and execution isolation](docs/SECURITY.md)
- [Integration and proposed Soroban ABI](docs/INTEGRATION.md)
- [Member 2 handoff](docs/handoffs/MEMBER-2.md) and [Member 3 handoff](docs/handoffs/MEMBER-3.md)
- [Confirmed versus unverified hackathon requirements](docs/hackathon-rules.md)

No deployment or merge is authorized by this repository setup. All scanning, patch execution and Stellar transactions require the appropriate implemented controls and human-authorized phase.
