import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import {
  AttestableManifestSchema,
  BugListResponseSchema,
  CANONICAL_PROFILE,
  HealthResponseSchema,
  ProofBundleSchema,
  ScanEventsResponseSchema,
  ScanJobSchema,
  ScanRequestSchema,
  VerificationResultSchema,
  canonicalize,
  canonicalManifestBytes,
  parseCanonicalManifest,
} from '../dist/index.js';
import { hashManifest, sha256Hex } from '../dist/node.js';

const root = realpathSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures'),
);
const json = (name) => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
const fixture = json('manifest.fixture.json');
const development = json('development.fixtures.json');

test('golden JSON vectors match exact canonical strings, UTF-8 bytes and hashes', () => {
  const vectors = json('canonical-vectors.json');
  assert.equal(vectors.profile, CANONICAL_PROFILE);
  for (const vector of vectors.vectors) {
    const text = canonicalize(vector.input);
    assert.equal(text, vector.canonical, vector.name);
    const bytes = Buffer.from(text, 'utf8');
    assert.equal(bytes.toString('hex'), vector.utf8Hex, vector.name);
    assert.equal(sha256Hex(bytes), vector.sha256, vector.name);
  }
});
test('golden manifest has fixed canonical bytes and the independently checked digest', () => {
  const bytes = readFileSync(resolve(root, 'manifest.fixture.canonical.json'));
  const expected = readFileSync(
    resolve(root, 'manifest.fixture.sha256'),
    'utf8',
  )
    .trim()
    .split(/\s+/)[0];
  assert.equal(
    expected,
    'a2e2e140a23f9e039c6480cc139ec4ecc620b074b224cd4969f6a649d330e537',
  );
  assert.equal(sha256Hex(bytes), expected);
  assert.deepEqual(Buffer.from(canonicalManifestBytes(fixture)), bytes);
  assert.deepEqual(parseCanonicalManifest(bytes), fixture);
  assert.equal(hashManifest(fixture), expected);
});
test('all referenced fixture artifacts exist and match their declared byte hashes', () => {
  let checked = 0;
  const testSources = new Set(
    readdirSync(resolve(root, 'artifacts'))
      .filter((name) => name.endsWith('.ts'))
      .map((name) => sha256Hex(readFileSync(resolve(root, 'artifacts', name)))),
  );
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.testSha256 === 'string')
      assert.ok(testSources.has(value.testSha256));
    if (typeof value.path === 'string' && typeof value.sha256 === 'string') {
      const actual = realpathSync(resolve(root, value.path));
      const local = relative(root, actual);
      assert.ok(!local.startsWith('..') && !isAbsolute(local));
      const bytes = readFileSync(actual);
      assert.equal(bytes.length, value.bytes);
      assert.equal(sha256Hex(bytes), value.sha256);
      checked++;
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(fixture);
  assert.ok(checked >= 8);
});
test('frontend development responses validate without a live engine or Stellar helper', () => {
  assert.equal(development.fixture, true);
  for (const [name, schema] of [
    ['scanRequest', ScanRequestSchema],
    ['scanJob', ScanJobSchema],
    ['events', ScanEventsResponseSchema],
    ['bugs', BugListResponseSchema],
    ['proof', ProofBundleSchema],
    ['verification', VerificationResultSchema],
    ['health', HealthResponseSchema],
  ])
    assert.equal(schema.safeParse(development[name]).success, true, name);
  assert.equal(development.proof.receipt.kind, 'simulated');
  assert.equal(development.proof.signature, null);
  assert.equal(development.verification.status, 'fixture-only');
  assert.equal(AttestableManifestSchema.safeParse(fixture).success, false);
});
test('the documented fixture package export resolves as labelled JSON', async () => {
  const imported = await import('@labug/shared/fixtures/v1.json', {
    with: { type: 'json' },
  });
  assert.equal(imported.default.fixture, true);
  assert.deepEqual(imported.default, development);
});
