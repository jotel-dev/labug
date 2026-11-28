import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  StellarTransactionEvidenceSchema,
  TESTNET_PASSPHRASE,
} from '@labug/shared/v1';
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
import { observationComparison, xlmFromStroops } from './stellar-view.ts';
test('Stellar display formatting keeps full stroop precision without number rounding', () => {
  assert.equal(xlmFromStroops('1'), '0.0000001');
  assert.equal(xlmFromStroops('9223372036854775807'), '922337203685.4775807');
  assert.throws(() => xlmFromStroops('9223372036854775808'));
  assert.throws(() => xlmFromStroops('1.5'));
});
test('supplied Horizon and UI outcomes retain mismatch and pending semantics (structural test sentinels)', () => {
  const record = StellarTransactionEvidenceSchema.parse({
    kind: 'stellar-testnet',
    networkPassphrase: TESTNET_PASSPHRASE,
    transactionHash: '0'.repeat(64),
    ledger: 1,
    observedAt: '2026-11-28T00:00:00.000Z',
    sourceAccount: 'G' + 'A'.repeat(55),
    balanceBeforeStroops: '100',
    balanceAfterStroops: '99',
    horizonOutcome: 'failed',
    uiOutcome: 'success',
    horizonResponse: fixtures.proof.manifest.reproduction.baseline.output,
  });
  assert.equal(record.kind, 'stellar-testnet');
  if (record.kind !== 'stellar-testnet') throw new Error('Invalid test branch');
  assert.equal(observationComparison(record), 'UI / Horizon mismatch');
  assert.equal(
    observationComparison({ ...record, uiOutcome: 'pending' }),
    'UI still pending',
  );
  assert.equal(
    observationComparison({ ...record, uiOutcome: 'failure' }),
    'Matches supplied observation',
  );
});
