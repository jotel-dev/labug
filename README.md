# Labug

**Find it. Fix it. Prove it.** Independent testing and verification for authorized web applications, starting with Stellar apps. Evidence integrity is not software correctness.

## Deployed Stellar Testnet & Live Preview

- **Live Frontend (Vercel):** https://labug-six.vercel.app (explicitly labelled demonstration mode; no remote Fastify backend is hosted yet)
- **Stellar Testnet Contract ID:** `CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ` ([Lab Explorer](https://lab.stellar.org/r/testnet/contract/CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ))
- **Deployment Transaction:** `d2ffdf91b687b07541232821084f5089eb0fe245d180d79f5683e28a054a750d` ([Horizon Explorer](https://stellar.expert/explorer/testnet/tx/d2ffdf91b687b07541232821084f5089eb0fe245d180d79f5683e28a054a750d))
- **Source Revision & WASM SHA-256:** commit `96e2bf0`, `1e621a3787424c8601eca74f45eaa4e703d7be5dab21da26d8cfd9633cfd0697`
- **Honest Status:** Contract deployed and verified on Stellar Testnet; initial `register_agent` simulation returned `Unauthorized (#1)` and was not submitted. Full production attestation and remote backend connectivity remain pending.

## Repository status

On `feat/frontend`, F4-B reconciles the completed frontend/demo with verified main and Member 3's separately approved free-provider engine update. The Next.js product, Fastify API, SQLite store, CLI, engine phase classes and controlled integration tests are present. [Exact startup and local owner authentication](docs/frontend/F4-LIVE-STARTUP.md) keep backend credentials server-side; no browser-to-Fastify CORS is needed for the same-origin bridge. Genuine scan/fix mutations stay blocked until restricted browser execution is verified.

The known-good demo baseline `7919529f2a9205585e5d51e4f732c6d0acc2ed86`, three independent defect commits and immutable reproduction test are preserved. The payment app is still a labelled simulation; Member 2's contract/helpers/trusted signer are pending. No genuine AI, isolated target execution or testnet proof is inferred from controlled tests. Main has not received the frontend merge. See the [F4-B handoff](docs/frontend/F4-B-HANDOFF.md), [five-line submission draft](docs/frontend/SUBMISSION-README.md), [timed pitch](docs/frontend/F4-DEMO-SCRIPT.md) and [supplied organizer rules/build-window concern](docs/hackathon-rules.md).

The shared wire version is **`1.0.0-proposed.1`**. Members 2 and 3 must review it before it becomes accepted. Runtime types live in `packages/shared/src/types.ts` and are inferred from strict Zod schemas; there is no second manually maintained wire model.

## Development

Use Node **24.15.0**, pnpm **12.16.1**, and the committed lockfile. The package-manager and engine pins are enforced during installation. Use `pnpm.cmd` on Windows if PowerShell blocks the `pnpm.ps1` shim. Install pnpm using the [official installation instructions](https://pnpm.io/installation/) with the exact pinned version.

```sh
git clone --branch feat/frontend https://github.com/jotel-dev/labug.git
cd labug
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
```

Dependency lifecycle scripts are disabled. Package scripts do not install implicitly: dependency installation and its lockfile verification are explicit steps. Do not run installs that update the lockfile during ordinary verification.

| Command                                        | Behavior                                                                                                    |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                     | Builds shared exports and runs the web/demo apps. Start Fastify separately using the F4 startup guide.      |
| `pnpm build`                                   | Builds the implemented shared/core/API/CLI/web/demo workspace packages.                                     |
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

An unavailable component is not counted as a passing test. Newly implemented workspaces must provide build/typecheck/lint and real test scripts; browser source requires browser tests, and engine/API/CLI source requires integration tests. Rust source without its workspace/lockfile is an error. The combined gate now runs frontend/browser and engine integration checks. The existing live-inference smoke test skips without a configured key; do not count that as a live pass. The intentionally failing planted-fixture reproduction suite remains a separate, visibly red evidence run; never weaken it to make CI green.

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
