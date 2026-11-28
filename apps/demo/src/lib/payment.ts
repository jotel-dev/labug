export type PaymentRequest = Readonly<{ recipient: string; amount: string }>;
export type PaymentStatus = 'succeeded' | 'failed';
export type PaymentResult =
  | Readonly<{
      mode: 'fixture';
      requestId: string;
      status: PaymentStatus;
      message: string;
    }>
  | Readonly<{
      mode: 'testnet';
      requestId: string;
      status: PaymentStatus;
      message: string;
      transactionHash: string | null;
    }>;
export type Account = Readonly<{
  id: string;
  balanceXlm: string;
  network: 'fixture' | 'testnet';
  verifiedOnChain: boolean;
}>;
/** Member 2 integration boundary. Never return keys or raw signer material. */
export interface PaymentAdapter {
  readonly mode: 'fixture' | 'testnet';
  loadAccount(): Promise<Account>;
  submit(request: PaymentRequest): Promise<PaymentResult>;
}
export const fixtureRecipient = 'fixture-recipient';
const balance = 1_000_000_000n;
export function xlmToStroops(value: string): bigint | null {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,7})?$/.test(value) || value.length > 28)
    return null;
  const [whole, fraction = ''] = value.split('.');
  if (whole === undefined) return null;
  const result = BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, '0'));
  return result > 0n && result <= 9_223_372_036_854_775_807n ? result : null;
}
export function validateForm(request: PaymentRequest): string | null {
  if (request.recipient !== fixtureRecipient)
    return 'Use the fixture recipient shown below.';
  if (xlmToStroops(request.amount) === null)
    return 'Enter a positive XLM amount with at most 7 decimal places.';
  return null;
}
/** Entirely local simulation. This module has no SDK, network or signing capability. */
export class FixturePaymentAdapter implements PaymentAdapter {
  readonly mode = 'fixture' as const;
  private submissions = 0;
  async loadAccount(): Promise<Account> {
    return {
      id: 'fixture-sender',
      balanceXlm: '100.0000000',
      network: 'fixture',
      verifiedOnChain: false,
    };
  }
  async submit(request: PaymentRequest): Promise<PaymentResult> {
    this.submissions += 1;
    const requestId = `fixture-request-${this.submissions}`;
    await new Promise<void>((resolve) => setTimeout(resolve, 500));
    if (this.submissions > 10)
      return {
        mode: 'fixture',
        requestId,
        status: 'failed',
        message:
          'Fixture session limit reached. Reload to reset the local simulation.',
      };
    const amount = xlmToStroops(request.amount);
    if (request.recipient !== fixtureRecipient || amount === null)
      return {
        mode: 'fixture',
        requestId,
        status: 'failed',
        message: 'The simulated payment was rejected: invalid payment input.',
      };
    if (amount > balance)
      return {
        mode: 'fixture',
        requestId,
        status: 'failed',
        message:
          'The simulated payment was rejected: insufficient fixture balance.',
      };
    return {
      mode: 'fixture',
      requestId,
      status: 'succeeded',
      message:
        'The local simulation accepted this payment. No transaction was submitted to Stellar.',
    };
  }
}
