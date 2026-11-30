'use client';

import { useState } from 'react';
import { ArrowUpRight, ShieldCheck, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/status';
import {
  connectStellarWallet,
  isFreighterAvailable,
  type WalletConnection,
} from '@/lib/stellar-wallet';
import type { SourceMode } from '@/lib/product-services';

const REGISTRY_CONTRACT_ID =
  'CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ';

export function EscrowPanel({
  bugId,
  source,
  hasReproduction,
  hasSabotagePass,
}: {
  bugId: string;
  source: SourceMode;
  hasReproduction: boolean;
  hasSabotagePass: boolean;
}) {
  const [wallet, setWallet] = useState<WalletConnection | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  async function handleConnect() {
    setConnecting(true);
    setWalletError(null);
    try {
      const connected = await connectStellarWallet();
      setWallet(connected);
    } catch (err) {
      setWalletError(
        err instanceof Error ? err.message : 'Unable to connect wallet.',
      );
    } finally {
      setConnecting(false);
    }
  }

  return (
    <section aria-labelledby="escrow-title" className="mt-10 border-t pt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
          <h2 id="escrow-title" className="text-sm font-semibold">
            Pay Per Verified Fix · Stellar Testnet Escrow
          </h2>
        </div>
        <Status tone={source === 'fixture' ? 'warning' : 'neutral'}>
          {source === 'fixture'
            ? 'Simulated pricing preview'
            : 'Testnet escrow'}
        </Status>
      </div>

      <p className="max-w-2xl text-xs leading-6 text-muted-foreground">
        Scanning and bug discovery are free. Funds lock in{' '}
        <span className="font-mono">LabugEscrow</span> and release only after
        4-stage sabotage validation (
        <span className="font-mono">FAIL → PASS → FAIL → PASS</span>) and
        developer acceptance. Failed or expired orders refund automatically.
      </p>

      <dl className="mt-4 grid gap-4 border-y py-4 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Verified fix price</dt>
          <dd className="mt-1 font-mono font-medium">
            5.00 XLM (50,000,000 stroops)
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Network &amp; token</dt>
          <dd className="mt-1 font-mono">Stellar Testnet · Native XLM SAC</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Dispute window</dt>
          <dd className="mt-1 font-mono">3,600s (1 hour bounded)</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Verification gate</dt>
          <dd className="mt-1 font-mono">
            {hasSabotagePass
              ? '4-stage sabotage passed'
              : hasReproduction
                ? 'Reproduction bound'
                : 'Awaiting reproduction'}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {wallet ? (
          <div className="flex flex-wrap items-center gap-3 rounded border px-3 py-2 text-xs">
            <Wallet className="size-3.5 text-primary" aria-hidden="true" />
            <span className="font-mono">
              {wallet.address.slice(0, 6)}…{wallet.address.slice(-6)}
            </span>
            <span className="text-muted-foreground">
              Balance: {wallet.xlmBalance ?? 'unavailable'} XLM
            </span>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={connecting}
            onClick={handleConnect}
          >
            <Wallet className="size-3.5" aria-hidden="true" />
            {connecting ? 'Connecting…' : 'Connect Freighter (Testnet)'}
          </Button>
        )}

        <Button
          type="button"
          size="sm"
          disabled={!wallet || source === 'fixture'}
          title={
            source === 'fixture'
              ? 'Escrow funding is disabled in fixture preview mode'
              : 'Connect Freighter and configure LABUG_ESCROW_CONTRACT_ID to fund'
          }
        >
          Request verified fix (Fund 5.00 XLM)
        </Button>

        <a
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          href={`https://lab.stellar.org/r/testnet/contract/${REGISTRY_CONTRACT_ID}`}
          target="_blank"
          rel="noreferrer"
        >
          LabugRegistry on Testnet
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </a>
      </div>

      {!isFreighterAvailable() && !walletError && (
        <p className="mt-2 text-xs text-muted-foreground">
          Non-custodial wallet mode: Labug never asks for secret keys. Install{' '}
          <a
            className="text-primary underline-offset-4 hover:underline"
            href="https://www.freighter.app/"
            target="_blank"
            rel="noreferrer"
          >
            Freighter
          </a>{' '}
          on Stellar Testnet to authorize escrow transactions for{' '}
          <span className="font-mono">{bugId}</span>.
        </p>
      )}
      {walletError && (
        <p className="mt-2 text-xs text-destructive" role="alert">
          {walletError}
        </p>
      )}
    </section>
  );
}
