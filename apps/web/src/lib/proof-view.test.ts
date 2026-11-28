import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
import {
  EvidenceManifestSchema,
  ProofBundleSchema,
  VerificationResultSchema,
  evidenceSigningMessage,
  SCHEMA_VERSION,
} from '@labug/shared/v1';
import {
  browserIntegrity,
  sabotageStages,
  verificationRows,
} from './proof-view.ts';
import { manifestDigest } from './browser-evidence.ts';
import { FixtureApi } from './fixture-api.ts';
test('sabotage stages retain the supplied fail/pass/fail/pass outcomes', () => {
  const manifest = EvidenceManifestSchema.parse(fixtures.proof.manifest);
  assert.deepEqual(
    sabotageStages(manifest).map((stage) => stage.run?.outcome),
    ['failed', 'passed', 'failed', 'passed'],
  );
  const incomplete = EvidenceManifestSchema.parse({
    ...manifest,
    validation: { status: 'not-run', reason: 'Test fixture: not run' },
    sabotage: { status: 'not-run', reason: 'Test fixture: not run' },
  });
  assert.deepEqual(
    sabotageStages(incomplete).map((stage) => stage.run?.outcome ?? null),
    ['failed', null, null, null],
  );
});
test('a changed claimed digest is a mismatch, never a fixture attestation', async () => {
  const bundle = ProofBundleSchema.parse(fixtures.proof);
  const original = await browserIntegrity(bundle);
  assert.equal(original.hash, 'match');
  assert.equal(original.signature, 'not-supplied');
  const changed = {
    ...bundle,
    receipt: { ...bundle.receipt, proofId: '0'.repeat(64) },
  };
  assert.equal((await browserIntegrity(changed)).hash, 'mismatch');
});
test('browser Ed25519 checks accept authentic test signatures and reject mutations', async () => {
  // Ephemeral cryptographic unit-test keys, never Stellar wallets or persisted secrets.
  const keys = await crypto.subtle.generateKey('Ed25519', true, [
    'sign',
    'verify',
  ]);
  const publicKeyHex = Array.from(
    new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
  const original = EvidenceManifestSchema.parse(fixtures.proof.manifest);
  const manifest = EvidenceManifestSchema.parse({
    ...original,
    kind: 'local',
    agent: { ...original.agent, publicKeyHex },
    reproduction: { ...original.reproduction, kind: 'local' },
    stellarTransactions: [],
  });
  const proofId = await manifestDigest(manifest);
  const signed = await crypto.subtle.sign(
    'Ed25519',
    keys.privateKey,
    new Uint8Array(evidenceSigningMessage(proofId)).buffer,
  );
  const signatureHex = Array.from(new Uint8Array(signed), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const signature = {
    algorithm: 'ed25519',
    publicKeyHex,
    signatureHex,
    signedHash: proofId,
  };
  const bundle = ProofBundleSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    manifest,
    signature,
    receipt: {
      schemaVersion: SCHEMA_VERSION,
      kind: 'unregistered',
      manifestKind: 'local',
      proofId,
      reason:
        'Synthetic cryptographic test fixture only. No execution or registration occurred.',
    },
  });
  assert.equal((await browserIntegrity(bundle)).signature, 'valid');
  const broken = structuredClone(bundle);
  assert.ok(broken.signature);
  broken.signature.signatureHex =
    (signatureHex.startsWith('00') ? '01' : '00') + signatureHex.slice(2);
  assert.equal((await browserIntegrity(broken)).signature, 'invalid');
});
test('verification presentation preserves fixture, unverified and genuine-result semantics', () => {
  const simulated = VerificationResultSchema.parse(fixtures.verification);
  assert.ok(
    verificationRows(simulated).some(([, value]) =>
      value.includes('simulated'),
    ),
  );
  for (const reason of [
    'Evidence hash mismatch',
    'Invalid signature',
    'Record missing',
    'Network unavailable',
  ]) {
    const result = VerificationResultSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      status: 'unverified',
      kind: 'local',
      proofId: null,
      reason,
      correctness: 'not-established',
    });
    assert.equal(result.status, 'unverified');
    assert.ok(
      verificationRows(result).every(
        ([, value]) => value === 'Not established',
      ),
    );
  }
  // Schema/presentation fixture, not an actual transaction or registered proof.
  const genuineShape = VerificationResultSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    status: 'integrity-verified',
    kind: 'stellar-testnet',
    manifestKind: 'local',
    proofId: '0'.repeat(64),
    transactionHash: '0'.repeat(64),
    manifestHash: 'match',
    signature: 'valid',
    registry: 'match',
    replay: 'not-run',
    correctness: 'not-established',
  });
  assert.ok(
    verificationRows(genuineShape).some(
      ([label, value]) =>
        label === 'Registry record' && value.includes('testnet'),
    ),
  );
  assert.ok(
    verificationRows(genuineShape).some(
      ([label, value]) =>
        label === 'Software correctness' && value === 'Not established',
    ),
  );
});
test('the public recorded fixture proof has stable content identity across page reloads', async () => {
  const a = new FixtureApi();
  const b = new FixtureApi();
  assert.equal(
    await a.proofForBug('bug_fixture_v1'),
    await b.proofForBug('bug_fixture_v1'),
  );
});
