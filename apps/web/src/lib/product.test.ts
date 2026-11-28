import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FixtureApi,
  sampleRequest,
  DISPLAY_PATCH_PATH,
} from './fixture-api.ts';
import { manifestDigest } from './browser-evidence.ts';
import { httpApiClient, ProductError } from './product-api.ts';
import { emptyScanFields, scanRequest } from './scan-form.ts';
import { SCHEMA_VERSION, ProofBundleSchema } from '@labug/shared/v1';

function request() {
  const value = structuredClone(sampleRequest);
  value.authorization.grantedAt = new Date().toISOString();
  value.authorization.expiresAt = new Date(Date.now() + 60_000).toISOString();
  return value;
}
test('the complete form requires authorization, pinned commits and the exact local exception', () => {
  const fields = {
    ...emptyScanFields,
    target: sampleRequest.targetUrl,
    repository: sampleRequest.repository.url,
    commit: sampleRequest.repository.baseCommit,
    actor: 'fixture-owner',
    localException: true,
  };
  assert.equal(scanRequest(fields, false).success, false);
  assert.equal(scanRequest(fields, true).success, true);
  assert.equal(
    scanRequest({ ...fields, localException: false }, true).success,
    false,
  );
  assert.equal(scanRequest({ ...fields, commit: 'main' }, true).success, false);
  assert.equal(
    scanRequest({ ...fields, maxActions: '201' }, true).success,
    false,
  );
  assert.equal(
    scanRequest(
      { ...fields, target: 'https://user:fixture@example.com/' },
      true,
    ).success,
    false,
  );
});
test('concurrent fixture requests with one key create one scan and changed bodies conflict', async () => {
  const fixture = new FixtureApi();
  const body = request();
  const [a, b] = await Promise.all([
    fixture.createScan(body, 'same-key'),
    fixture.createScan(body, 'same-key'),
  ]);
  assert.equal(a.id, b.id);
  assert.equal((await fixture.history()).length, 2);
  await assert.rejects(
    fixture.createScan({ ...body, seed: '0000000000000002' }, 'same-key'),
    (error) =>
      error instanceof ProductError && error.code === 'IDEMPOTENCY_CONFLICT',
  );
});
test('fixture progression emits contiguous shared events and hashes actual synthetic patch bytes', async () => {
  const fixture = new FixtureApi();
  const job = await fixture.createScan(request(), 'flow');
  assert.equal(job.status, 'queued');
  assert.equal((await fixture.getBugs(job.id)).items.length, 0);
  for (let i = 0; i < 8; i++) await fixture.advance(job.id);
  const events = await fixture.getEvents(job.id, 0);
  assert.equal(events.terminal, true);
  assert.deepEqual(
    events.items.map((event) => event.sequence),
    events.items.map((_, index) => index + 1),
  );
  assert.equal((await fixture.getScan(job.id)).status, 'completed');
  const bugs = (await fixture.getBugs(job.id)).items;
  assert.equal(bugs.filter((bug) => bug.status === 'confirmed').length, 1);
  assert.equal(bugs.filter((bug) => bug.status === 'suspected').length, 1);
  const proofId = await fixture.proofForBug(bugs[0]!.id);
  assert.ok(proofId);
  const proof = ProofBundleSchema.parse(await fixture.getProof(proofId));
  assert.equal(proof.manifest.kind, 'simulated');
  assert.equal(proof.receipt.kind, 'simulated');
  assert.equal('transactionHash' in proof.receipt, false);
  assert.equal(proof.manifest.patch.diff.path, DISPLAY_PATCH_PATH);
  assert.equal(await manifestDigest(proof.manifest), proof.receipt.proofId);
  await assert.rejects(
    fixture.verifyTransaction('0'.repeat(64)),
    /Simulation cannot verify/,
  );
});
test('suspected findings and changed reproduction identities cannot queue fixture fixes', async () => {
  const fixture = new FixtureApi();
  const [job] = await fixture.history();
  assert.ok(job);
  const bugs = (await fixture.getBugs(job.id)).items;
  const confirmed = bugs.find((bug) => bug.status === 'confirmed');
  const suspected = bugs.find((bug) => bug.status === 'suspected');
  assert.ok(confirmed?.status === 'confirmed');
  assert.ok(suspected);
  const fix = {
    schemaVersion: SCHEMA_VERSION,
    baseCommit: confirmed.reproduction.baseline.commit,
    reproductionTestSha256: confirmed.reproduction.test.sha256,
  };
  await assert.rejects(
    fixture.fixBug(suspected.id, fix, 'suspected'),
    /immutable failing reproduction/,
  );
  await assert.rejects(
    fixture.fixBug(
      confirmed.id,
      { ...fix, reproductionTestSha256: '0'.repeat(64) },
      'changed',
    ),
    /immutable failing reproduction/,
  );
  const queued = await fixture.fixBug(confirmed.id, fix, 'safe');
  await fixture.advance(job.id);
  await fixture.advance(job.id);
  assert.equal((await fixture.fixBug(confirmed.id, fix, 'safe')).id, queued.id);
});
test('HTTP transport uses documented routes and never substitutes fixture data on failure', async () => {
  const calls: string[] = [];
  const client = httpApiClient(async (input, init) => {
    calls.push(String(input));
    assert.equal(init?.credentials, 'same-origin');
    assert.equal(init?.redirect, 'error');
    return new Response(
      JSON.stringify({
        schemaVersion: SCHEMA_VERSION,
        requestId: 'test-only',
        error: {
          code: 'COMPONENT_UNAVAILABLE',
          message: 'Test fixture: engine offline',
          retryable: true,
          details: [],
        },
      }),
      { status: 503 },
    );
  });
  await assert.rejects(
    client.getScan('scan_test'),
    /Test fixture: engine offline/,
  );
  assert.deepEqual(calls, ['/api/scans/scan_test']);
  await assert.rejects(client.getScan('../escape'));
  assert.equal(calls.length, 1);
});

test('a 503 health response cannot claim that a live engine is ready', async () => {
  const client = httpApiClient(
    async () =>
      new Response(
        JSON.stringify({
          schemaVersion: SCHEMA_VERSION,
          status: 'ok',
          components: { engine: 'ready', browser: 'ready', stellar: 'ready' },
        }),
        { status: 503 },
      ),
  );
  await assert.rejects(client.health());
});
