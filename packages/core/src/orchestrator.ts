import {
  BugReportSchema,
  canTransition,
  HealthResponseSchema,
  ScanEventSchema,
  ScanJobSchema,
  SCHEMA_VERSION,
  type BugReport,
  type HealthResponse,
  type PhaseSchema,
  type ScanEvent,
  type ScanJob,
  type ScanStatus,
} from '@labug/shared/v1';
import type { z } from 'zod';
import type { EngineConfig } from './config.js';
import {
  createScanId,
  EngineError,
  nowTimestamp,
  type ErrorDetail,
} from './ids.js';
import type { EngineDependencies } from './interfaces.js';
import { authorizeScanRequest, redactSecrets } from './security.js';

export type ScanPhase = z.infer<typeof PhaseSchema>;

export interface ScanEventSink {
  append(event: ScanEvent): void;
  listAfter(
    scanId: string,
    after: number,
    limit?: number,
  ): readonly ScanEvent[];
  latestSequence(scanId: string): number;
}

/** Validated in-memory scan event log enforcing strictly contiguous per-scan sequence numbers. */
export class InMemoryScanEventStore implements ScanEventSink {
  readonly #eventsByScan = new Map<string, ScanEvent[]>();

  append(rawEvent: ScanEvent): void {
    const event = ScanEventSchema.parse(rawEvent);
    const list = this.#eventsByScan.get(event.scanId) ?? [];
    const expectedSequence = list.length + 1;
    if (event.sequence !== expectedSequence) {
      throw new Error(
        `Non-contiguous event sequence for ${event.scanId}: expected ${String(expectedSequence)}, got ${String(event.sequence)}`,
      );
    }
    list.push(event);
    this.#eventsByScan.set(event.scanId, list);
  }

  listAfter(scanId: string, after: number, limit = 200): readonly ScanEvent[] {
    const list = this.#eventsByScan.get(scanId) ?? [];
    return list.slice(after, after + limit);
  }

  latestSequence(scanId: string): number {
    return this.#eventsByScan.get(scanId)?.length ?? 0;
  }
}

export interface ScanRunOutcome {
  readonly job: ScanJob;
  readonly bugs: readonly BugReport[];
  readonly events: readonly ScanEvent[];
}

/** Coordinates authorized scan creation, validated lifecycle transitions, and phase execution. */
export class ScanOrchestrator {
  readonly #config: EngineConfig;
  readonly #deps: EngineDependencies;
  readonly #events: ScanEventSink;
  readonly #jobs = new Map<string, ScanJob>();
  readonly #bugs = new Map<string, BugReport[]>();

  constructor(
    config: EngineConfig,
    deps: EngineDependencies,
    events: ScanEventSink = new InMemoryScanEventStore(),
  ) {
    this.#config = config;
    this.#deps = deps;
    this.#events = events;
  }

  #emit(
    scanId: string,
    type: ScanEvent['type'],
    data: ScanEvent['data'],
  ): ScanEvent {
    const nextSequence = this.#events.latestSequence(scanId) + 1;
    const candidate = {
      schemaVersion: SCHEMA_VERSION,
      scanId,
      sequence: nextSequence,
      occurredAt: nowTimestamp(),
      type,
      data,
    } as ScanEvent;
    const validated = ScanEventSchema.parse(candidate);
    this.#events.append(validated);
    return validated;
  }

  #saveJob(job: ScanJob): ScanJob {
    const validated = ScanJobSchema.parse(job);
    this.#jobs.set(validated.id, validated);
    return validated;
  }

  getJob(scanId: string): ScanJob | null {
    return this.#jobs.get(scanId) ?? null;
  }

  getBugs(scanId: string): readonly BugReport[] {
    return this.#bugs.get(scanId) ?? [];
  }

  getEventsAfter(
    scanId: string,
    after: number,
    limit = 200,
  ): readonly ScanEvent[] {
    return this.#events.listAfter(scanId, after, limit);
  }

  /** Create and authorize a queued scan job without starting untrusted work yet. */
  async createScan(
    rawRequest: unknown,
    authenticatedActorId: string,
    nowMs: number = Date.now(),
  ): Promise<ScanJob> {
    const auth = await authorizeScanRequest(
      rawRequest,
      authenticatedActorId,
      {
        allowedOrigins: this.#config.allowedOrigins,
        allowLocalDemoOrigin: this.#config.allowLocalDemoOrigin,
      },
      undefined,
      nowMs,
    );
    if (!auth.ok) {
      throw new EngineError(auth.code, auth.message, false);
    }

    const request = rawRequest as ScanJob['request'];
    const scanId = createScanId();
    const createdAt = nowTimestamp(new Date(nowMs));
    const job = this.#saveJob({
      schemaVersion: SCHEMA_VERSION,
      id: scanId,
      request,
      status: 'queued',
      createdAt,
      startedAt: null,
      finishedAt: null,
      error: null,
      phase: 'authorization',
      bugCount: 0,
      confirmedBugCount: 0,
    });
    this.#bugs.set(scanId, []);
    this.#emit(scanId, 'scan.status', {
      previous: null,
      status: 'queued',
      error: null,
    });
    this.#emit(scanId, 'phase.changed', { phase: 'authorization' });
    return job;
  }

  /** Transition a job through an explicit validated lifecycle step. */
  transition(
    scanId: string,
    nextStatus: ScanStatus,
    error: ErrorDetail | null = null,
    at: Date = new Date(),
  ): ScanJob {
    const current = this.#jobs.get(scanId);
    if (!current) {
      throw new EngineError('NOT_FOUND', `Unknown scan ${scanId}`, false);
    }
    if (!canTransition(current.status, nextStatus)) {
      throw new EngineError(
        'STATE_CONFLICT',
        `Illegal scan transition ${current.status} -> ${nextStatus}`,
        false,
      );
    }
    const stamp = nowTimestamp(at);
    const updated = this.#saveJob({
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
    this.#emit(scanId, 'scan.status', {
      previous: current.status,
      status: nextStatus,
      error: updated.error,
    });
    return updated;
  }

  /** Advance the active phase and emit a validated phase.changed event. */
  setPhase(scanId: string, phase: ScanPhase): ScanJob {
    const current = this.#jobs.get(scanId);
    if (!current) {
      throw new EngineError('NOT_FOUND', `Unknown scan ${scanId}`, false);
    }
    const updated = this.#saveJob({ ...current, phase });
    this.#emit(scanId, 'phase.changed', { phase });
    return updated;
  }

  /** Record a validated suspected or confirmed bug report against an active scan. */
  recordBug(scanId: string, rawReport: BugReport): BugReport {
    const current = this.#jobs.get(scanId);
    if (!current) {
      throw new EngineError('NOT_FOUND', `Unknown scan ${scanId}`, false);
    }
    const report = BugReportSchema.parse(rawReport);
    if (report.scanId !== scanId) {
      throw new EngineError('INVALID_REQUEST', 'Bug scanId mismatch', false);
    }
    const list = this.#bugs.get(scanId) ?? [];
    list.push(report);
    this.#bugs.set(scanId, list);
    const confirmedBugCount = list.filter(
      (item) => item.status === 'confirmed',
    ).length;
    this.#saveJob({
      ...current,
      bugCount: list.length,
      confirmedBugCount,
    });
    this.#emit(scanId, 'bug.reported', {
      bugId: report.id,
      status: report.status,
    });
    return report;
  }

  /** Emit a redacted informational, warning, or error log event. */
  log(
    scanId: string,
    level: 'info' | 'warning' | 'error',
    message: string,
  ): void {
    const safe = redactSecrets(message).slice(0, 2000) || 'Log entry';
    this.#emit(scanId, 'log', { level, message: safe });
  }

  /** Execute an authorized queued scan through the injected phase runners. */
  async runScan(scanId: string, signal?: AbortSignal): Promise<ScanRunOutcome> {
    let job = this.transition(scanId, 'running');
    try {
      if (signal?.aborted) {
        job = this.transition(scanId, 'cancelled');
        return {
          job,
          bugs: this.getBugs(scanId),
          events: this.getEventsAfter(scanId, 0),
        };
      }
      if (!this.#deps.explorer) {
        throw new EngineError(
          'COMPONENT_UNAVAILABLE',
          'Browser explorer is not configured',
          false,
        );
      }

      job = this.setPhase(scanId, 'exploration');
      this.log(
        scanId,
        'info',
        `Starting exploration using ${this.#deps.ai.kind} planner`,
      );
      const exploration = await this.#deps.explorer.explore(
        scanId,
        job.request,
        signal,
      );
      for (const report of exploration.reports) {
        this.recordBug(scanId, report);
      }
      for (const note of exploration.evidenceNotes) {
        this.log(scanId, 'info', note);
      }

      if (signal?.aborted) {
        job = this.transition(scanId, 'cancelled');
      } else {
        job = this.transition(scanId, 'completed');
      }
    } catch (caught: unknown) {
      const detail =
        caught instanceof EngineError
          ? caught.toDetail()
          : new EngineError(
              'EXECUTION_FAILED',
              redactSecrets(
                caught instanceof Error
                  ? caught.message
                  : 'Scan execution failed',
              ),
            ).toDetail();
      job = this.transition(scanId, 'failed', detail);
    }
    return {
      job,
      bugs: this.getBugs(scanId),
      events: this.getEventsAfter(scanId, 0),
    };
  }

  /** Report actual readiness of engine, browser, and Stellar boundaries without masking unavailable parts. */
  async health(): Promise<HealthResponse> {
    const browserReady = await this.#deps.browser.isAvailable();
    const engineReady = this.#deps.ai.isAvailable();
    const stellarReady = Boolean(
      this.#deps.attestor && this.#deps.registryReader,
    );
    const status =
      engineReady && browserReady && stellarReady ? 'ok' : 'degraded';
    return HealthResponseSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status,
      components: {
        engine: engineReady ? 'ready' : 'unavailable',
        browser: browserReady ? 'ready' : 'unavailable',
        stellar: stellarReady ? 'ready' : 'unavailable',
      },
    });
  }
}
