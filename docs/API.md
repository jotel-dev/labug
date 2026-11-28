# Proposed API v1

Status: **proposed**, pending Members 2 and 3 review. Wire version: `1.0.0-proposed.1`. Authoritative runtime definitions are `packages/shared/src/schemas/`; the inferred names below are exported by `@labug/shared/v1`. This is a specification, not an implemented Fastify server.

## Common rules

- Prefix `/api`; JSON uses UTF-8 and `application/json`. Every documented response body carries `schemaVersion`.
- Require authenticated, owner-scoped access to scan/bug/proof artifacts and all mutations. Public verification may return a consented integrity summary, never private logs, source, credentials or evidence URLs. Authentication middleware is Member 3 work; `authorization.confirmed` is not authentication.
- Normal JSON request limit: 64 KiB. Canonical manifest limit: 256 KiB; evidence artifact budget is separately bounded by the scan limits. Do not accept arbitrary artifact-fetch URLs.
- Reject unknown fields and unsupported schema versions. Path IDs use the exported ID/hash schemas. Timestamps are UTC ISO strings with exactly three fractional digits. Hashes and commits are lowercase hex without `0x`.
- POSTs require an `Idempotency-Key` of 1–128 safe ASCII characters, scoped to the authenticated principal and route. Persist the key and canonical request digest atomically with the job. Same key/body returns the same job; different body returns 409 `IDEMPOTENCY_CONFLICT`.
- Set `Cache-Control: no-store` for private job/evidence responses. No raw RPC errors, stack traces or submitted secrets in error payloads.

## Endpoints

| Endpoint                                | Request                         | Successful response                                            | Semantics                                                                                                                                                                                                                                                                                  |
| --------------------------------------- | ------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/scans`                       | `ScanRequest`                   | 202 `ScanJob`; `Location: /api/scans/:scanId`                  | Validate authentication, authorization, exact target scope, fresh expiry, pinned repo commit and resource budget before queuing. Missing engine returns 503; do not synthesize a running job.                                                                                              |
| `GET /api/scans/:scanId`                | `ScanIdSchema` path             | 200 `ScanJob`                                                  | Owner-scoped snapshot including request, phase, state, timestamps, bug counts and redacted error.                                                                                                                                                                                          |
| `GET /api/scans/:scanId/events?after=0` | Nonnegative safe-integer cursor | 200 `ScanEventsResponse`                                       | Cursor-poll JSON, at most 200 events. No SSE contract is implied by v1. Empty page is valid; unknown scan is 404.                                                                                                                                                                          |
| `GET /api/scans/:scanId/bugs`           | Scan ID                         | 200 `BugListResponse`                                          | Up to 200 distinct reports belonging to that scan. Suspected and confirmed reports are different union branches.                                                                                                                                                                           |
| `GET /api/bugs/:bugId`                  | Bug ID                          | 200 `BugReport`                                                | Confirmation requires a stored immutable test and baseline assertion failure, not a model assertion.                                                                                                                                                                                       |
| `POST /api/bugs/:bugId/fix`             | `FixRequest`                    | 202 `FixJob`                                                   | Confirmed bugs only. Verify supplied base commit and reproduction digest against stored evidence. Stale, suspected, active duplicate or incompatible states return 409. Queue isolated patch work; never merge/deploy.                                                                     |
| `GET /api/proofs/:proofId`              | 64-character SHA-256 proof ID   | 200 `ProofBundle`                                              | Owner-authorized manifest, detached signature (or null) and receipt. Recompute manifest hash and validate cross-field identities before returning trusted claims.                                                                                                                          |
| `GET /api/verify/:txHash`               | 64-character transaction hash   | 200 `VerificationResult`                                       | Read actual testnet transaction/contract data and independently check evidence. Upstream unavailable returns 502/503; no invented verification result. No known record returns 404 or a documented `unverified` result if the transaction exists but no matching proof can be established. |
| `GET /api/health`                       | None                            | 200 `HealthResponse` when ready; 503 same schema when degraded | Report actual availability. B0 fixtures use degraded/unavailable, not a pretend healthy engine.                                                                                                                                                                                            |

No cancellation endpoint is introduced by B0. The state model includes cancellation for trusted scheduler/CLI orchestration and a later reviewed transport decision.

## Requests and states

`ScanRequest` contains:

- `schemaVersion`, canonical `targetUrl`, and `repository: { url, baseCommit }` (HTTPS identity and full 40-hex Git commit).
- `authorization: { confirmed: true, actorId, grantedAt, expiresAt, allowedOrigins, localDemoOrigin }`. The server must bind `actorId` to its authenticated principal and require a subset of its server-owned allowlist. Static schemas check shape/time ordering; the server must check current time and actual permission.
- `limits: { maxDurationMs, maxActions, maxRetries, memoryMiB, cpuMillis, maxFuzzCases, maxEvidenceBytes }`. Current proposed maxima: 600,000 ms wall/CPU time, 200 actions, 2 retries, 1,024 MiB, 1,000 fuzz cases and 52,428,800 artifact bytes. Server policy may be stricter; actual isolation must enforce limits.
- `seed`: exactly 16 lowercase hexadecimal characters, interpreted as unsigned 64-bit seed bytes; the PRNG algorithm is a Member 3 review decision and must be recorded before reproducible fuzz results are claimed.

`FixRequest` is `{ schemaVersion, baseCommit, reproductionTestSha256 }`. The bug ID comes from the route; these are optimistic preconditions, not authority to choose arbitrary patch paths. `FixJob` contains its ID, scan/bug IDs, state, timestamps and redacted error. Review one active fix job per scan as the v1 scheduling proposal; the scheduler must persist the fix-to-bug association so clients can resume it.

| Current state                  | Allowed next states          |
| ------------------------------ | ---------------------------- |
| queued                         | running, failed, cancelled   |
| running                        | completed, failed, cancelled |
| completed / failed / cancelled | None                         |

Queued jobs have null start/end times; running jobs have a start and null end; terminal jobs have an end. Completed jobs require a start. Failed jobs require an error; other states have null error. Fix jobs have the same lifecycle. A fresh fix job does not rewrite a completed scan's history.

## Event ordering and resumption

Every event has `schemaVersion`, `scanId`, a positive safe-integer `sequence`, UTC `occurredAt`, a `type` discriminator and typed `data`. Event types are `scan.status`, `phase.changed`, `bug.reported`, `fix.status`, `log`, and `proof.ready`; see `ScanEventSchema` for exact payloads.

Allocate contiguous, strictly increasing sequence numbers per scan in the same transaction that persists the corresponding state change. Persist before publication. Order by sequence, never by timestamps. Retries must not allocate a second event for the same transition. A client deduplicates by `(scanId, sequence)`; a repeated identifier must have identical content or is a protocol error.

For `after=N`, return only a contiguous page starting at N+1, in ascending order. `nextAfter` equals the final sequence, or N for an empty page. All items must belong to the requested scan. `terminal` is a snapshot indicating no currently active scan/fix work; a later explicit fix request can append new events and restart polling. Return 409 for a cursor beyond the retained history or a retention gap instead of silently hiding missing events. Retention and fix-event correlation require Member 3 review before transport implementation.

## Errors and status codes

`ApiError` is `{ schemaVersion, requestId, error: { code, message, retryable, details: [{ path, code }] } }`. Messages are redacted explanations; details identify schema paths/codes without echoing values. Supported codes are exported by `ErrorCodeSchema`.

| HTTP      | Code / situation                                                      |
| --------- | --------------------------------------------------------------------- |
| 400 / 422 | `INVALID_REQUEST`: malformed JSON / schema-invalid body or identifier |
| 401       | `UNAUTHENTICATED`                                                     |
| 403       | `UNAUTHORIZED_TARGET` or owner-scope denial                           |
| 404       | `NOT_FOUND`                                                           |
| 409       | `STATE_CONFLICT`, `IDEMPOTENCY_CONFLICT`                              |
| 413 / 429 | `RESOURCE_LIMIT`: payload or rate/concurrency quota                   |
| 502       | `UPSTREAM_FAILED`                                                     |
| 503       | `COMPONENT_UNAVAILABLE`                                               |
| 504       | `TIMEOUT`                                                             |
| 500       | `INTERNAL_ERROR`; never expose raw exceptions                         |

## Validated examples and independent development

All example payloads in `packages/shared/fixtures/development.fixtures.json` are **simulated fixtures**, not responses observed from an implemented API. The wrapper's `fixture: true` and description must remain visible in fixture-backed UX. Its fields are validated against each corresponding request/response schema in shared tests.

```json
{
  "schemaVersion": "1.0.0-proposed.1",
  "status": "degraded",
  "components": {
    "engine": "unavailable",
    "browser": "unavailable",
    "stellar": "unavailable"
  }
}
```

```json
{
  "schemaVersion": "1.0.0-proposed.1",
  "requestId": "fixture-request",
  "error": {
    "code": "COMPONENT_UNAVAILABLE",
    "message": "Engine implementation is not available.",
    "retryable": false,
    "details": []
  }
}
```

Member 1 can validate and display the packaged fixtures without an engine. Member 3 can test the API using `LabugApiClient` and schemas without a frontend. Member 2 can test `StellarRegistryReader`, `TrustedEvidenceSigner` and `StellarAttestor` implementations using controlled inputs without browser orchestration. No mock implementation is advertised as a live service.
