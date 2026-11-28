# Directory ownership

The human authorized the team lead's B0 bootstrap scope. Scaffolding is not implementation of another member's features. Coordinate any cross-owner modification explicitly; roles and current scope are not inferred from a branch name alone.

| Path                                                                  | Owner     | State and responsibility                                                                                                                               |
| --------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web/`                                                           | Member 1  | Existing on `feat/frontend` only: dashboard/design foundation, scan authorization UI and frontend deployment preparation.                              |
| `apps/demo/`                                                          | Member 1  | Existing on `feat/frontend` only: payment UI and local typed fixture adapter.                                                                          |
| `tests/browser/`                                                      | Member 1  | Existing on `feat/frontend` only: real Chromium product/safety tests and immutable planted-fixture regression oracle.                                  |
| `docs/frontend/`                                                      | Member 1  | Existing on `feat/frontend` only: design decisions, private fixture inventory and verified F1 history.                                                 |
| `contracts/`                                                          | Member 2  | README scaffold only. Proposed `contracts/Cargo.toml`, `contracts/Cargo.lock`, `contracts/labug_registry/` for registry Rust code/tests.               |
| `packages/stellar/`                                                   | Member 2  | Manifest scaffold only. Proposed `src/` and `tests/` for SDK, trusted signing boundary, transaction checks and registry readers.                       |
| `docs/stellar/`                                                       | Member 2  | Proposed: reviewed ABI, network/account procedures, contract tests and approved deployment records. No deployment record exists.                       |
| `packages/core/`                                                      | Member 3  | Manifest scaffold only. Proposed `src/` and `tests/` for exploration/discovery/reproduction/patch validation, sabotage, bisect and fuzz orchestration. |
| `apps/api/`                                                           | Member 3  | Manifest scaffold only. Proposed `src/` and `tests/` for Fastify API, persistence, authentication and jobs.                                            |
| `apps/cli/`                                                           | Member 3  | Manifest scaffold only. Proposed `src/` and `tests/` for Commander commands using the same API/engine contracts.                                       |
| `infra/`                                                              | Member 3  | README scaffold only. Restricted execution images, sandbox/network policies and resource limits must be implemented before untrusted execution.        |
| `tests/integration/`                                                  | Member 3  | Manifest scaffold only. Proposed real engine/API/CLI/integration tests. No passing placeholder test.                                                   |
| `docs/engine/`                                                        | Member 3  | Proposed: execution design, authorization policy, test runners, engine operation and diagnostics.                                                      |
| `packages/shared/`                                                    | Team lead | Implemented B0: proposed v1 types/schemas, boundary interfaces, canonical/hash helpers, labelled fixtures and shared contract tests.                   |
| `tests/fixtures/`                                                     | Team lead | Reserved proposed cross-component fixture location; no duplicate of the packaged shared vectors is created.                                            |
| `scripts/`                                                            | Team lead | Implemented repository gates and their behavioral tests.                                                                                               |
| `.github/`, root manifests/configuration, shared `docs/`, `AGENTS.md` | Team lead | Workspace/dependency/CI policy and cross-component coordination.                                                                                       |

The local `frontend/` directory, if present in the bootstrap checkout, is an ignored Git worktree containing F1. It is not a package, an application copy, a sandbox, or a directory to commit. Never use it as an implicit source for CI.

Shared fixtures are packaged at `packages/shared/fixtures/` so web, Node and Rust consumers can use the same bytes without copy/paste. The planted F1 inventory and oracle remain outside runtime planner input; shared fixtures describe generic synthetic findings and disclose no planted-bug targets.

Only the lead changes shared wire formats, root dependency pins or workspace policy. Members propose changes with tests and a compatibility explanation. `1.0.0-proposed.1` is frozen for B0 review, not asserted as accepted by absent teammates.
