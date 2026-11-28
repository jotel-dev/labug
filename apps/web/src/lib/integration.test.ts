import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
import {
  BugListResponseSchema,
  BugReportSchema,
  FixJobSchema,
  HealthResponseSchema,
  ProofBundleSchema,
  ScanEventsResponseSchema,
  ScanJobSchema,
  ScanRequestSchema,
  VerificationResultSchema,
  SCHEMA_VERSION,
  type LabugApiClient,
} from '@labug/shared/v1';
import {
  evidenceLabel,
  parseDraftTarget,
  validatedApiClient,
} from './integration.ts';

// Explicit test doubles. No live API, registered proof or genuine execution is asserted.
const scan = ScanJobSchema.parse(fixtures.scanJob);
const bugs = BugListResponseSchema.parse(fixtures.bugs);
const bug = BugReportSchema.parse(bugs.items[0]);
const proof = ProofBundleSchema.parse(fixtures.proof);
const fixRequest = {
  schemaVersion: SCHEMA_VERSION,
  baseCommit: proof.manifest.repository.baseCommit,
  reproductionTestSha256: proof.manifest.reproduction.test.sha256,
};
const fix = FixJobSchema.parse({
  schemaVersion: SCHEMA_VERSION,
  id: 'fix_frontend_fixture',
  scanId: scan.id,
  bugId: bug.id,
  status: 'queued',
  createdAt: scan.createdAt,
  startedAt: null,
  finishedAt: null,
  error: null,
});
function double(overrides: Partial<LabugApiClient> = {}): LabugApiClient {
  return {
    createScan: async () => scan,
    getScan: async () => scan,
    getEvents: async () => ScanEventsResponseSchema.parse(fixtures.events),
    getBugs: async () => bugs,
    getBug: async () => bug,
    fixBug: async () => fix,
    getProof: async () => proof,
    verifyTransaction: async () =>
      VerificationResultSchema.parse(fixtures.verification),
    health: async () => HealthResponseSchema.parse(fixtures.health),
    ...overrides,
  };
}

test('all nine injected API operations accept validated shared fixtures', async () => {
  const api = validatedApiClient(double());
  assert.deepEqual(
    await api.createScan(
      ScanRequestSchema.parse(fixtures.scanRequest),
      'fixture-create',
    ),
    scan,
  );
  assert.deepEqual(await api.getScan(scan.id), scan);
  assert.deepEqual(await api.getEvents(scan.id, 0), fixtures.events);
  assert.deepEqual(await api.getBugs(scan.id), bugs);
  assert.deepEqual(await api.getBug(bug.id), bug);
  assert.deepEqual(await api.fixBug(bug.id, fixRequest, 'fixture-fix'), fix);
  assert.deepEqual(await api.getProof(proof.receipt.proofId), proof);
  assert.deepEqual(
    await api.verifyTransaction('a'.repeat(64)),
    fixtures.verification,
  );
  assert.deepEqual(await api.health(), fixtures.health);
});

test('invalid authorization is rejected before calling the transport', async () => {
  let called = false;
  const api = validatedApiClient(
    double({
      createScan: async () => {
        called = true;
        return scan;
      },
    }),
  );
  const request = ScanRequestSchema.parse(fixtures.scanRequest);
  const invalid = {
    ...request,
    authorization: { ...request.authorization, confirmed: false },
  };
  await assert.rejects(
    api.createScan(invalid as unknown as typeof request, 'fixture-invalid'),
  );
  assert.equal(called, false);
});

test('a response cannot substitute another scan or a different event cursor', async () => {
  const api = validatedApiClient(double());
  await assert.rejects(api.getScan('scan_other'), /identity mismatch/);
  await assert.rejects(api.getEvents(scan.id, 9), /cursor mismatch/);
  await assert.rejects(api.getBugs('scan_other'), /identity mismatch/);
  await assert.rejects(api.getBug('bug_other'), /identity mismatch/);
});

test('malformed responses fail validation rather than becoming successful UI data', async () => {
  const api = validatedApiClient(
    double({
      getScan: async () => ({ ...scan, confirmedBugCount: scan.bugCount + 1 }),
      health: async () => ({
        ...HealthResponseSchema.parse(fixtures.health),
        status: 'ok',
      }),
    }),
  );
  await assert.rejects(api.getScan(scan.id));
  await assert.rejects(api.health());
});

test('evidence bundles preserve all shared nested models and fixture classification', async () => {
  const bundle = await validatedApiClient(double()).getProof(
    proof.receipt.proofId,
  );
  assert.deepEqual(bundle.manifest, fixtures.proof.manifest);
  assert.match(evidenceLabel(bundle.manifest), /Simulated.*fixture only/);
  assert.match(
    evidenceLabel(VerificationResultSchema.parse(fixtures.verification)),
    /Simulated/,
  );
  const forged = {
    ...proof,
    receipt: { ...proof.receipt, transactionHash: 'a'.repeat(64) },
  };
  assert.equal(ProofBundleSchema.safeParse(forged).success, false);
  const changedTest = {
    ...proof,
    manifest: {
      ...proof.manifest,
      patch: {
        ...proof.manifest.patch,
        reproductionTestSha256: 'b'.repeat(64),
      },
    },
  };
  assert.equal(ProofBundleSchema.safeParse(changedTest).success, false);
});

test('transport unavailability propagates without a fabricated job or receipt', async () => {
  const unavailable = new Error('Engine unavailable');
  const api = validatedApiClient(
    double({
      createScan: async () => {
        throw unavailable;
      },
    }),
  );
  await assert.rejects(
    api.createScan(scan.request, 'fixture-offline'),
    (error) => error === unavailable,
  );
});

test('draft URL validation stays local and rejects credentials, fragments and non-HTTP protocols', () => {
  assert.equal(parseDraftTarget('https://example.com'), 'https://example.com/');
  for (const input of [
    'not a URL',
    'javascript:alert(1)',
    'file:///tmp/input',
    'https://user:password@example.com/',
    'https://example.com/#secret',
  ])
    assert.throws(() => parseDraftTarget(input));
});
