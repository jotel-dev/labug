import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FixturePaymentAdapter,
  fixtureRecipient,
  xlmToStroops,
} from './payment.ts';
test('XLM arithmetic is exact at stroop precision', () => {
  assert.equal(xlmToStroops('0.0000001'), 1n);
  assert.equal(xlmToStroops('100.1234567'), 1_001_234_567n);
  for (const input of [
    '0',
    '-1',
    '1e2',
    'NaN',
    'Infinity',
    '0.00000001',
    '1.2.3',
    '99999999999999999999999999999999',
  ])
    assert.equal(xlmToStroops(input), null, input);
});
test('fixture account is explicitly not verified on chain', async () => {
  const adapter = new FixturePaymentAdapter();
  assert.deepEqual(await adapter.loadAccount(), {
    id: 'fixture-sender',
    balanceXlm: '100.0000000',
    network: 'fixture',
    verifiedOnChain: false,
  });
});
test('fixture results never fabricate transaction hashes', async () => {
  const adapter = new FixturePaymentAdapter();
  const success = await adapter.submit({
    recipient: fixtureRecipient,
    amount: '1',
  });
  const failed = await adapter.submit({
    recipient: fixtureRecipient,
    amount: '101',
  });
  assert.equal(success.status, 'succeeded');
  assert.equal(failed.status, 'failed');
  for (const result of [success, failed]) {
    assert.equal(result.mode, 'fixture');
    assert.equal('transactionHash' in result, false);
  }
});
test('authoritative adapter rejects invalid amounts independently of UI', async () => {
  const result = await new FixturePaymentAdapter().submit({
    recipient: fixtureRecipient,
    amount: '-1',
  });
  assert.equal(result.status, 'failed');
});
