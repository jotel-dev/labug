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
import { sha256Hex } from '@labug/shared/node';
import {
  DEFAULT_SOROBAN_RPC_URL,
  DEPLOYED_TESTNET_CONTRACT_ID,
  StellarAdapterError,
  TESTNET_NETWORK_PASSPHRASE,
} from './index.js';

/** Native XLM Stellar Asset Contract on Stellar Testnet. */
export const TESTNET_XLM_SAC_ID =
  'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

export const DEFAULT_REPAIR_PRICE_STROOPS = '50000000'; // 5.0000000 XLM
export const DEFAULT_DISPUTE_WINDOW_SECONDS = 3600; // 1 hour

export interface EscrowOrderParams {
  readonly orderId: string;
  readonly developerAccount: string;
  readonly providerAccount: string;
  readonly tokenAddress: string;
  readonly amountStroops: string;
  readonly scanId: string;
  readonly bugId: string;
  readonly repoUrl: string;
  readonly baseCommit: string;
  readonly reproHash: string;
  readonly deadlineUnixSeconds: number;
}

export interface OnChainEscrowOrder {
  readonly orderIdHex: string;
  readonly developer: string;
  readonly provider: string;
  readonly token: string;
  readonly amount: string;
  readonly deadline: string;
  readonly status:
    | 'Funded'
    | 'EvidenceSubmitted'
    | 'Disputed'
    | 'Settled'
    | 'Refunded';
  readonly evidenceProofHash: string | null;
  readonly patchHash: string | null;
}

function assertContractId(id: string, label: string): void {
  if (!StrKey.isValidContract(id)) {
    throw new StellarAdapterError(
      'INVALID_INPUT',
      `Invalid ${label} contract ID.`,
    );
  }
}

function assertAccountId(id: string, label: string): void {
  if (!StrKey.isValidEd25519PublicKey(id)) {
    throw new StellarAdapterError(
      'INVALID_INPUT',
      `Invalid ${label} account ID.`,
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

function hashIdToBytes32(id: string): Buffer {
  return Buffer.from(sha256Hex(Buffer.from(id, 'utf8')), 'hex');
}

function decodeOrderStatus(raw: unknown): OnChainEscrowOrder['status'] {
  if (typeof raw === 'number') {
    switch (raw) {
      case 1:
        return 'Funded';
      case 2:
        return 'EvidenceSubmitted';
      case 3:
        return 'Disputed';
      case 4:
        return 'Settled';
      case 5:
        return 'Refunded';
      default:
        break;
    }
  }
  throw new StellarAdapterError('RPC_ERROR', 'Unexpected Escrow OrderStatus.');
}

/**
 * Non-custodial Soroban client for LabugEscrow.
 * Builds unsigned XDR transactions for browser wallet signing — never handles secret keys.
 */
export class SorobanEscrowClient {
  readonly #server: rpc.Server;
  readonly #contract: Contract;
  readonly #networkPassphrase: string;

  constructor(options: {
    readonly escrowContractId: string;
    readonly rpcUrl?: string;
    readonly networkPassphrase?: string;
  }) {
    assertContractId(options.escrowContractId, 'escrowContractId');
    this.#server = new rpc.Server(options.rpcUrl ?? DEFAULT_SOROBAN_RPC_URL);
    this.#contract = new Contract(options.escrowContractId);
    this.#networkPassphrase =
      options.networkPassphrase ?? TESTNET_NETWORK_PASSPHRASE;
  }

  async #prepareUnsignedTx(
    sourceAccount: string,
    operation: xdr.Operation,
  ): Promise<string> {
    assertAccountId(sourceAccount, 'sourceAccount');
    const account = await this.#server.getAccount(sourceAccount);
    const tx = new TransactionBuilder(account, {
      fee: '100000',
      networkPassphrase: this.#networkPassphrase,
    })
      .addOperation(operation)
      .setTimeout(300)
      .build();
    const prepared = await this.#server.prepareTransaction(tx);
    return prepared.toXDR();
  }

  async buildFundOrderTx(params: EscrowOrderParams): Promise<string> {
    assertAccountId(params.developerAccount, 'developerAccount');
    assertAccountId(params.providerAccount, 'providerAccount');
    assertContractId(params.tokenAddress, 'tokenAddress');
    if (!/^[1-9][0-9]{0,18}$/.test(params.amountStroops)) {
      throw new StellarAdapterError(
        'INVALID_INPUT',
        'Amount must be a positive integer string.',
      );
    }
    const orderBytes = hashIdToBytes32(params.orderId);
    const scanBytes = hashIdToBytes32(params.scanId);
    const bugBytes = hashIdToBytes32(params.bugId);
    const repoBytes = hashIdToBytes32(params.repoUrl);
    const commitBytes = hexToBytes(params.baseCommit, 20, 'baseCommit');
    const reproBytes = hexToBytes(params.reproHash, 32, 'reproHash');

    return this.#prepareUnsignedTx(
      params.developerAccount,
      this.#contract.call(
        'create_and_fund',
        nativeToScVal(orderBytes, { type: 'bytes' }),
        new Address(params.developerAccount).toScVal(),
        new Address(params.providerAccount).toScVal(),
        new Address(params.tokenAddress).toScVal(),
        nativeToScVal(BigInt(params.amountStroops), { type: 'i128' }),
        nativeToScVal(scanBytes, { type: 'bytes' }),
        nativeToScVal(bugBytes, { type: 'bytes' }),
        nativeToScVal(repoBytes, { type: 'bytes' }),
        nativeToScVal(commitBytes, { type: 'bytes' }),
        nativeToScVal(reproBytes, { type: 'bytes' }),
        nativeToScVal(BigInt(params.deadlineUnixSeconds), { type: 'u64' }),
      ),
    );
  }

  async buildAcceptAndSettleTx(
    developerAccount: string,
    orderId: string,
  ): Promise<string> {
    const orderBytes = hashIdToBytes32(orderId);
    return this.#prepareUnsignedTx(
      developerAccount,
      this.#contract.call(
        'accept_and_settle',
        nativeToScVal(orderBytes, { type: 'bytes' }),
      ),
    );
  }

  async buildDisputeTx(
    developerAccount: string,
    orderId: string,
  ): Promise<string> {
    const orderBytes = hashIdToBytes32(orderId);
    return this.#prepareUnsignedTx(
      developerAccount,
      this.#contract.call(
        'dispute',
        nativeToScVal(orderBytes, { type: 'bytes' }),
      ),
    );
  }

  async buildRefundExpiredTx(
    developerAccount: string,
    orderId: string,
  ): Promise<string> {
    const orderBytes = hashIdToBytes32(orderId);
    return this.#prepareUnsignedTx(
      developerAccount,
      this.#contract.call(
        'refund_expired',
        nativeToScVal(orderBytes, { type: 'bytes' }),
      ),
    );
  }

  async getOrder(orderId: string): Promise<OnChainEscrowOrder | null> {
    const orderBytes = hashIdToBytes32(orderId);
    const simKey = Keypair.random().publicKey();
    const account = await this.#server.getAccount(simKey).catch(() => ({
      accountId: () => simKey,
      sequenceNumber: () => '0',
      incrementSequenceNumber: () => {},
    }));
    const tx = new TransactionBuilder(account, {
      fee: '100',
      networkPassphrase: this.#networkPassphrase,
    })
      .addOperation(
        this.#contract.call(
          'get_order',
          nativeToScVal(orderBytes, { type: 'bytes' }),
        ),
      )
      .setTimeout(30)
      .build();
    const sim = await this.#server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim) || !sim.result) {
      throw new StellarAdapterError(
        'SIMULATION_FAILED',
        'Failed to query escrow order.',
      );
    }
    const raw: unknown = scValToNative(sim.result.retval);
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'object') {
      throw new StellarAdapterError(
        'RPC_ERROR',
        'Invalid escrow order response.',
      );
    }
    const fields = raw as Record<string, unknown>;
    return {
      orderIdHex: orderBytes.toString('hex'),
      developer: String(fields['developer']),
      provider: String(fields['provider']),
      token: String(fields['token']),
      amount: String(fields['amount']),
      deadline: String(fields['deadline']),
      status: decodeOrderStatus(fields['status']),
      evidenceProofHash:
        fields['evidence_proof_hash'] instanceof Uint8Array
          ? Buffer.from(fields['evidence_proof_hash']).toString('hex')
          : null,
      patchHash:
        fields['patch_hash'] instanceof Uint8Array
          ? Buffer.from(fields['patch_hash']).toString('hex')
          : null,
    };
  }

  async verifyOrderTransaction(params: {
    readonly orderId: string;
    readonly transactionHash: string;
    readonly expectedStatus: OnChainEscrowOrder['status'];
    readonly expectedToken: string;
    readonly expectedAmount: string;
    readonly expectedProvider: string;
    readonly expectedDeveloper: string | null;
  }): Promise<
    { readonly ok: true } | { readonly ok: false; readonly reason: string }
  > {
    const tx = await this.#server.getTransaction(params.transactionHash);
    if (tx.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      return {
        ok: false,
        reason: `Stellar transaction status is ${tx.status}, expected SUCCESS.`,
      };
    }
    const order = await this.getOrder(params.orderId);
    if (!order) {
      return {
        ok: false,
        reason: 'Repair order not found on LabugEscrow contract.',
      };
    }
    if (order.status !== params.expectedStatus) {
      return {
        ok: false,
        reason: `On-chain order status is ${order.status}, expected ${params.expectedStatus}.`,
      };
    }
    if (order.token !== params.expectedToken) {
      return { ok: false, reason: 'On-chain token address mismatch.' };
    }
    if (order.amount !== params.expectedAmount) {
      return { ok: false, reason: 'On-chain escrow amount mismatch.' };
    }
    if (order.provider !== params.expectedProvider) {
      return { ok: false, reason: 'On-chain provider address mismatch.' };
    }
    if (
      params.expectedDeveloper &&
      order.developer !== params.expectedDeveloper
    ) {
      return { ok: false, reason: 'On-chain developer address mismatch.' };
    }
    return { ok: true };
  }
}

export { DEPLOYED_TESTNET_CONTRACT_ID };
