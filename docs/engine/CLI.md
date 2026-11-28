# Labug Developer CLI (`@labug/cli`)

## Local Build & Execution

```sh
pnpm --filter @labug/cli build
node apps/cli/dist/bin.js --help
node apps/cli/dist/bin.js --version
```

## Commands

- `labug init [--out labug.config.json] [--force]` — Creates a secret-free configuration template.
- `labug scan --target <url> --repo <https-url> --commit <40-hex> --actor <id> --confirm [--local-demo] [--seed <16-hex>] [--wait] [--json]`
  - Requires `--confirm` explicit authorization.
  - Polls `/api/scans/:scanId/events` when `--wait` is passed.
- `labug fix <bugId> --commit <40-hex> --repro-sha256 <64-hex> [--json]`
  - Queues isolated reproduction/patch generation; never auto-merges or deploys.
- `labug verify <txHash-or-proofId> [--proof] [--json]`
  - Recomputes canonical manifest hashes, checks Ed25519 signatures, and reports Stellar verification separately from software correctness (`correctness: "not-established"`).

## Exit Codes

- `0`: Success (and `integrity-verified` for `verify`).
- `1`: Runtime/API/scan execution failure.
- `2`: Invalid arguments, schema validation error, or missing `--confirm`.
- `3`: Unavailable component (`503`) or `unverified` / `fixture-only` proof status.
