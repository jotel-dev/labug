import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
/** Fixed public synthetic files only; never a user-selected filesystem/artifact endpoint. */
export async function fixtureAssets(): Promise<Record<string, string>> {
  const paths = [
    'fixture-reproduction.ts',
    'fixture-regression.ts',
    'SIMULATED-fail.txt',
    'SIMULATED-pass.txt',
    'SIMULATED-fuzz.json',
  ];
  return Object.fromEntries(
    await Promise.all(
      paths.map(async (name) => [
        `artifacts/${name}`,
        await readFile(
          join(process.cwd(), '../../packages/shared/fixtures/artifacts', name),
          'utf8',
        ),
      ]),
    ),
  );
}
