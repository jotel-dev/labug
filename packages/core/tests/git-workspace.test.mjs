import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { LocalGitWorkspaceAdapter } from '../dist/index.js';

function git(cwd, args) {
  return execFileSync(
    'git',
    [
      '-c',
      'core.autocrlf=false',
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@labug.local',
      ...args,
    ],
    { cwd, encoding: 'utf8', windowsHide: true },
  ).trim();
}

test('LocalGitWorkspaceAdapter isolates clones, lists linear history, switches commits, and applies diffs', async (t) => {
  const sourceRepo = mkdtempSync(join(tmpdir(), 'labug-git-src-'));
  t.after(() => rmSync(sourceRepo, { recursive: true, force: true }));

  git(sourceRepo, ['init']);
  mkdirSync(join(sourceRepo, 'src'), { recursive: true });
  writeFileSync(
    join(sourceRepo, 'src', 'app.js'),
    'export const valid = true;\n',
  );
  git(sourceRepo, ['add', '.']);
  git(sourceRepo, ['commit', '-m', 'known good']);
  const goodCommit = git(sourceRepo, ['rev-parse', 'HEAD']);

  writeFileSync(
    join(sourceRepo, 'src', 'app.js'),
    'export const valid = false;\n',
  );
  git(sourceRepo, ['add', '.']);
  git(sourceRepo, ['commit', '-m', 'introduce defect']);
  const culpritCommit = git(sourceRepo, ['rev-parse', 'HEAD']);

  writeFileSync(join(sourceRepo, 'README.md'), '# Demo\n');
  git(sourceRepo, ['add', '.']);
  git(sourceRepo, ['commit', '-m', 'later docs']);
  const baseCommit = git(sourceRepo, ['rev-parse', 'HEAD']);

  const adapter = new LocalGitWorkspaceAdapter();
  const cloneDir = await adapter.createDisposableClone(sourceRepo, baseCommit);
  t.after(() => adapter.destroyDisposableClone(cloneDir));

  const history = await adapter.listLinearCommits(
    cloneDir,
    goodCommit,
    baseCommit,
  );
  assert.deepEqual(history, [goodCommit, culpritCommit, baseCommit]);

  const diff = [
    '--- a/src/app.js',
    '+++ b/src/app.js',
    '@@ -1 +1 @@',
    '-export const valid = false;',
    '+export const valid = true;',
    '',
  ].join('\n');

  const { patchCommit } = await adapter.applyPatchInWorkspace(cloneDir, diff, [
    'src/app.js',
  ]);
  assert.notEqual(patchCommit, baseCommit);
  assert.equal(
    readFileSync(join(cloneDir, 'src', 'app.js'), 'utf8'),
    'export const valid = true;\n',
  );

  // Switch back to baseCommit (patch removed) and verify sourceRepo was never modified
  await adapter.checkoutRevision(cloneDir, baseCommit);
  assert.equal(
    readFileSync(join(cloneDir, 'src', 'app.js'), 'utf8'),
    'export const valid = false;\n',
  );
  assert.equal(git(sourceRepo, ['rev-parse', 'HEAD']), baseCommit);
});
