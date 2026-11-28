import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { Address, Keypair, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import {
  DEPLOYED_TESTNET_CONTRACT_ID,
  NodeTrustedEvidenceSigner,
  SorobanRegistryReader,
  StellarAdapterError,
  decodeRegistryRecord,
  verifyEvidenceSignature,
} from '../dist/index.js';

test('NodeTrustedEvidenceSigner signs 50-byte canonical digest and rejects tampered hashes', async () => {
  const seed = '11'.repeat(32);
  const signer = new NodeTrustedEvidenceSigner(seed);
  const digest = 'ab'.repeat(32);
  const sig = await signer.signEvidenceDigest(digest);

  assert.equal(sig.algorithm, 'ed25519');
  assert.equal(sig.publicKeyHex, signer.publicKeyHex);
  assert.equal(sig.signedHash, digest);
  assert.equal(verifyEvidenceSignature(sig), true);

  assert.equal(
    verifyEvidenceSignature({ ...sig, signedHash: 'cd'.repeat(32) }),
    false,
  );
});

test('SorobanRegistryReader rejects invalid contract IDs and accounts before RPC', async () => {
  assert.throws(
    () => new SorobanRegistryReader({ contractId: 'INVALID' }),
    (err) => err instanceof StellarAdapterError && err.code === 'INVALID_INPUT',
  );
  const reader = new SorobanRegistryReader({
    contractId: DEPLOYED_TESTNET_CONTRACT_ID,
  });
  await assert.rejects(
    () => reader.agentStats('INVALID_ACCOUNT'),
    (err) => err instanceof StellarAdapterError && err.code === 'INVALID_INPUT',
  );
});

test('decodeRegistryRecord decodes Soroban Record struct and preserves u64 timestamp as string', () => {
  const agent = Keypair.random().publicKey();
  const repoBytes = Buffer.alloc(32, 0x01);
  const commitBytes = Buffer.alloc(20, 0x02);
  const proofBytes = Buffer.alloc(32, 0x03);
  const scStruct = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('agent'),
      val: new Address(agent).toScVal(),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('commit'),
      val: nativeToScVal(commitBytes, { type: 'bytes' }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('ledger'),
      val: nativeToScVal(5970876, { type: 'u32' }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('proof_hash'),
      val: nativeToScVal(proofBytes, { type: 'bytes' }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('repo_id'),
      val: nativeToScVal(repoBytes, { type: 'bytes' }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('timestamp'),
      val: nativeToScVal(1795878024n, { type: 'u64' }),
    }),
  ]);

  const decoded = decodeRegistryRecord(scStruct, proofBytes.toString('hex'));
  assert.ok(decoded);
  assert.equal(decoded.agentAccount, agent);
  assert.equal(decoded.repoId, '01'.repeat(32));
  assert.equal(decoded.commit, '02'.repeat(20));
  assert.equal(decoded.proofHash, '03'.repeat(32));
  assert.equal(decoded.ledger, 5970876);
  assert.equal(decoded.timestampSeconds, '1795878024');
  assert.equal(
    decodeRegistryRecord(xdr.ScVal.scvVoid(), '03'.repeat(32)),
    null,
  );
});
