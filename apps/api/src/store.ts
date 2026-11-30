import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  BugReportSchema,
  canTransition,
  FixJobSchema,
  ProofBundleSchema,
  RepairOrderSchema,
  ScanEventSchema,
  ScanJobSchema,
  SCHEMA_VERSION,
  type BugReport,
  type FixJob,
  type ProofBundle,
  type RepairOrder,
  type ScanEvent,
  type ScanJob,
  type ScanStatus,
} from '@labug/shared/v1';
import { EngineError, nowTimestamp, type ErrorDetail } from '@labug/core';

export interface IdempotencyRecord {
  readonly requestDigest: string;
  readonly statusCode: number;
  readonly responseJson: string;
}

/** Transactional SQLite persistence for scans, ordered events, bugs, fix jobs, proofs, and idempotency keys. */
export class LabugSqliteStore {
  readonly #db: DatabaseSync;

  constructor(databasePath: string) {
    if (databasePath !== ':memory:') {
      mkdirSync(dirname(databasePath), { recursive: true });
    }
    this.#db = new DatabaseSync(databasePath);
    this.#db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS scans (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        status TEXT NOT NULL,
        phase TEXT NOT NULL,
        created_at TEXT NOT NULL,
        started_at TEXT,
        finished_at TEXT,
        bug_count INTEGER NOT NULL,
        confirmed_bug_count INTEGER NOT NULL,
        request_json TEXT NOT NULL,
        error_json TEXT
      );

      CREATE TABLE IF NOT EXISTS scan_events (
        scan_id TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        occurred_at TEXT NOT NULL,
        type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        PRIMARY KEY (scan_id, sequence),
        FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS bugs (
        id TEXT PRIMARY KEY,
        scan_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        status TEXT NOT NULL,
        report_json TEXT NOT NULL,
        FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS fix_jobs (
        id TEXT PRIMARY KEY,
        scan_id TEXT NOT NULL,
        bug_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        started_at TEXT,
        finished_at TEXT,
        error_json TEXT,
        FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE,
        FOREIGN KEY (bug_id) REFERENCES bugs(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS proofs (
        proof_id TEXT PRIMARY KEY,
        scan_id TEXT NOT NULL,
        bug_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        tx_hash TEXT,
        bundle_json TEXT NOT NULL,
        FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS idempotency_keys (
        actor_id TEXT NOT NULL,
        route TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        request_digest TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        response_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (actor_id, route, idempotency_key)
      );

      CREATE TABLE IF NOT EXISTS repair_orders (
        id TEXT PRIMARY KEY,
        scan_id TEXT NOT NULL,
        bug_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        order_json TEXT NOT NULL,
        FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE,
        FOREIGN KEY (bug_id) REFERENCES bugs(id) ON DELETE CASCADE
      );
    `);
  }

  close(): void {
    this.#db.close();
  }

  #rowToScanJob(row: Record<string, unknown>): ScanJob {
    return ScanJobSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id: row['id'],
      request: JSON.parse(String(row['request_json'])),
      status: row['status'],
      createdAt: row['created_at'],
      startedAt: row['started_at'] ?? null,
      finishedAt: row['finished_at'] ?? null,
      error: row['error_json'] ? JSON.parse(String(row['error_json'])) : null,
      phase: row['phase'],
      bugCount: Number(row['bug_count']),
      confirmedBugCount: Number(row['confirmed_bug_count']),
    });
  }

  #rowToFixJob(row: Record<string, unknown>): FixJob {
    return FixJobSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id: row['id'],
      scanId: row['scan_id'],
      bugId: row['bug_id'],
      status: row['status'],
      createdAt: row['created_at'],
      startedAt: row['started_at'] ?? null,
      finishedAt: row['finished_at'] ?? null,
      error: row['error_json'] ? JSON.parse(String(row['error_json'])) : null,
    });
  }

  #appendEventInTx(
    scanId: string,
    type: ScanEvent['type'],
    data: ScanEvent['data'],
    occurredAt: string,
  ): ScanEvent {
    const seqRow = this.#db
      .prepare(
        'SELECT COALESCE(MAX(sequence), 0) AS max_seq FROM scan_events WHERE scan_id = ?',
      )
      .get(scanId) as { max_seq?: number } | undefined;
    const sequence = Number(seqRow?.max_seq ?? 0) + 1;
    const event = ScanEventSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      scanId,
      sequence,
      occurredAt,
      type,
      data,
    });
    this.#db
      .prepare(
        'INSERT INTO scan_events (scan_id, sequence, occurred_at, type, payload_json) VALUES (?, ?, ?, ?, ?)',
      )
      .run(
        scanId,
        sequence,
        event.occurredAt,
        event.type,
        JSON.stringify(event),
      );
    return event;
  }

  getIdempotency(
    actorId: string,
    route: string,
    idempotencyKey: string,
  ): IdempotencyRecord | null {
    const row = this.#db
      .prepare(
        'SELECT request_digest, status_code, response_json FROM idempotency_keys WHERE actor_id = ? AND route = ? AND idempotency_key = ?',
      )
      .get(actorId, route, idempotencyKey) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return {
      requestDigest: String(row['request_digest']),
      statusCode: Number(row['status_code']),
      responseJson: String(row['response_json']),
    };
  }

  createScanWithIdempotency(params: {
    readonly job: ScanJob;
    readonly actorId: string;
    readonly route: string;
    readonly idempotencyKey: string;
    readonly requestDigest: string;
  }): ScanJob {
    const validated = ScanJobSchema.parse(params.job);
    const responseJson = JSON.stringify(validated);
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      this.#db
        .prepare(
          `INSERT INTO scans (id, actor_id, status, phase, created_at, started_at, finished_at, bug_count, confirmed_bug_count, request_json, error_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          validated.id,
          params.actorId,
          validated.status,
          validated.phase,
          validated.createdAt,
          validated.startedAt,
          validated.finishedAt,
          validated.bugCount,
          validated.confirmedBugCount,
          JSON.stringify(validated.request),
          validated.error ? JSON.stringify(validated.error) : null,
        );

      this.#appendEventInTx(
        validated.id,
        'scan.status',
        { previous: null, status: 'queued', error: null },
        validated.createdAt,
      );
      this.#appendEventInTx(
        validated.id,
        'phase.changed',
        { phase: 'authorization' },
        validated.createdAt,
      );

      this.#db
        .prepare(
          `INSERT INTO idempotency_keys (actor_id, route, idempotency_key, request_digest, status_code, response_json, created_at)
           VALUES (?, ?, ?, ?, 202, ?, ?)`,
        )
        .run(
          params.actorId,
          params.route,
          params.idempotencyKey,
          params.requestDigest,
          responseJson,
          validated.createdAt,
        );

      this.#db.exec('COMMIT');
      return validated;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  getScan(scanId: string, actorId: string): ScanJob | null {
    const row = this.#db
      .prepare('SELECT * FROM scans WHERE id = ? AND actor_id = ?')
      .get(scanId, actorId) as Record<string, unknown> | undefined;
    return row ? this.#rowToScanJob(row) : null;
  }

  listScans(actorId: string, limit = 25): ScanJob[] {
    const bounded = Math.max(1, Math.min(100, Math.trunc(limit)));
    const rows = this.#db
      .prepare(
        'SELECT * FROM scans WHERE actor_id = ? ORDER BY created_at DESC LIMIT ?',
      )
      .all(actorId, bounded) as Record<string, unknown>[];
    return rows.map((row) => this.#rowToScanJob(row));
  }

  scanExists(scanId: string): boolean {
    const row = this.#db
      .prepare('SELECT id FROM scans WHERE id = ?')
      .get(scanId);
    return Boolean(row);
  }

  transitionScan(
    scanId: string,
    nextStatus: ScanStatus,
    error: ErrorDetail | null = null,
  ): ScanJob {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.#db
        .prepare('SELECT * FROM scans WHERE id = ?')
        .get(scanId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new EngineError('NOT_FOUND', `Unknown scan ${scanId}`);
      }
      const current = this.#rowToScanJob(row);
      if (!canTransition(current.status, nextStatus)) {
        throw new EngineError(
          'STATE_CONFLICT',
          `Illegal scan transition ${current.status} -> ${nextStatus}`,
        );
      }
      const stamp = nowTimestamp();
      const updated = ScanJobSchema.parse({
        ...current,
        status: nextStatus,
        startedAt:
          nextStatus === 'running'
            ? (current.startedAt ?? stamp)
            : current.startedAt,
        finishedAt: ['completed', 'failed', 'cancelled'].includes(nextStatus)
          ? stamp
          : null,
        error: nextStatus === 'failed' ? error : null,
      });

      this.#db
        .prepare(
          'UPDATE scans SET status = ?, started_at = ?, finished_at = ?, error_json = ? WHERE id = ?',
        )
        .run(
          updated.status,
          updated.startedAt,
          updated.finishedAt,
          updated.error ? JSON.stringify(updated.error) : null,
          scanId,
        );

      this.#appendEventInTx(
        scanId,
        'scan.status',
        { previous: current.status, status: nextStatus, error: updated.error },
        stamp,
      );
      this.#db.exec('COMMIT');
      return updated;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  setScanPhase(scanId: string, phase: ScanJob['phase']): ScanJob {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.#db
        .prepare('SELECT * FROM scans WHERE id = ?')
        .get(scanId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new EngineError('NOT_FOUND', `Unknown scan ${scanId}`);
      }
      const current = this.#rowToScanJob(row);
      const updated = ScanJobSchema.parse({ ...current, phase });
      this.#db
        .prepare('UPDATE scans SET phase = ? WHERE id = ?')
        .run(phase, scanId);
      this.#appendEventInTx(scanId, 'phase.changed', { phase }, nowTimestamp());
      this.#db.exec('COMMIT');
      return updated;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  appendLog(
    scanId: string,
    level: 'info' | 'warning' | 'error',
    message: string,
  ): void {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      this.#appendEventInTx(
        scanId,
        'log',
        { level, message: message.slice(0, 2000) || 'Log' },
        nowTimestamp(),
      );
      this.#db.exec('COMMIT');
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  upsertBug(actorId: string, report: BugReport): BugReport {
    const validated = BugReportSchema.parse(report);
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.#db
        .prepare('SELECT id FROM bugs WHERE id = ?')
        .get(validated.id);
      if (existing) {
        this.#db
          .prepare('UPDATE bugs SET status = ?, report_json = ? WHERE id = ?')
          .run(validated.status, JSON.stringify(validated), validated.id);
      } else {
        this.#db
          .prepare(
            'INSERT INTO bugs (id, scan_id, actor_id, status, report_json) VALUES (?, ?, ?, ?, ?)',
          )
          .run(
            validated.id,
            validated.scanId,
            actorId,
            validated.status,
            JSON.stringify(validated),
          );
      }
      const counts = this.#db
        .prepare(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed
           FROM bugs WHERE scan_id = ?`,
        )
        .get(validated.scanId) as { total: number; confirmed: number | null };

      this.#db
        .prepare(
          'UPDATE scans SET bug_count = ?, confirmed_bug_count = ? WHERE id = ?',
        )
        .run(
          Number(counts.total),
          Number(counts.confirmed ?? 0),
          validated.scanId,
        );

      this.#appendEventInTx(
        validated.scanId,
        'bug.reported',
        { bugId: validated.id, status: validated.status },
        nowTimestamp(),
      );

      this.#db.exec('COMMIT');
      return validated;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  listBugs(scanId: string, actorId: string): BugReport[] {
    const rows = this.#db
      .prepare(
        'SELECT report_json FROM bugs WHERE scan_id = ? AND actor_id = ? ORDER BY rowid ASC LIMIT 200',
      )
      .all(scanId, actorId) as Array<{ report_json: string }>;
    return rows.map((row) =>
      BugReportSchema.parse(JSON.parse(row.report_json)),
    );
  }

  getBug(bugId: string, actorId: string): BugReport | null {
    const row = this.#db
      .prepare('SELECT report_json FROM bugs WHERE id = ? AND actor_id = ?')
      .get(bugId, actorId) as { report_json: string } | undefined;
    return row ? BugReportSchema.parse(JSON.parse(row.report_json)) : null;
  }

  getEventsAfter(
    scanId: string,
    actorId: string,
    after: number,
    limit = 200,
  ): {
    readonly items: ScanEvent[];
    readonly nextAfter: number;
    readonly terminal: boolean;
  } {
    const scan = this.getScan(scanId, actorId);
    if (!scan) {
      throw new EngineError('NOT_FOUND', `Scan ${scanId} not found`);
    }
    const stats = this.#db
      .prepare(
        'SELECT COALESCE(MIN(sequence), 0) AS min_seq, COALESCE(MAX(sequence), 0) AS max_seq FROM scan_events WHERE scan_id = ?',
      )
      .get(scanId) as { min_seq: number; max_seq: number };

    const maxSeq = Number(stats.max_seq);
    if (after > maxSeq) {
      throw new EngineError(
        'STATE_CONFLICT',
        'Requested event cursor is beyond retained history',
      );
    }
    if (Number(stats.min_seq) > 1 && after < Number(stats.min_seq) - 1) {
      throw new EngineError(
        'STATE_CONFLICT',
        'Requested event cursor falls before retained event history',
      );
    }

    const rows = this.#db
      .prepare(
        'SELECT payload_json FROM scan_events WHERE scan_id = ? AND sequence > ? ORDER BY sequence ASC LIMIT ?',
      )
      .all(scanId, after, Math.min(limit, 200)) as Array<{
      payload_json: string;
    }>;

    const items = rows.map((row) =>
      ScanEventSchema.parse(JSON.parse(row.payload_json)),
    );
    const nextAfter = items.at(-1)?.sequence ?? after;

    const activeFixes = this.#db
      .prepare(
        "SELECT COUNT(*) AS active FROM fix_jobs WHERE scan_id = ? AND status IN ('queued', 'running')",
      )
      .get(scanId) as { active: number };

    const scanTerminal = ['completed', 'failed', 'cancelled'].includes(
      scan.status,
    );
    const terminal = scanTerminal && Number(activeFixes.active) === 0;

    return { items, nextAfter, terminal };
  }

  createFixJobWithIdempotency(params: {
    readonly fixJob: FixJob;
    readonly actorId: string;
    readonly route: string;
    readonly idempotencyKey: string;
    readonly requestDigest: string;
  }): FixJob {
    const validated = FixJobSchema.parse(params.fixJob);
    const responseJson = JSON.stringify(validated);
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const active = this.#db
        .prepare(
          "SELECT id FROM fix_jobs WHERE scan_id = ? AND status IN ('queued', 'running') LIMIT 1",
        )
        .get(validated.scanId);
      if (active) {
        throw new EngineError(
          'STATE_CONFLICT',
          'Another fix job is already active for this scan',
        );
      }

      this.#db
        .prepare(
          `INSERT INTO fix_jobs (id, scan_id, bug_id, actor_id, status, created_at, started_at, finished_at, error_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          validated.id,
          validated.scanId,
          validated.bugId,
          params.actorId,
          validated.status,
          validated.createdAt,
          validated.startedAt,
          validated.finishedAt,
          validated.error ? JSON.stringify(validated.error) : null,
        );

      this.#appendEventInTx(
        validated.scanId,
        'fix.status',
        { fixId: validated.id, status: validated.status },
        validated.createdAt,
      );

      this.#db
        .prepare(
          `INSERT INTO idempotency_keys (actor_id, route, idempotency_key, request_digest, status_code, response_json, created_at)
           VALUES (?, ?, ?, ?, 202, ?, ?)`,
        )
        .run(
          params.actorId,
          params.route,
          params.idempotencyKey,
          params.requestDigest,
          responseJson,
          validated.createdAt,
        );

      this.#db.exec('COMMIT');
      return validated;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  transitionFixJob(
    fixId: string,
    nextStatus: ScanStatus,
    error: ErrorDetail | null = null,
  ): FixJob {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.#db
        .prepare('SELECT * FROM fix_jobs WHERE id = ?')
        .get(fixId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new EngineError('NOT_FOUND', `Unknown fix job ${fixId}`);
      }
      const current = this.#rowToFixJob(row);
      if (!canTransition(current.status, nextStatus)) {
        throw new EngineError(
          'STATE_CONFLICT',
          `Illegal fix transition ${current.status} -> ${nextStatus}`,
        );
      }
      const stamp = nowTimestamp();
      const updated = FixJobSchema.parse({
        ...current,
        status: nextStatus,
        startedAt:
          nextStatus === 'running'
            ? (current.startedAt ?? stamp)
            : current.startedAt,
        finishedAt: ['completed', 'failed', 'cancelled'].includes(nextStatus)
          ? stamp
          : null,
        error: nextStatus === 'failed' ? error : null,
      });

      this.#db
        .prepare(
          'UPDATE fix_jobs SET status = ?, started_at = ?, finished_at = ?, error_json = ? WHERE id = ?',
        )
        .run(
          updated.status,
          updated.startedAt,
          updated.finishedAt,
          updated.error ? JSON.stringify(updated.error) : null,
          fixId,
        );

      this.#appendEventInTx(
        updated.scanId,
        'fix.status',
        { fixId: updated.id, status: updated.status },
        stamp,
      );
      this.#db.exec('COMMIT');
      return updated;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  saveProof(actorId: string, bundle: ProofBundle): ProofBundle {
    const validated = ProofBundleSchema.parse(bundle);
    const txHash =
      validated.receipt.kind === 'stellar-testnet'
        ? validated.receipt.transactionHash
        : null;
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      this.#db
        .prepare(
          `INSERT OR REPLACE INTO proofs (proof_id, scan_id, bug_id, actor_id, tx_hash, bundle_json)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          validated.receipt.proofId,
          validated.manifest.scanId,
          validated.manifest.bugId,
          actorId,
          txHash,
          JSON.stringify(validated),
        );
      this.#appendEventInTx(
        validated.manifest.scanId,
        'proof.ready',
        { proofId: validated.receipt.proofId },
        nowTimestamp(),
      );
      this.#db.exec('COMMIT');
      return validated;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  getProof(proofId: string, actorId: string): ProofBundle | null {
    const row = this.#db
      .prepare(
        'SELECT bundle_json FROM proofs WHERE proof_id = ? AND actor_id = ?',
      )
      .get(proofId, actorId) as { bundle_json: string } | undefined;
    return row ? ProofBundleSchema.parse(JSON.parse(row.bundle_json)) : null;
  }

  getProofByTxHash(txHash: string): ProofBundle | null {
    const row = this.#db
      .prepare('SELECT bundle_json FROM proofs WHERE tx_hash = ?')
      .get(txHash) as { bundle_json: string } | undefined;
    return row ? ProofBundleSchema.parse(JSON.parse(row.bundle_json)) : null;
  }

  createRepairOrder(order: RepairOrder): RepairOrder {
    const validated = RepairOrderSchema.parse(order);
    this.#db
      .prepare(
        'INSERT INTO repair_orders (id, scan_id, bug_id, actor_id, created_at, order_json) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        validated.id,
        validated.scanId,
        validated.bugId,
        validated.actorId,
        validated.createdAt,
        JSON.stringify(validated),
      );
    return validated;
  }

  getRepairOrder(orderId: string, actorId: string): RepairOrder | null {
    const row = this.#db
      .prepare(
        'SELECT order_json FROM repair_orders WHERE id = ? AND actor_id = ?',
      )
      .get(orderId, actorId) as { order_json: string } | undefined;
    return row ? RepairOrderSchema.parse(JSON.parse(row.order_json)) : null;
  }

  getFundedOrderForBug(bugId: string, actorId: string): RepairOrder | null {
    const rows = this.#db
      .prepare(
        'SELECT order_json FROM repair_orders WHERE bug_id = ? AND actor_id = ? ORDER BY created_at DESC',
      )
      .all(bugId, actorId) as { order_json: string }[];
    for (const row of rows) {
      const order = RepairOrderSchema.parse(JSON.parse(row.order_json));
      if (order.status === 'funded') {
        return order;
      }
    }
    return null;
  }

  listRepairOrders(actorId: string, limit = 25): RepairOrder[] {
    const bounded = Math.max(1, Math.min(100, Math.trunc(limit)));
    const rows = this.#db
      .prepare(
        'SELECT order_json FROM repair_orders WHERE actor_id = ? ORDER BY created_at DESC LIMIT ?',
      )
      .all(actorId, bounded) as { order_json: string }[];
    return rows.map((row) =>
      RepairOrderSchema.parse(JSON.parse(row.order_json)),
    );
  }

  updateRepairOrder(order: RepairOrder): RepairOrder {
    const validated = RepairOrderSchema.parse(order);
    const result = this.#db
      .prepare(
        'UPDATE repair_orders SET order_json = ? WHERE id = ? AND actor_id = ?',
      )
      .run(JSON.stringify(validated), validated.id, validated.actorId);
    if (result.changes === 0) {
      throw new EngineError(
        'NOT_FOUND',
        `Unknown repair order ${validated.id}`,
      );
    }
    return validated;
  }
}
