import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simulatedPaymentEvidence } from './evidence.ts';
import { FixturePaymentAdapter, fixtureRecipient } from './payment.ts';

test('fixture outcomes map to shared simulated evidence without a transaction hash', async () => {
  const adapter = new FixturePaymentAdapter();
  for (const [amount, outcome] of [
    ['1', 'simulated-success'],
    ['101', 'simulated-failure'],
  ] as const) {
    const evidence = simulatedPaymentEvidence(
      await adapter.submit({ recipient: fixtureRecipient, amount }),
    );
    assert.equal(evidence.kind, 'simulated');
    assert.equal(evidence.label, 'fixture');
    assert.equal(evidence.outcome, outcome);
    assert.equal('transactionHash' in evidence, false);
  }
});

test('a testnet-shaped result cannot be promoted to a simulated observation', () => {
  assert.throws(
    () =>
      simulatedPaymentEvidence({
        mode: 'testnet',
        requestId: 'fixture-rejected',
        status: 'failed',
        message: 'Synthetic shape only; no transaction was submitted.',
        transactionHash: null,
      }),
    /Only hash-free fixture results/,
  );
});
