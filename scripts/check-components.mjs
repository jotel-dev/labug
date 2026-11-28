import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { contractChecks } from './check-contracts.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const task = process.argv[2] ?? 'all';
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32' && command === pnpm,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
function workspaceGate(name, path) {
  const manifestPath = join(root, path, 'package.json');
  if (!existsSync(manifestPath)) {
    console.log(
      `UNAVAILABLE ${name}: ${path} is not implemented on this branch.`,
    );
    return false;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!manifest.scripts?.test) {
    console.log(`UNAVAILABLE ${name}: ${path} has no test implementation.`);
    return false;
  }
  run(pnpm, ['--dir', path, 'test']);
  console.log(`PASSED ${name}`);
  return true;
}
if (task === 'dev') {
  if (!existsSync(join(root, 'apps/web/package.json'))) {
    console.error(
      'UNAVAILABLE dev: F1 applications remain on feat/frontend; no applications were copied or merged.',
    );
    process.exit(2);
  }
  run(pnpm, ['-r', '--parallel', '--if-present', 'dev']);
} else {
  let available = true;
  if (task === 'all' || task === 'browser')
    available = workspaceGate('browser tests', 'tests/browser') && available;
  if (task === 'all' || task === 'integration')
    available =
      workspaceGate('engine integration tests', 'tests/integration') &&
      available;
  if (task === 'all' || task === 'contracts') {
    const commands = contractChecks(root);
    if (commands.length === 0) {
      console.log('UNAVAILABLE contract tests: no Rust contract exists.');
      available = false;
    } else {
      for (const args of commands) run('cargo', args);
      console.log('PASSED contract checks');
    }
  }
  if (!['all', 'browser', 'integration', 'contracts'].includes(task))
    throw new Error(`Unknown task: ${task}`);
  if (task !== 'all' && !available) process.exit(2);
}
