import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { contractChecks } from './check-contracts.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    timeout: 600_000,
    windowsHide: true,
    shell: process.platform === 'win32' && command === pnpm,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
function contains(directory, pattern) {
  if (!existsSync(directory)) return false;
  return readdirSync(directory, { withFileTypes: true }).some((entry) => {
    if (
      [
        'node_modules',
        'dist',
        'target',
        '.next',
        '.git',
        '.pnpm-store',
      ].includes(entry.name) ||
      entry.isSymbolicLink()
    )
      return false;
    return entry.isDirectory()
      ? contains(join(directory, entry.name), pattern)
      : pattern.test(entry.name);
  });
}
const testPattern = /\.(test|spec)\.[cm]?[jt]sx?$/;
const sourcePattern = /\.[cm]?[jt]sx?$/;

/** Prevent recursive --if-present from silently ignoring newly implemented source. */
export function validateWorkspaceScripts(repository) {
  for (const parent of ['apps', 'packages']) {
    const directory = join(repository, parent);
    if (!existsSync(directory)) continue;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = join(directory, entry.name);
      if (!contains(join(path, 'src'), sourcePattern)) continue;
      const manifestPath = join(path, 'package.json');
      if (!existsSync(manifestPath))
        throw new Error(
          `Implemented ${parent}/${entry.name} requires package.json`,
        );
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      for (const name of ['build', 'typecheck', 'lint'])
        if (!manifest.scripts?.[name])
          throw new Error(`Implemented ${manifest.name} requires ${name}`);
      if (
        manifest.name !== '@labug/web' &&
        (!manifest.scripts?.test ||
          !['src', 'test', 'tests'].some((part) =>
            contains(join(path, part), testPattern),
          ))
      )
        throw new Error(
          `Implemented ${manifest.name} requires real workspace unit tests`,
        );
    }
  }
}

export function componentPlan(repository, component) {
  if (component === 'contracts') {
    const commands = contractChecks(repository).map((args) => ({
      command: 'cargo',
      args,
    }));
    return {
      component,
      available: commands.length > 0,
      reason: commands.length
        ? 'Rust contract checks'
        : 'No Rust contract exists',
      commands,
    };
  }
  const configuration = {
    browser: {
      path: 'tests/browser',
      sources: ['apps/web/src', 'apps/demo/src'],
    },
    integration: {
      path: 'tests/integration',
      sources: ['packages/core/src', 'apps/api/src', 'apps/cli/src'],
    },
  }[component];
  if (!configuration) throw new Error(`Unknown component: ${component}`);
  const path = join(repository, configuration.path);
  const manifestPath = join(path, 'package.json');
  const manifest = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, 'utf8'))
    : null;
  const implemented = configuration.sources.some((source) =>
    contains(join(repository, source), sourcePattern),
  );
  const tests = contains(path, testPattern);
  if (
    (implemented || tests || manifest?.scripts?.test) &&
    (!manifest?.scripts?.test || !tests)
  )
    throw new Error(
      `${component} implementation requires a real test script and test files`,
    );
  return {
    component,
    available: Boolean(manifest?.scripts?.test && tests),
    reason:
      implemented || tests
        ? configuration.path
        : 'Component not implemented on this branch',
    commands:
      manifest?.scripts?.test && tests
        ? [{ command: pnpm, args: ['--dir', configuration.path, 'test'] }]
        : [],
  };
}

function main() {
  const task = process.argv[2] ?? 'all';
  if (task === 'dev') {
    if (!existsSync(join(root, 'apps/web/package.json'))) {
      console.error(
        'UNAVAILABLE dev: F1 remains on feat/frontend; no applications were copied or merged.',
      );
      process.exit(2);
    }
    run(pnpm, ['-r', '--parallel', '--if-present', 'dev']);
    return;
  }
  if (
    !['all', 'inventory', 'browser', 'integration', 'contracts'].includes(task)
  )
    throw new Error(`Unknown task: ${task}`);
  validateWorkspaceScripts(root);
  const names = ['all', 'inventory'].includes(task)
    ? ['browser', 'integration', 'contracts']
    : [task];
  const plans = names.map((name) => componentPlan(root, name));
  if (task === 'inventory' && process.env.GITHUB_STEP_SUMMARY) {
    const rows = plans.map(
      (plan) =>
        `| ${plan.component} | ${plan.available ? 'Available; inventory does not execute tests' : 'Unavailable; not implemented'} |`,
    );
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      '\n### Component inventory\n\n| Component | Status |\n| --- | --- |\n' +
        rows.join('\n') +
        '\n\nActual results are in the repository quality-gate step. Unavailable components are not counted as passed tests.\n',
    );
  }
  for (const plan of plans) {
    if (!plan.available)
      console.log(`UNAVAILABLE ${plan.component}: ${plan.reason}.`);
    else if (task === 'inventory')
      console.log(
        `AVAILABLE ${plan.component}: tests have not been run by inventory.`,
      );
    else {
      for (const command of plan.commands) run(command.command, command.args);
      console.log(`PASSED ${plan.component}`);
    }
  }
  if (
    !['all', 'inventory'].includes(task) &&
    plans.some((plan) => !plan.available)
  )
    process.exit(2);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  main();
