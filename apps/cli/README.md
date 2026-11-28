# @labug/cli

**Labug — Find it. Fix it. Prove it.**

CLI for explicitly authorized web application scanning, isolated bug reproduction and repair, and Stellar Testnet proof verification.

## Installation

```sh
npm install -D @labug/cli
```

## Quick Start

```sh
npx labug --help
npx labug init
LABUG_API_URL=http://127.0.0.1:3002 LABUG_API_TOKEN=<your-token> npx labug scan \
  --target http://127.0.0.1:3001 \
  --repo https://github.com/org/repo.git \
  --commit <40-hex-commit> \
  --actor <owner-id> \
  --local-demo \
  --confirm \
  --wait
npx labug verify <tx-hash>
```

## Security

- Never store `LABUG_API_TOKEN` in `labug.config.json` or command-line flags when avoidable; use environment variables.
- Explicit `--confirm` authorization is required for every scan.
