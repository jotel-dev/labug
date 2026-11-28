import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { contractChecks } from './check-contracts.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'labug-contract-check-'));
  t.after(() => {
    const actual = realpathSync(root);
    assert.equal(dirname(actual), realpathSync(tmpdir()));
    assert.ok(basename(actual).startsWith('labug-contract-check-'));
    rmSync(actual, { recursive: true, force: true });
  });
  mkdirSync(join(root, 'contracts'));
  return root;
}

test('a bootstrap without contracts explicitly has no Rust checks', (t) => {
  assert.deepEqual(contractChecks(fixture(t)), []);
});

test('Rust source without a workspace cannot silently skip checks', (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'contracts', 'lib.rs'), '');
  assert.throws(() => contractChecks(root), /contracts\/Cargo.toml/);
});

test('a contract requires locked dependencies and a pinned toolchain', (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'contracts', 'Cargo.toml'), '');
  assert.throws(() => contractChecks(root), /Cargo.lock/);
  writeFileSync(join(root, 'contracts', 'Cargo.lock'), '');
  assert.throws(() => contractChecks(root), /rust-toolchain.toml/);
  writeFileSync(join(root, 'rust-toolchain.toml'), '');
  const checks = contractChecks(root);
  assert.ok(
    checks.some((args) => args[0] === 'fmt' && args.includes('--check')),
  );
  for (const name of ['check', 'clippy', 'test', 'build']) {
    assert.ok(
      checks.some((args) => args[0] === name && args.includes('--locked')),
    );
  }
  assert.ok(checks.some((args) => args.includes('wasm32v1-none')));
});
