import type { StellarTransactionEvidence } from '@labug/shared/v1';
/** Formatting only; no SDK, signing, RPC or balance observation occurs here. */
export function xlmFromStroops(stroops: string): string {
  if (
    !/^(0|[1-9][0-9]*)$/.test(stroops) ||
    BigInt(stroops) > 9_223_372_036_854_775_807n
  )
    throw new Error('Invalid shared stroop quantity.');
  const value = BigInt(stroops);
  return `${value / 10_000_000n}.${(value % 10_000_000n).toString().padStart(7, '0')}`;
}
export function observationComparison(
  value: Extract<StellarTransactionEvidence, { kind: 'stellar-testnet' }>,
) {
  if (value.uiOutcome === 'pending') return 'UI still pending';
  return (value.uiOutcome === 'success') ===
    (value.horizonOutcome === 'succeeded')
    ? 'Matches supplied observation'
    : 'UI / Horizon mismatch';
}
