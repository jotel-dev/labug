import {
  FuzzResultSchema,
  SeedSchema,
  type FuzzResult,
  type ScanRequest,
} from '@labug/shared/v1';
import type { ArtifactStore } from './artifacts.js';

export const FUZZ_PRNG_ALGORITHM = 'labug-splitmix64-v1' as const;

/**
 * Deterministic 64-bit SplitMix64 PRNG seeded from ScanRequest's 16-hex-char seed.
 * Pinned by FUZZ_PRNG_ALGORITHM and agent.buildCommit per docs/EVIDENCE-SPEC.md.
 */
export class SplitMix64Prng {
  #state: bigint;

  constructor(seedHex: string) {
    const valid = SeedSchema.parse(seedHex);
    this.#state = BigInt(`0x${valid}`);
  }

  nextU64(): bigint {
    this.#state = (this.#state + 0x9e3779b97f4a7c15n) & 0xffff_ffff_ffff_ffffn;
    let z = this.#state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffff_ffff_ffff_ffffn;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffff_ffff_ffff_ffffn;
    return (z ^ (z >> 31n)) & 0xffff_ffff_ffff_ffffn;
  }

  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 0) return 0;
    return Number(this.nextU64() % BigInt(maxExclusive));
  }
}

export type FuzzCategory =
  | 'empty'
  | 'boundary'
  | 'invalid-format'
  | 'oversized'
  | 'unicode'
  | 'repeated-submission';

export interface FuzzCase {
  readonly index: number;
  readonly category: FuzzCategory;
  readonly input: string;
  readonly repeatCount: number;
}

const FUZZ_CORPUS: Readonly<Record<FuzzCategory, readonly string[]>> = {
  empty: ['', '   ', '\t\n'],
  boundary: [
    '0',
    '-1',
    '0.0000001',
    '9007199254740991',
    '9007199254740992',
    '-9007199254740991',
  ],
  'invalid-format': [
    'not-a-number',
    'NaN',
    'Infinity',
    '1e999',
    'null',
    '<script>alert(1)</script>',
  ],
  oversized: ['a'.repeat(256), '9'.repeat(64), 'x/'.repeat(128)],
  unicode: ['🚀✨', 'café\u0301', '\u2603\u200d\u2695\ufe0f', 'テスト金額'],
  'repeated-submission': ['10.00', '25.50', '0.01'],
};

const CATEGORIES: readonly FuzzCategory[] = [
  'empty',
  'boundary',
  'invalid-format',
  'oversized',
  'unicode',
  'repeated-submission',
];

/** Deterministically generate bounded fuzz test inputs from a 64-bit hex seed. */
export function generateFuzzCases(seedHex: string, count: number): FuzzCase[] {
  const prng = new SplitMix64Prng(seedHex);
  const bounded = Math.min(Math.max(count, 1), 1000);
  const cases: FuzzCase[] = [];

  for (let index = 0; index < bounded; index++) {
    const category =
      CATEGORIES[
        index < CATEGORIES.length ? index : prng.nextInt(CATEGORIES.length)
      ] ?? 'empty';
    const pool = FUZZ_CORPUS[category];
    const baseInput = pool[prng.nextInt(pool.length)] ?? '';
    const suffix =
      category === 'oversized' || category === 'empty'
        ? ''
        : index >= CATEGORIES.length
          ? `-${String(prng.nextInt(10_000))}`
          : '';
    const repeatCount =
      category === 'repeated-submission' ? 2 + prng.nextInt(4) : 1;

    cases.push({
      index,
      category,
      input: `${baseInput}${suffix}`,
      repeatCount,
    });
  }
  return cases;
}

export interface FuzzTargetEvaluator {
  evaluate(testCase: FuzzCase): Promise<{
    readonly passed: boolean;
    readonly errorMessage?: string;
  }>;
}

/** Runs deterministic bounded seeded fuzzing and records reproducible output artifacts. */
export class SeededFuzzRunner {
  readonly #artifacts: ArtifactStore;

  constructor(artifacts: ArtifactStore) {
    this.#artifacts = artifacts;
  }

  async run(input: {
    readonly scanId: string;
    readonly bugId: string;
    readonly request: ScanRequest;
    readonly evaluator: FuzzTargetEvaluator;
  }): Promise<FuzzResult> {
    const count = Math.min(input.request.limits.maxFuzzCases, 1000);
    const cases = generateFuzzCases(input.request.seed, count);
    const start = Date.now();
    const failureRecords: Array<{
      readonly index: number;
      readonly category: FuzzCategory;
      readonly repeatCount: number;
      readonly errorMessage: string;
    }> = [];

    for (const testCase of cases) {
      const outcome = await input.evaluator.evaluate(testCase);
      if (!outcome.passed) {
        failureRecords.push({
          index: testCase.index,
          category: testCase.category,
          repeatCount: testCase.repeatCount,
          errorMessage: outcome.errorMessage ?? 'Fuzz assertion failed',
        });
      }
    }

    const durationMs = Math.min(Math.max(0, Date.now() - start), 600_000);
    const reportPayload = {
      algorithm: FUZZ_PRNG_ALGORITHM,
      seed: input.request.seed,
      casesExecuted: cases.length,
      failures: failureRecords.length,
      note: 'Passing bounded fuzzing does not guarantee complete correctness.',
      sampleFailures: failureRecords.slice(0, 25),
    };

    const outputArtifact = this.#artifacts.writeText(
      `${input.scanId}/${input.bugId}/fuzz-report.json`,
      JSON.stringify(reportPayload, null, 2),
      'application/json',
    );

    if (failureRecords.length === 0) {
      return FuzzResultSchema.parse({
        status: 'passed',
        seed: input.request.seed,
        casesExecuted: cases.length,
        durationMs,
        output: outputArtifact,
        failures: 0,
      });
    }

    return FuzzResultSchema.parse({
      status: 'failed',
      seed: input.request.seed,
      casesExecuted: cases.length,
      durationMs,
      output: outputArtifact,
      failures: failureRecords.length,
    });
  }
}
