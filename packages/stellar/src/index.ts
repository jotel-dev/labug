import {
  createPrivateKey,
  createPublicKey,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'node:crypto';
import {
  Address,
  Contract,
  Keypair,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import {
  AttestableManifestSchema,
  DetachedSignatureSchema,
  ProofReceiptSchema,
  SCHEMA_VERSION,
  Sha256Schema,
  TESTNET_PASSPHRASE,
  evidenceSigningMessage,
  type DetachedSignature,
  type EvidenceManifest,
  type ProofReceipt,
  type RegistryRecord,
  type StellarAttestor,
  type StellarRegistryReader,
  type TrustedEvidenceSigner,
} from '@labug/shared/v1';
import { hashManifest, sha256Hex } from '@labug/shared/node';

export const TESTNET_NETWORK_PASSPHRASE = TESTNET_PASSPHRASE;
export const DEFAULT_SOROBAN_RPC_URL = 'https://soroban-testnet.stellar.org';
export const DEFAULT_HORIZON_URL = 'https://horizon-testnet.stellar.org';
export const DEPLOYED_TESTNET_CONTRACT_ID =
  'CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ';

export type StellarAdapterErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'AGENT_NOT_REGISTERED'
  | 'PROOF_ALREADY_REGISTERED'
  | 'SIMULATION_FAILED'
  | 'SUBMISSION_FAILED'
  | 'RPC_ERROR';

export class StellarAdapterError extends Error {
  readonly code: StellarAdapterErrorCode;

  constructor(code: StellarAdapterErrorCode, message: string) {
    super(message);
    this.name = 'StellarAdapterError';
    this.code = code;
  }
}

function assertContractId(contractId: string): void {
  if (!StrKey.isValidContract(contractId)) {
    throw new StellarAdapterError(
      'INVALID_INPUT',
      'Invalid Soroban contract ID.',
    );
  }
}

function assertAccountId(accountId: string): void {
  if (!StrKey.isValidEd25519PublicKey(accountId)) {
    throw new StellarAdapterError(
      'INVALID_INPUT',
      'Invalid Stellar Ed25519 account ID.',
    );
  }
}

function hexToBytes(hex: string, expectedBytes: number, label: string): Buffer {
  const normalized = hex.toLowerCase();
  if (
    !new RegExp(`^[0-9a-f]{${String(expectedBytes * 2)}}$`).test(normalized)
  ) {
    throw new StellarAdapterError(
      'INVALID_INPUT',
      `${label} must be ${String(expectedBytes)} bytes of lowercase hex.`,
    );
  }
  return Buffer.from(normalized, 'hex');
}

function toHex(value: unknown, expectedBytes: number): string {
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    const buf = Buffer.from(value);
    if (buf.length !== expectedBytes) {
      throw new StellarAdapterError(
        'RPC_ERROR',
        'Unexpected byte length from Soroban record.',
      );
    }
    return buf.toString('hex');
  }
  throw new StellarAdapterError(
    'RPC_ERROR',
    'Unexpected binary encoding from Soroban record.',
  );
}

/** Decode a Soroban `Record` ScVal struct into the shared wire `RegistryRecord`. */
export function decodeRegistryRecord(
  scVal: xdr.ScVal,
  expectedRecordIdHex: string,
): RegistryRecord | null {
  const raw: unknown = scValToNative(scVal);
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw !== 'object') {
    throw new StellarAdapterError(
      'RPC_ERROR',
      'Expected Soroban struct for RegistryRecord.',
    );
  }
  const fields = raw as Record<string, unknown>;
  const agent = fields['agent'];
  const repoId = toHex(fields['repo_id'], 32);
  const commit = toHex(fields['commit'], 20);
  const proofHash = toHex(fields['proof_hash'], 32);
  const ledger = fields['ledger'];
  const timestamp = fields['timestamp'];
  if (
    typeof agent !== 'string' ||
    typeof ledger !== 'number' ||
    (typeof timestamp !== 'bigint' && typeof timestamp !== 'number')
  ) {
    throw new StellarAdapterError(
      'RPC_ERROR',
      'Incomplete RegistryRecord returned by Soroban.',
    );
  }
  assertAccountId(agent);
  return {
    recordId: expectedRecordIdHex,
    agentAccount: agent,
    repoId,
    commit,
    proofHash,
    ledger,
    timestampSeconds: String(timestamp),
  };
}

export interface SorobanReaderOptions {
  readonly rpcUrl?: string;
  readonly contractId?: string;
  readonly networkPassphrase?: string;
  readonly simulationAccount?: string;
}

/** Read-only Soroban RPC client for LabugRegistry. Never maps RPC errors into true/empty success. */
export class SorobanRegistryReader implements StellarRegistryReader {
  readonly #server: rpc.Server;
  readonly #contract: Contract;
  readonly #networkPassphrase: string;
  readonly #simulationAccount: string;

  constructor(options: SorobanReaderOptions = {}) {
    const rpcUrl = options.rpcUrl ?? DEFAULT_SOROBAN_RPC_URL;
    const contractId = options.contractId ?? DEPLOYED_TESTNET_CONTRACT_ID;
    assertContractId(contractId);
    this.#networkPassphrase =
      options.networkPassphrase ?? TESTNET_NETWORK_PASSPHRASE;
    this.#simulationAccount =
      options.simulationAccount ?? Keypair.random().publicKey();
    assertAccountId(this.#simulationAccount);
    this.#server = new rpc.Server(rpcUrl);
    this.#contract = new Contract(contractId);
  }

  async #simulateRead(operation: xdr.Operation): Promise<xdr.ScVal> {
    const source = await this.#server
      .getAccount(this.#simulationAccount)
      .catch(() => {
        // Simulation only requires a syntactically valid source account sequence.
        return new (class {
          accountId() {
            return this.#id;
          }
          sequenceNumber() {
            return '0';
          }
          incrementSequenceNumber() {}
          readonly #id: string;
          constructor(id: string) {
            this.#id = id;
          }
        })(this.#simulationAccount);
      });
    const tx = new TransactionBuilder(source, {
      fee: '100',
      networkPassphrase: this.#networkPassphrase,
    })
      .addOperation(operation)
      .setTimeout(30)
      .build();
    const sim = await this.#server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      throw new StellarAdapterError('SIMULATION_FAILED', sim.error);
    }
    if (!sim.result) {
      throw new StellarAdapterError(
        'RPC_ERROR',
        'Soroban simulation returned no result.',
      );
    }
    return sim.result.retval;
  }

  async getRecord(recordId: string): Promise<RegistryRecord | null> {
    const recordBytes = hexToBytes(recordId, 32, 'recordId');
    const retval = await this.#simulateRead(
      this.#contract.call(
        'get_record',
        nativeToScVal(recordBytes, { type: 'bytes' }),
      ),
    );
    return decodeRegistryRecord(retval, recordId.toLowerCase());
  }

  async verify(
    recordId: string,
    repoId: string,
    commit: string,
  ): Promise<boolean> {
    const recordBytes = hexToBytes(recordId, 32, 'recordId');
    const repoBytes = hexToBytes(repoId, 32, 'repoId');
    const commitBytes = hexToBytes(commit, 20, 'commit');
    const retval = await this.#simulateRead(
      this.#contract.call(
        'verify',
        nativeToScVal(recordBytes, { type: 'bytes' }),
        nativeToScVal(repoBytes, { type: 'bytes' }),
        nativeToScVal(commitBytes, { type: 'bytes' }),
      ),
    );
    const native: unknown = scValToNative(retval);
    if (typeof native !== 'boolean') {
      throw new StellarAdapterError(
        'RPC_ERROR',
        'Expected boolean from verify().',
      );
    }
    return native;
  }

  async agentStats(agentAccount: string): Promise<string> {
    assertAccountId(agentAccount);
    const retval = await this.#simulateRead(
      this.#contract.call('agent_stats', new Address(agentAccount).toScVal()),
    );
    const native: unknown = scValToNative(retval);
    if (typeof native !== 'bigint' && typeof native !== 'number') {
      throw new StellarAdapterError(
        'RPC_ERROR',
        'Expected u64 from agent_stats().',
      );
    }
    return String(native);
  }
}

const ED25519_PKCS8_PREFIX = Buffer.from(
  '302e020100300506032b657004220420',
  'hex',
);
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Trusted Ed25519 signer for Labug canonical 50-byte evidence signing messages. */
export class NodeTrustedEvidenceSigner implements TrustedEvidenceSigner {
  readonly #privateKey: ReturnType<typeof createPrivateKey>;
  readonly #publicKeyHex: string;

  constructor(privateKeySeedHex: string) {
    const seed = hexToBytes(privateKeySeedHex, 32, 'privateKeySeedHex');
    this.#privateKey = createPrivateKey({
      key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]),
      format: 'der',
      type: 'pkcs8',
    });
    const spki = createPublicKey(this.#privateKey).export({
      format: 'der',
      type: 'spki',
    });
    this.#publicKeyHex = Buffer.from(spki)
      .subarray(ED25519_SPKI_PREFIX.length)
      .toString('hex');
  }

  get publicKeyHex(): string {
    return this.#publicKeyHex;
  }

  async signEvidenceDigest(digestHex: string): Promise<DetachedSignature> {
    const validHash = Sha256Schema.parse(digestHex.toLowerCase());
    const message = evidenceSigningMessage(validHash);
    const sig = cryptoSign(null, message, this.#privateKey);
    return DetachedSignatureSchema.parse({
      algorithm: 'ed25519',
      publicKeyHex: this.#publicKeyHex,
      signatureHex: sig.toString('hex'),
      signedHash: validHash,
    });
  }
}

/** Verify a detached Ed25519 signature over the canonical 50-byte signing message. */
export function verifyEvidenceSignature(signature: DetachedSignature): boolean {
  const parsed = DetachedSignatureSchema.safeParse(signature);
  if (!parsed.success) return false;
  const publicKeyDer = Buffer.concat([
    ED25519_SPKI_PREFIX,
    Buffer.from(parsed.data.publicKeyHex, 'hex'),
  ]);
  const key = createPublicKey({
    key: publicKeyDer,
    format: 'der',
    type: 'spki',
  });
  const message = evidenceSigningMessage(parsed.data.signedHash);
  return cryptoVerify(
    null,
    message,
    key,
    Buffer.from(parsed.data.signatureHex, 'hex'),
  );
}

export interface SorobanAttestorOptions {
  readonly agentSecret: string;
  readonly contractId?: string;
  readonly rpcUrl?: string;
  readonly networkPassphrase?: string;
}

/** Trusted Soroban testnet attestor. Keys stay inside this boundary. */
export class SorobanStellarAttestor implements StellarAttestor {
  readonly #keypair: Keypair;
  readonly #contractId: string;
  readonly #server: rpc.Server;
  readonly #contract: Contract;
  readonly #networkPassphrase: string;

  constructor(options: SorobanAttestorOptions) {
    if (!StrKey.isValidEd25519SecretSeed(options.agentSecret)) {
      throw new StellarAdapterError(
        'INVALID_INPUT',
        'Invalid Stellar secret seed.',
      );
    }
    this.#keypair = Keypair.fromSecret(options.agentSecret);
    this.#contractId = options.contractId ?? DEPLOYED_TESTNET_CONTRACT_ID;
    assertContractId(this.#contractId);
    this.#networkPassphrase =
      options.networkPassphrase ?? TESTNET_NETWORK_PASSPHRASE;
    this.#server = new rpc.Server(options.rpcUrl ?? DEFAULT_SOROBAN_RPC_URL);
    this.#contract = new Contract(this.#contractId);
  }

  get agentAccount(): string {
    return this.#keypair.publicKey();
  }

  async attest(
    manifest: EvidenceManifest,
    signature: DetachedSignature,
  ): Promise<Extract<ProofReceipt, { kind: 'stellar-testnet' }>> {
    const validManifest = AttestableManifestSchema.parse(manifest);
    const digest = hashManifest(validManifest);
    if (signature.signedHash !== digest) {
      throw new StellarAdapterError(
        'INVALID_INPUT',
        'Signature signedHash does not match manifest digest.',
      );
    }
    if (!verifyEvidenceSignature(signature)) {
      throw new StellarAdapterError(
        'INVALID_INPUT',
        'Detached Ed25519 signature verification failed.',
      );
    }
    const repoBytes = hexToBytes(
      sha256Hex(Buffer.from(validManifest.repository.url, 'utf8')),
      32,
      'repoId',
    );
    const commitBytes = hexToBytes(
      validManifest.repository.baseCommit,
      20,
      'commit',
    );
    const proofBytes = hexToBytes(digest, 32, 'proofHash');

    const account = await this.#server.getAccount(this.#keypair.publicKey());
    const tx = new TransactionBuilder(account, {
      fee: '100000',
      networkPassphrase: this.#networkPassphrase,
    })
      .addOperation(
        this.#contract.call(
          'attest',
          new Address(this.#keypair.publicKey()).toScVal(),
          nativeToScVal(repoBytes, { type: 'bytes' }),
          nativeToScVal(commitBytes, { type: 'bytes' }),
          nativeToScVal(proofBytes, { type: 'bytes' }),
        ),
      )
      .setTimeout(30)
      .build();

    const prepared = await this.#server.prepareTransaction(tx);
    prepared.sign(this.#keypair);
    const sendRes = await this.#server.sendTransaction(prepared);
    if (sendRes.status === 'ERROR') {
      throw new StellarAdapterError(
        'SUBMISSION_FAILED',
        'Transaction rejected by Soroban RPC.',
      );
    }

    let result = await this.#server.getTransaction(sendRes.hash);
    const deadline = Date.now() + 30_000;
    while (
      result.status === rpc.Api.GetTransactionStatus.NOT_FOUND &&
      Date.now() < deadline
    ) {
      await new Promise((r) => setTimeout(r, 1000));
      result = await this.#server.getTransaction(sendRes.hash);
    }
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new StellarAdapterError(
        'SUBMISSION_FAILED',
        `Transaction failed with status ${result.status}.`,
      );
    }

    const receipt = ProofReceiptSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      kind: 'stellar-testnet',
      manifestKind: validManifest.kind,
      proofId: digest,
      recordId: digest,
      transactionHash: sendRes.hash,
      contractId: this.#contractId,
      networkPassphrase: TESTNET_NETWORK_PASSPHRASE,
      ledger: result.ledger,
      registeredAt: new Date(Number(result.createdAt) * 1000).toISOString(),
      agentAccount: this.#keypair.publicKey(),
      signature,
    });
    if (receipt.kind !== 'stellar-testnet') {
      throw new StellarAdapterError('RPC_ERROR', 'Unexpected receipt kind.');
    }
    return receipt;
  }
}

export * from './escrow.js';
