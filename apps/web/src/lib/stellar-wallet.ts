/** Non-custodial Stellar Testnet wallet adapter (Freighter extension). Never requests secret keys. */

export const STELLAR_TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';
export const HORIZON_TESTNET_URL = 'https://horizon-testnet.stellar.org';

export interface FreighterBridge {
  isConnected?: () => Promise<{ isConnected: boolean }>;
  requestAccess?: () => Promise<{ address?: string; error?: string }>;
  getAddress?: () => Promise<{ address?: string; error?: string }>;
  signTransaction?: (
    xdr: string,
    opts: { networkPassphrase: string; address?: string },
  ) => Promise<{ signedTxXdr?: string; error?: string }>;
}

declare global {
  interface Window {
    freighterApi?: FreighterBridge;
  }
}

export interface WalletConnection {
  readonly address: string;
  readonly xlmBalance: string | null;
}

export function isFreighterAvailable(): boolean {
  return (
    typeof window !== 'undefined' && typeof window.freighterApi === 'object'
  );
}

export async function fetchTestnetXlmBalance(
  address: string,
): Promise<string | null> {
  try {
    const res = await fetch(
      `${HORIZON_TESTNET_URL}/accounts/${encodeURIComponent(address)}`,
      {
        cache: 'no-store',
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      balances?: Array<{ asset_type?: string; balance?: string }>;
    };
    const native = data.balances?.find((b) => b.asset_type === 'native');
    return native?.balance ?? '0.0000000';
  } catch {
    return null;
  }
}

export async function connectStellarWallet(): Promise<WalletConnection> {
  const api = typeof window !== 'undefined' ? window.freighterApi : undefined;
  if (!api?.requestAccess) {
    throw new Error(
      'Freighter wallet extension not detected. Install Freighter and switch to Stellar Testnet.',
    );
  }
  const access = await api.requestAccess();
  if (access.error || !access.address) {
    throw new Error(access.error ?? 'Wallet connection was declined.');
  }
  const xlmBalance = await fetchTestnetXlmBalance(access.address);
  return { address: access.address, xlmBalance };
}

export async function signTestnetXdr(
  xdr: string,
  address: string,
): Promise<string> {
  const api = typeof window !== 'undefined' ? window.freighterApi : undefined;
  if (!api?.signTransaction) {
    throw new Error('Freighter signTransaction API is unavailable.');
  }
  const res = await api.signTransaction(xdr, {
    networkPassphrase: STELLAR_TESTNET_PASSPHRASE,
    address,
  });
  if (res.error || !res.signedTxXdr) {
    throw new Error(res.error ?? 'Transaction signing was cancelled.');
  }
  return res.signedTxXdr;
}
