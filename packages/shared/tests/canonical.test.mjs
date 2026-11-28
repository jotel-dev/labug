import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { TextEncoder } from 'node:util';
import { test } from 'node:test';
import {
  canonicalize,
  canonicalManifestBytes,
  evidenceSigningMessage,
  parseCanonicalManifest,
} from '../dist/index.js';
import { hashManifest, repositoryId, sha256Hex } from '../dist/node.js';
import { manifest } from './helpers.mjs';

test('canonical ordering includes numeric keys and UTF-16 surrogate pairs', () => {
  assert.equal(canonicalize({ b: 2, a: 1 }), '{"a":1,"b":2}');
  assert.equal(canonicalize({ 2: 'two', 10: 'ten' }), '{"10":"ten","2":"two"}');
  assert.equal(
    canonicalize({ '\ue000': 'bmp', '\u{10000}': 'astral' }),
    '{"\u{10000}":"astral","\ue000":"bmp"}',
  );
  assert.equal(
    canonicalize({ z: [{ b: false, a: null }, 3], a: 'line\nbreak' }),
    '{"a":"line\\nbreak","z":[{"a":null,"b":false},3]}',
  );
});
test('unsupported numeric and non-JSON values are rejected rather than coerced', () => {
  for (const value of [
    1.5,
    -0,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    1n,
    undefined,
    Symbol('fixture'),
    () => 1,
    new Date(0),
  ])
    assert.throws(() => canonicalize(value), TypeError);
  assert.equal(canonicalize(Number.MAX_SAFE_INTEGER), '9007199254740991');
  assert.equal(canonicalize(-Number.MAX_SAFE_INTEGER), '-9007199254740991');
});
test('invalid Unicode, sparse arrays, symbols and hidden properties cannot disappear', () => {
  for (const value of [
    '\ud800',
    { '\udfff': 1 },
    new Array(2),
    { a: undefined },
    { [Symbol('fixture')]: 1 },
    Object.defineProperty({}, 'hidden', { value: 1 }),
  ])
    assert.throws(() => canonicalize(value), TypeError);
});
test('canonicalization never invokes getters or toJSON callbacks', () => {
  let invoked = false;
  const accessor = Object.defineProperty({}, 'a', {
    enumerable: true,
    get() {
      invoked = true;
      return 1;
    },
  });
  assert.throws(() => canonicalize(accessor), TypeError);
  assert.throws(
    () =>
      canonicalize({
        toJSON() {
          invoked = true;
          return {};
        },
      }),
    TypeError,
  );
  assert.equal(invoked, false);
});
test('cycles and resource exhaustion are bounded, shared values remain valid', () => {
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => canonicalize(cyclic), TypeError);
  let deep = null;
  for (let index = 0; index < 66; index++) deep = [deep];
  assert.throws(() => canonicalize(deep), TypeError);
  assert.throws(() => canonicalize('x'.repeat(262_145)), TypeError);
  const shared = { a: 1 };
  assert.equal(canonicalize([shared, shared]), '[{"a":1},{"a":1}]');
});
test('canonical manifests reject duplicate keys, whitespace, BOM and malformed UTF-8', () => {
  const value = manifest();
  const bytes = canonicalManifestBytes(value);
  const text = new TextEncoder();
  assert.deepEqual(parseCanonicalManifest(bytes), value);
  const canonical = canonicalize(value);
  for (const invalid of [
    text.encode(canonical + '\n'),
    text.encode(' ' + canonical),
    text.encode('{"kind":"simulated",' + canonical.slice(1)),
    new Uint8Array([0xef, 0xbb, 0xbf, ...bytes]),
    new Uint8Array([0x7b, 0xff, 0x7d]),
  ])
    assert.throws(() => parseCanonicalManifest(invalid));
});
test('SHA-256 agrees with public standard vectors and binds manifest content', () => {
  assert.equal(
    sha256Hex(new Uint8Array()),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(
    sha256Hex(new TextEncoder().encode('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  const value = manifest();
  const before = hashManifest(value);
  value.agent.id = 'fixture-agent-changed';
  assert.notEqual(hashManifest(value), before);
  assert.equal(
    hashManifest(manifest()),
    sha256Hex(canonicalManifestBytes(manifest())),
  );
});
test('signing encoding binds raw digest bytes to the fixed domain', () => {
  const message = evidenceSigningMessage('00'.repeat(32));
  assert.equal(message.length, 50);
  assert.equal(
    Buffer.from(message).toString('hex'),
    '4c414255472d45564944454e43452d563100' + '00'.repeat(32),
  );
  assert.throws(() => evidenceSigningMessage('AA'.repeat(32)));
  assert.throws(() => evidenceSigningMessage('0x' + '00'.repeat(32)));
});
test('repository identities preserve the exact agreed canonical URL', () => {
  assert.notEqual(
    repositoryId('https://example.invalid/fixture.git'),
    repositoryId('https://example.invalid/fixture'),
  );
  assert.throws(() =>
    repositoryId('https://user:secret@example.invalid/fixture.git'),
  );
  assert.throws(() =>
    repositoryId('https://example.invalid/fixture.git?token=private'),
  );
});
