# Labug Fastify API Integration Guide

## Startup

```sh
pnpm --filter @labug/api build
LABUG_API_HOST=127.0.0.1 \
LABUG_API_PORT=3002 \
LABUG_DATABASE_PATH=./.labug-data/labug.sqlite \
LABUG_CORS_ORIGINS=http://127.0.0.1:3000 \
LABUG_ALLOW_LOCAL_DEMO=true \
LABUG_ALLOWED_ORIGINS=http://127.0.0.1:3001 \
LABUG_API_TOKENS='{"replace-with-random-token-16chars":"member-1"}' \
pnpm --filter @labug/api start
```

Local base URL: `http://127.0.0.1:3002`

## Implemented Endpoints (`docs/API.md` v1)

- `GET /api/health` — Returns `200` when `engine`, `browser`, and `stellar` are `ready`; `503` with `status: "degraded"` otherwise.
- `POST /api/scans` — Requires `Authorization: Bearer <token>`, `Idempotency-Key`, and `ScanRequest`. Returns `202 ScanJob` + `Location: /api/scans/:scanId`.
- `GET /api/scans/:scanId` — Owner-scoped `ScanJob`.
- `GET /api/scans/:scanId/events?after=0` — Cursor-polled contiguous `ScanEventsResponse` (up to 200 items, `nextAfter`, `terminal`). Returns `409` on out-of-range cursors.
- `GET /api/scans/:scanId/bugs` — Up to 200 distinct `BugReport` items.
- `GET /api/bugs/:bugId` — Owner-scoped `BugReport`.
- `POST /api/bugs/:bugId/fix` — Confirmed bugs only; validates `baseCommit` and `reproductionTestSha256`, enforces one active fix job per scan, requires `Idempotency-Key`, returns `202 FixJob`.
- `GET /api/proofs/:proofId` — Owner-scoped `ProofBundle` after manifest SHA-256 recomputation.
- `GET /api/verify/:txHash` — Independent verification via `verifyProofBundle` and injected `StellarRegistryReader`.

## Typed Client

`@labug/api` exports `HttpLabugApiClient` implementing `@labug/shared/v1` `LabugApiClient` with strict Zod validation on every response.
