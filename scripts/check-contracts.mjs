import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const repository = dirname(dirname(fileURLToPath(import.meta.url)));

function containsRust(directory) {
  if (!existsSync(directory)) return false;
  return readdirSync(directory, { withFileTypes: true }).some((entry) => {
    if (['target', 'node_modules', '.git'].includes(entry.name)) return false;
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? containsRust(path)
      : entry.name.endsWith('.rs') || entry.name === 'Cargo.toml';
  });
}

export function contractChecks(root) {
  const manifest = join(root, 'contracts', 'Cargo.toml');
  if (!existsSync(manifest)) {
    if (containsRust(join(root, 'contracts'))) {
      throw new Error(
        'Rust contracts require a contracts/Cargo.toml workspace.',
      );
    }
    return [];
  }
  if (!existsSync(join(root, 'contracts', 'Cargo.lock'))) {
    throw new Error(
      'Commit contracts/Cargo.lock before running contract checks.',
    );
  }
  if (!existsSync(join(root, 'rust-toolchain.toml'))) {
    throw new Error('Contract checks require a pinned rust-toolchain.toml.');
  }
  const common = ['--manifest-path', manifest];
  return [
    ['fmt', ...common, '--all', '--', '--check'],
    ['check', ...common, '--workspace', '--all-targets', '--locked'],
    [
      'clippy',
      ...common,
      '--workspace',
      '--all-targets',
      '--locked',
      '--',
      '-D',
      'warnings',
    ],
    ['test', ...common, '--workspace', '--locked'],
    [
      'build',
      ...common,
      '--workspace',
      '--locked',
      '--release',
      '--target',
      'wasm32v1-none',
    ],
  ];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const commands = contractChecks(repository);
  if (commands.length === 0) {
    console.log('SKIP contract checks: no Rust contract exists yet.');
  }
  for (const args of commands) {
    const result = spawnSync('cargo', args, {
      cwd: repository,
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
