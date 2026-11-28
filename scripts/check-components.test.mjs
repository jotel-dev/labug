import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  componentPlan,
  validateWorkspaceScripts,
} from './check-components.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'labug-component-check-'));
  t.after(() => {
    const actual = realpathSync(root);
    assert.equal(dirname(actual), realpathSync(tmpdir()));
    assert.ok(basename(actual).startsWith('labug-component-check-'));
    rmSync(actual, { recursive: true, force: true });
  });
  return root;
}
function file(root, path, value = '') {
  const absolute = join(root, path);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, value);
}
test('absent components remain unavailable, not passing tests', (t) => {
  const root = fixture(t);
  for (const component of ['browser', 'integration', 'contracts']) {
    const plan = componentPlan(root, component);
    assert.equal(plan.available, false);
    assert.deepEqual(plan.commands, []);
  }
});
test('browser source without a real browser gate is a hard failure', (t) => {
  const root = fixture(t);
  file(root, 'apps/web/src/app/page.tsx', 'export default function Page() {}');
  assert.throws(() => componentPlan(root, 'browser'), /requires a real test/);
});
test('engine source without integration tests is a hard failure', (t) => {
  const root = fixture(t);
  file(root, 'packages/core/src/index.ts', 'export {};');
  file(
    root,
    'tests/integration/package.json',
    JSON.stringify({ private: true }),
  );
  assert.throws(
    () => componentPlan(root, 'integration'),
    /requires a real test/,
  );
});
test('a script with no test files cannot masquerade as an implemented gate', (t) => {
  const root = fixture(t);
  file(
    root,
    'tests/browser/package.json',
    JSON.stringify({ scripts: { test: 'echo pretend-pass' } }),
  );
  assert.throws(() => componentPlan(root, 'browser'), /requires a real test/);
});
test('implemented browser tests use the owned package test command', (t) => {
  const root = fixture(t);
  file(
    root,
    'tests/browser/package.json',
    JSON.stringify({ scripts: { test: 'playwright test' } }),
  );
  file(
    root,
    'tests/browser/safety.spec.ts',
    'import { test, expect } from "@playwright/test"; test("fixture", () => expect(1).toBe(1));',
  );
  const plan = componentPlan(root, 'browser');
  assert.equal(plan.available, true);
  assert.deepEqual(plan.commands[0].args, ['--dir', 'tests/browser', 'test']);
});
test('new workspace source cannot silently skip required quality scripts', (t) => {
  const root = fixture(t);
  file(root, 'packages/core/src/index.ts', 'export {};');
  file(
    root,
    'packages/core/package.json',
    JSON.stringify({ name: '@labug/core' }),
  );
  assert.throws(() => validateWorkspaceScripts(root), /requires build/);
  file(
    root,
    'packages/core/package.json',
    JSON.stringify({
      name: '@labug/core',
      scripts: {
        build: 'tsc',
        typecheck: 'tsc --noEmit',
        lint: 'eslint src',
        test: 'node --test',
      },
    }),
  );
  assert.throws(
    () => validateWorkspaceScripts(root),
    /requires real workspace unit tests/,
  );
  file(
    root,
    'packages/core/tests/core.test.mjs',
    'import { test } from "node:test"; import assert from "node:assert/strict"; test("fixture", () => assert.equal(1, 1));',
  );
  assert.doesNotThrow(() => validateWorkspaceScripts(root));
});
