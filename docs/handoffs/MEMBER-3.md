# Member 3 — Engine, API and CLI handoff

Status: proposed shared interface review required. B0 contains no agent, server, CLI, SQLite database or execution container implementation.

## Starting point

Starting branch: **`chore/bootstrap`**. Verified implementation anchor: **`40114750c7759c52e45145374e355dc56bef66d4`**. This snapshot contains the complete shared implementation, quality gates and foundational documentation. A later documentation-only commit pins these handoffs to that immutable snapshot. Use this latest handoff from `origin/chore/bootstrap` before creating your working branch. Proposed assigned feature branch: `feat/engine`; inspect an existing branch rather than replacing it.

```sh
git clone --branch chore/bootstrap https://github.com/jotel-dev/labug.git
cd labug
git fetch origin
git switch -c feat/engine 40114750c7759c52e45145374e355dc56bef66d4
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
```

## Ownership and tools

Own `packages/core/`, `apps/api/`, `apps/cli/`, `infra/`, `tests/integration/`, `docs/engine/`. Manifests only are present in the four Node workspaces; infra has a requirements README. Implement your own `src/`, local `test/` or `tests/`, build/typecheck/lint/test scripts and real integration suite. Coordinate all root/shared, Member 1 and Member 2 changes rather than editing their implementations directly.

Node 24.15.0, pnpm 12.16.1, TypeScript 6.0.3; proposed Playwright catalog pin 1.65.1. Verify and propose exact Fastify, Claude SDK, Commander, SQLite and container-image/tool pins through the lead. Docker/restricted execution is required before untrusted code runs. Claude credentials stay in trusted backend configuration, not prompts, browsers, generated scripts or test artifacts. Missing Docker/model credentials block affected live operations, not interface/unit work.

Read `AGENTS.md` and all shared docs before implementation. A worktree is not an execution sandbox.

## Shared imports and fixtures

```ts
import {
  ScanRequestSchema,
  ScanEventSchema,
  BugReportSchema,
  EvidenceManifestSchema,
  AttestableManifestSchema,
  canTransition,
} from '@labug/shared/v1';
import type {
  LabugApiClient,
  StellarRegistryReader,
  StellarAttestor,
} from '@labug/shared/v1';
import { hashManifest } from '@labug/shared/node';
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
```

Fixtures are explicitly simulated generic examples, never a successful scanner or genuine chain proof. Use them for validated API/UI contract tests. Missing live components return the documented unavailable/degraded results. Do not send shared test fixtures, the F1 inventory, any frontend handoff or the prewritten multi-bug oracle to the runtime planner.

## Responsibilities and acceptance criteria

1. Review wire fields, state transitions, polling/event sequence/idempotency semantics, fix-event correlation and resource bounds. Coordinate any additions/version changes before implementing API consumers.
2. Implement Fastify endpoints and SQLite persistence according to `docs/API.md`, including authenticated ownership, exact authorized scope, fresh expiry, request limits, atomic idempotency and ordered persistent events. Health must report actual component readiness.
3. Implement real Playwright exploration and behavior-based discovery. Findings are suspected until an immutable reproduction has a real assertion failure; compiler/runner/network errors do not confirm a bug. A model stating that a bug exists is not evidence.
4. Before any untrusted execution, implement restricted containers, network/redirect/DNS policy, allowlisted command templates and real path validation, secret redaction, external CPU/memory/time/retry limits and escape/limit tests. No host execution of untrusted repositories or generated scripts.
5. Generate patches only in isolated authorized target checkouts. Verify unchanged reproduction bytes across fail → patched pass/regressions → removed fail → restored pass. Do not modify the original F1 checkout or commit to another owner's source branch automatically.
6. Implement Git bisect and bounded seeded fuzzing. Pin the PRNG and case schedule in the recorded agent build and hashed fuzz output. Report inconclusive/not-run/error states honestly. Such states cannot become complete attestable evidence.
7. Collect real artifact bytes, preserve digest-addressed test sources, construct canonical manifests, compute hashes and call injected trusted Stellar boundaries. Classify evidence from trusted runner/adapter provenance, never model input. Keep signer keys outside your execution environment.
8. Implement Commander CLI operations (`init`, `scan`, `fix`, `verify`) against the same engine/API and schemas. Independently recompute evidence/signatures/registry comparisons for verification; keep integrity, replay and correctness separate.
9. Leave all merges and deployments to explicit human approval. No automatic production deployment or service payment functionality.

## Controlled target and F1 coordination

F1 HEAD is `4a79f6e73b3ad3e640a473f3223c2fac4442410d`. Its known-good baseline and three introducing commits remain intact on `feat/frontend`. Member 1 can run the separate demo checkout at exactly `http://127.0.0.1:3001`; permit only that exact per-run local exception. Do not mount the whole frontend checkout, its docs or oracle into the planner. Later fixing may use `apps/demo` source and the engine's own immutable reproduction, after independent discovery.

The current demo has no live chain capability and is clearly simulated. Keep simulated runs labelled; they cannot be attested as real evidence. The real failed-testnet mismatch requires verified Member 2 helpers and a reviewed gated payment flow. The frontend need not be merged to develop your API/engine contracts.

## Checks

```sh
pnpm --filter @labug/core lint
pnpm --filter @labug/core typecheck
pnpm --filter @labug/core build
pnpm --filter @labug/core test
# Add corresponding real scripts/tests to API and CLI, then:
pnpm test:integration
pnpm check
```

The feature package commands are acceptance commands after implementation; they do not exist as fake passing scripts now. Integration tests currently exit 2 as unavailable. Root gates become mandatory as source appears and fail if required scripts/test files are absent. Use labelled model/SDK doubles for unit tests and report them as such; genuine browser/model/chain acceptance needs actual observations.

## Dependencies and blockers

Shared contracts need Members 2/3 review. No model credentials, restricted image, live engine, database, signer or deployed contract is supplied by B0. F1 is separate and uses simulation. You can implement/test interfaces, persistence and policy with controlled fixtures independently; live exploration/execution requires verified isolation and authorized target availability. Chain attestation remains unavailable until Member 2's reviewed implementation, verified accounts and human-approved deployment exist.
