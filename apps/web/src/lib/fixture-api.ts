import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
import {
  BugListResponseSchema,
  BugReportSchema,
  CountSchema,
  FixJobSchema,
  FixRequestSchema,
  HealthResponseSchema,
  ProofBundleSchema,
  ScanEventSchema,
  ScanEventsResponseSchema,
  ScanJobSchema,
  ScanRequestSchema,
  Sha256Schema,
  canonicalize,
  SCHEMA_VERSION,
  type BugReport,
  type FixJob,
  type FixRequest,
  type LabugApiClient,
  type ProofBundle,
  type ScanEvent,
  type ScanJob,
  type ScanRequest,
} from '@labug/shared/v1';
import { manifestDigest, sha256 } from './browser-evidence.ts';
import { ProductError } from './product-api.ts';

export const sampleRequest = ScanRequestSchema.parse(fixtures.scanRequest);
export const DISPLAY_PATCH =
  "--- a/src/display-fixture.ts\n+++ b/src/display-fixture.ts\n@@ -1 +1 @@\n-export const label = 'pending';\n+export const label = 'ready';\n";
export const DISPLAY_PATCH_PATH = 'artifacts/UI-DEMONSTRATION.patch';
type Body<T> = T extends ScanEvent ? Pick<T, 'type' | 'data'> : never;
type RecordData = {
  job: ScanJob;
  events: ScanEvent[];
  bugs: BugReport[];
  examples: BugReport[];
  bundle: ProofBundle;
  step: number;
  proofReady: boolean;
  fix: FixJob | null;
};
const phases = [
  'exploration',
  'reproduction',
  'patching',
  'validation',
  'sabotage',
  'bisect',
  'fuzz',
  'evidence',
] as const;

/** Explicitly local simulation. No browser runner, source execution, network or signing. */
export class FixtureApi implements LabugApiClient {
  private readonly records = new Map<string, RecordData>();
  private counter = 0;
  private readonly requests = new Map<
    string,
    { body: string; result: Promise<ScanJob> }
  >();
  private readonly fixes = new Map<string, { body: string; job: FixJob }>();
  private readonly ready: Promise<void>;
  constructor() {
    this.ready = this.add(
      sampleRequest,
      'scan_fixture_v1',
      'bug_fixture_v1',
      true,
    ).then(() => undefined);
  }
  private append(record: RecordData, body: Body<ScanEvent>) {
    record.events.push(
      ScanEventSchema.parse({
        schemaVersion: SCHEMA_VERSION,
        scanId: record.job.id,
        sequence: record.events.length + 1,
        occurredAt: new Date().toISOString(),
        ...body,
      }),
    );
  }
  private async add(
    request: ScanRequest,
    id: string,
    bugId: string,
    complete = false,
  ) {
    const now = complete
      ? fixtures.proof.manifest.createdAt
      : new Date().toISOString();
    const bundle = ProofBundleSchema.parse(structuredClone(fixtures.proof));
    const manifest = bundle.manifest;
    manifest.scanId = id;
    manifest.bugId = bugId;
    manifest.createdAt = now;
    manifest.repository = request.repository;
    const base = request.repository.baseCommit;
    const patched = (base === '2'.repeat(40) ? '4' : '2').repeat(40);
    manifest.reproduction.baseline.commit = base;
    manifest.patch.baseCommit = base;
    manifest.patch.patchCommit = patched;
    const diffBytes = new TextEncoder().encode(DISPLAY_PATCH);
    manifest.patch.diff = {
      path: DISPLAY_PATCH_PATH,
      sha256: await sha256(diffBytes),
      bytes: diffBytes.length,
      mediaType: 'text/x-diff',
    };
    manifest.patch.changedPaths = ['src/display-fixture.ts'];
    if (manifest.validation.status !== 'not-run') {
      manifest.validation.reproduction.commit = patched;
      for (const regression of manifest.validation.regressions)
        regression.commit = patched;
    }
    if (manifest.sabotage.status !== 'not-run') {
      manifest.sabotage.removed.commit = base;
      manifest.sabotage.restored.commit = patched;
    }
    if (manifest.bisect.status === 'identified') {
      manifest.bisect.badCommit = base;
      manifest.bisect.culpritCommit = base;
      manifest.bisect.goodCommit = (base === '3'.repeat(40) ? '4' : '3').repeat(
        40,
      );
    }
    if (manifest.fuzz.status !== 'not-run') manifest.fuzz.seed = request.seed;
    bundle.receipt.proofId = await manifestDigest(manifest);
    const confirmed = BugReportSchema.parse({
      ...fixtures.bugs.items[0],
      id: bugId,
      scanId: id,
      title: 'Example: a control keeps its previous label',
      impact:
        'Synthetic interface example for reviewing a finding. No application was explored.',
      discoveredAt: now,
      reproduction: manifest.reproduction,
    });
    const suspected = BugReportSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id: `${bugId}_suspected`,
      scanId: id,
      title: 'Example: an interaction needs reproduction',
      impact:
        'A suspected fixture finding without a failing test; it is not a confirmed bug.',
      discoveredAt: now,
      severity: 'medium',
      status: 'suspected',
      reproduction: null,
    });
    const record: RecordData = {
      job: ScanJobSchema.parse({
        ...fixtures.scanJob,
        id,
        request,
        createdAt: now,
      }),
      events: [],
      bugs: [],
      examples: [confirmed, suspected],
      bundle: ProofBundleSchema.parse(bundle),
      step: -1,
      proofReady: false,
      fix: null,
    };
    this.append(record, {
      type: 'scan.status',
      data: { previous: null, status: 'queued', error: null },
    });
    this.records.set(id, record);
    if (complete)
      for (let step = 0; step < phases.length; step++)
        this.advanceRecord(record);
    return record;
  }
  private advanceRecord(record: RecordData) {
    if (record.fix && record.fix.status !== 'completed') {
      const status = record.fix.status === 'queued' ? 'running' : 'completed';
      record.fix = FixJobSchema.parse({
        ...record.fix,
        status,
        startedAt: record.fix.startedAt ?? new Date().toISOString(),
        finishedAt: status === 'completed' ? new Date().toISOString() : null,
      });
      this.append(record, {
        type: 'fix.status',
        data: { fixId: record.fix.id, status },
      });
      return;
    }
    if (record.job.status === 'completed') return;
    if (record.job.status === 'queued') {
      record.job.status = 'running';
      record.job.startedAt = new Date().toISOString();
      this.append(record, {
        type: 'scan.status',
        data: { previous: 'queued', status: 'running', error: null },
      });
    }
    const phase = phases[++record.step];
    if (!phase) return;
    record.job.phase = phase;
    this.append(record, { type: 'phase.changed', data: { phase } });
    if (phase === 'exploration')
      this.append(record, {
        type: 'log',
        data: {
          level: 'info',
          message: 'Simulation: sample navigation step. No browser is running.',
        },
      });
    if (phase === 'reproduction') {
      record.bugs = record.examples;
      record.job.bugCount = record.bugs.length;
      record.job.confirmedBugCount = 1;
      for (const bug of record.bugs)
        this.append(record, {
          type: 'bug.reported',
          data: { bugId: bug.id, status: bug.status },
        });
    }
    if (phase === 'evidence') {
      record.proofReady = true;
      this.append(record, {
        type: 'proof.ready',
        data: { proofId: record.bundle.receipt.proofId },
      });
      this.append(record, {
        type: 'log',
        data: {
          level: 'warning',
          message:
            'Fixture package available. It cannot be registered on Stellar.',
        },
      });
      record.job.status = 'completed';
      record.job.finishedAt = new Date().toISOString();
      this.append(record, {
        type: 'scan.status',
        data: { previous: 'running', status: 'completed', error: null },
      });
    }
    ScanJobSchema.parse(record.job);
  }
  private async record(id: string) {
    await this.ready;
    const record = this.records.get(id);
    if (!record)
      throw new ProductError(
        'NOT_FOUND',
        'This scan is not in the current fixture session.',
      );
    return record;
  }
  async createScan(request: ScanRequest, key: string) {
    await this.ready;
    const parsed = ScanRequestSchema.parse(request);
    if (!/^[A-Za-z0-9._~-]{1,128}$/.test(key))
      throw new ProductError('INVALID_REQUEST', 'Use a valid idempotency key.');
    const body = canonicalize(parsed);
    const previous = this.requests.get(key);
    if (previous) {
      if (previous.body !== body)
        throw new ProductError(
          'IDEMPOTENCY_CONFLICT',
          'This key belongs to a different fixture request.',
        );
      return previous.result.then((job) => ScanJobSchema.parse(job));
    }
    if (Date.parse(parsed.authorization.expiresAt) <= Date.now())
      throw new ProductError(
        'UNAUTHORIZED_TARGET',
        'The authorization window has expired. Review permission again.',
      );
    if (this.counter >= 20)
      throw new ProductError(
        'RESOURCE_LIMIT',
        'Fixture session limit reached. Reload to reset.',
      );
    const number = ++this.counter;
    const result = this.add(
      parsed,
      `scan_preview_${number}`,
      `bug_preview_${number}`,
    ).then((record) => structuredClone(record.job));
    this.requests.set(key, { body, result });
    return result.then((job) => ScanJobSchema.parse(job));
  }
  async getScan(id: string) {
    return ScanJobSchema.parse((await this.record(id)).job);
  }
  async getEvents(id: string, after: number) {
    const record = await this.record(id);
    CountSchema.parse(after);
    if (after > record.events.length)
      throw new ProductError(
        'STATE_CONFLICT',
        'The event cursor is beyond this fixture history.',
      );
    const items = record.events.slice(after, after + 200);
    return ScanEventsResponseSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      scanId: id,
      after,
      items,
      nextAfter: after + items.length,
      terminal:
        record.job.status === 'completed' &&
        (!record.fix || record.fix.status === 'completed') &&
        after + items.length === record.events.length,
    });
  }
  async getBugs(id: string) {
    return BugListResponseSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      scanId: id,
      items: (await this.record(id)).bugs,
    });
  }
  async getBug(id: string) {
    await this.ready;
    for (const record of this.records.values()) {
      const bug = record.bugs.find((item) => item.id === id);
      if (bug) return BugReportSchema.parse(bug);
    }
    throw new ProductError(
      'NOT_FOUND',
      'This finding is not available in the fixture session.',
    );
  }
  async fixBug(id: string, request: FixRequest, key: string) {
    if (!/^[A-Za-z0-9._~-]{1,128}$/.test(key))
      throw new ProductError('INVALID_REQUEST', 'Use a valid idempotency key.');
    const bug = await this.getBug(id);
    FixRequestSchema.parse(request);
    if (
      bug.status !== 'confirmed' ||
      bug.reproduction.baseline.commit !== request.baseCommit ||
      bug.reproduction.test.sha256 !== request.reproductionTestSha256
    )
      throw new ProductError(
        'STATE_CONFLICT',
        'A matching immutable failing reproduction is required.',
      );
    const record = await this.record(bug.scanId);
    const body = canonicalize(request);
    const previous = this.fixes.get(`${id}:${key}`);
    if (previous) {
      if (previous.body !== body)
        throw new ProductError(
          'IDEMPOTENCY_CONFLICT',
          'This fix key belongs to another request.',
        );
      return structuredClone(previous.job);
    }
    if (record.fix && record.fix.status !== 'completed')
      throw new ProductError(
        'STATE_CONFLICT',
        'An isolated fix is already active for this scan.',
      );
    record.fix = FixJobSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id: `fix_${id}_${record.events.length}`,
      scanId: bug.scanId,
      bugId: id,
      status: 'queued',
      createdAt: new Date().toISOString(),
      startedAt: null,
      finishedAt: null,
      error: null,
    });
    this.fixes.set(`${id}:${key}`, { body, job: structuredClone(record.fix) });
    this.append(record, {
      type: 'fix.status',
      data: { fixId: record.fix.id, status: 'queued' },
    });
    return structuredClone(record.fix);
  }
  async getProof(id: string) {
    await this.ready;
    for (const record of this.records.values())
      if (record.proofReady && record.bundle.receipt.proofId === id)
        return ProofBundleSchema.parse(record.bundle);
    throw new ProductError(
      'NOT_FOUND',
      'No fixture evidence package has this ID.',
    );
  }
  async verifyTransaction(hash: string): Promise<never> {
    Sha256Schema.parse(hash);
    throw new ProductError(
      'COMPONENT_UNAVAILABLE',
      'Simulation cannot verify ledger transactions. Inspect a fixture evidence package instead.',
    );
  }
  async health() {
    return HealthResponseSchema.parse(fixtures.health);
  }
  async history() {
    await this.ready;
    return Array.from(this.records.values(), (record) =>
      ScanJobSchema.parse(record.job),
    );
  }
  async proofForBug(id: string) {
    await this.ready;
    return (
      Array.from(this.records.values()).find(
        (record) => record.proofReady && record.bundle.manifest.bugId === id,
      )?.bundle.receipt.proofId ?? null
    );
  }
  async advance(id: string) {
    this.advanceRecord(await this.record(id));
  }
}
