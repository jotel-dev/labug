# Unified CLI and web workspace integration

Owner: Member 1. Branch: `feat/cli-dashboard-integration`, starting from merged main `98946e1aadffb463b194b70ba778be904081223f`. The user authorized this focused integration after the frontend freeze. No redesign, remote-execution changes, Stellar changes, merge or npm publication is authorized here.

## Installation and verified commands

**npm publication is pending.** The actual current workspace manifest is `apps/cli/package.json`: name `@labug/cli`, version `0.1.0`, `private: true`, binary `labug`. The frontend's `npm install -D @labug/cli` is explicitly a publication preview using this workspace identifier, not an assertion of an available public package. Member 3 must confirm the public package identity and publication before anyone uses registry installation. Do not install an unrelated package named `labug` or change package privacy/publish settings in this phase.

Until publication, use the repository workspace with pinned Node 24.15.0 and pnpm 12.16.1:

```sh
git clone https://github.com/jotel-dev/labug.git
cd labug
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
node apps/cli/dist/bin.js --help
node apps/cli/dist/bin.js init
```

On PowerShell use `pnpm.cmd` if necessary. `init` creates a secret-free template in the current directory and refuses an existing file unless explicitly passed `--force`. The current CLI does not automatically load that template into `scan`; flags are required. From another project directory, use the absolute path to this checkout's `apps/cli/dist/bin.js`.

The actual scan and verification syntax, inspected from source and checked with the built CLI help, is:

```sh
node apps/cli/dist/bin.js scan --target <authorized-url> --repo <https-repository-url> --commit <40-hex-commit> --actor <owner-id> --confirm
node apps/cli/dist/bin.js verify <testnet-transaction-hash>
node apps/cli/dist/bin.js verify <proof-id> --proof
```

Replace placeholders; these are command references, not authorization to execute a real target. `--local-demo` grants only the exact `http://127.0.0.1:3001` exception, subject to server authorization. Do not submit a real scan until restricted browser/execution isolation and server admission have been verified. The frontend scan/fix guard remains blocked. No scan, signing or ledger operation is executed while testing help/init or copying commands.

Keep the actual `LABUG_API_TOKEN` only in the trusted CLI environment; do not put it in command-line arguments, generated config, browser settings, URLs or Git. `LABUG_API_URL` configures the CLI backend, defaulting to `http://127.0.0.1:3002`. The frontend's same-origin `/api` bridge must delegate to that **same API instance**, configured privately with the corresponding owner bearer token. Browser owner login is separate; its password must not be the backend token. See [the local auth guide](F4-LIVE-STARTUP.md) and [actual CLI documentation](../engine/CLI.md).

Official tooling references: [pnpm installation](https://pnpm.io/installation/) and [npm's private package setting](https://github.com/npm/cli/blob/latest/docs/lib/content/configuring-npm/package-json.md). No new dependency/version or publication setting is introduced.

## Persistent history contract — awaiting Member 3

[Coordination issue #7](https://github.com/jotel-dev/labug/issues/7) records the scoped request. The lead explicitly assigned Member 3 to implement or approve the API/SQLite/CLI changes. No competing endpoint, unapproved wire model or duplicate backend is created by the frontend.

Current limitations verified in main:

- `LabugApiClient` has nine operations, no scan listing. The dashboard's API history is a browser-process map; it is not persistent CLI/Web history.
- SQLite persists jobs/events/bugs/proofs, but defaults to `:memory:` unless the backend owner configures `LABUG_DATABASE_PATH` to an approved private file such as `.labug-data/labug.sqlite`. A browser cache cannot substitute for that database.
- Existing jobs have no client-origin metadata. Never label an unknown/legacy source as CLI or Web by guessing.
- CLI output includes the scan ID, but no dashboard URL. Existing `/scans/<scanId>?mode=api` detail pages already consume the same owner-authorized job and cursor events; no second scan-details interface is needed.
- Proof IDs discovered only in a browser session are not an authoritative evidence index. The list contract must provide authorized persisted proof linkage and honest unavailable states.

Member 3's requested contract includes bounded owner-scoped listing with stable pagination, project display name, persisted declared client source, counts and evidence IDs. Source labels are display metadata, not authority. Existing ID routes must continue denying another owner's records even if IDs are guessed. The CLI should emit a configured trusted dashboard URL after successful submission, without embedding tokens; query names and JSON shape require agreement first.

Server admission must reject direct CLI submissions when production browser/execution isolation is unavailable, rather than relying only on the frontend mutation block. Member 3 owns that policy and its compatibility with PR #6's remote-execution work. This branch will not alter that workflow or assume that Docker availability proves the browser topology.

## Verification plan

Before isolation is ready, use explicitly labelled controlled data and injected test execution against the actual Fastify API and a file-backed SQLite database. Require CLI submission, one persisted scan ID visible in the existing dashboard, refresh and database restart persistence, two-owner access denial, cursor updates and identical bug/proof/evidence identities. Controlled tests must not be presented as genuine AI discovery or a registered Stellar proof.

After the owner handoffs and execution authorization are ready, run the genuine CLI-to-dashboard journey against the approved isolated target. Keep credentials and signing outside browser/model contexts. Run the complete available quality gates without weakening tests. Do not merge, publish, deploy or broadcast transactions without explicit human approval.
