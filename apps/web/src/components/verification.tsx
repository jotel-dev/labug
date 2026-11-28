'use client';
import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Sha256Schema, type ProofBundle } from '@labug/shared/v1';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/copy-button';
import { Notice, PageHeading } from '@/components/product-ui';
import { Status } from '@/components/status';
import { useProduct } from '@/components/product-context';
import { useResource } from '@/components/use-resource';
import {
  sourceHref,
  scopeServices,
  type SourceMode,
} from '@/lib/product-services';
import { errorMessage, ProductError } from '@/lib/product-api';
import {
  browserIntegrity,
  transactionExplorer,
  verificationRows,
  type BrowserIntegrity,
} from '@/lib/proof-view';

export function VerificationLookup({ source }: { source: SourceMode }) {
  const router = useRouter();
  const [hash, setHash] = useState('');
  const [error, setError] = useState('');
  return (
    <>
      <PageHeading
        eyebrow="Public verification / Stellar testnet"
        title="Evidence you can inspect."
        description="Look up a registry transaction, inspect the reported integrity checks and compare the published evidence. No wallet connection is required."
      />
      <form
        className="max-w-3xl space-y-4 border-y py-7"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = Sha256Schema.safeParse(hash.trim().toLowerCase());
          if (!parsed.success) {
            setError(
              'Enter a complete 64-character hexadecimal transaction hash.',
            );
            return;
          }
          setError('');
          router.push(sourceHref(`/verify/${parsed.data}`, source));
        }}
      >
        <label htmlFor="transaction-hash" className="field-label">
          Stellar testnet transaction hash
        </label>
        <input
          id="transaction-hash"
          className="field font-mono"
          value={hash}
          onChange={(event) => {
            setHash(event.target.value);
            setError('');
          }}
          aria-describedby="transaction-help verification-error"
          aria-invalid={Boolean(error)}
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste the actual registry transaction hash"
        />
        <p id="transaction-help" className="field-help">
          A transaction hash identifies a ledger operation. An evidence hash
          identifies manifest bytes; they are different identifiers.
        </p>
        {error && (
          <p
            id="verification-error"
            role="alert"
            className="text-sm text-red-800"
          >
            {error}
          </p>
        )}
        <Button type="submit">
          Verify transaction
          <ArrowRight aria-hidden="true" />
        </Button>
      </form>
      <div className="mt-7 max-w-3xl">
        <Notice>
          Registration can establish which evidence digest was recorded. Tests
          and human review determine what that evidence says about the software.
        </Notice>
        <Link
          href="/dashboard?mode=fixture"
          className="mt-5 inline-flex min-h-11 items-center text-sm text-primary hover:underline"
        >
          Explore a clearly labelled fixture package instead
        </Link>
      </div>
    </>
  );
}

export function VerificationDetails({
  txHash,
  source,
}: {
  txHash: string;
  source: SourceMode;
}) {
  const services = useProduct(source);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const scoped = scopeServices(services, signal);
      const verification = await scoped.api.verifyTransaction(txHash);
      let bundle: ProofBundle | null = null;
      let check: BrowserIntegrity | null = null;
      let packageError: string | null = null;
      if (verification.proofId) {
        try {
          bundle = await scoped.api.getProof(verification.proofId);
          check = await browserIntegrity(bundle);
        } catch (error) {
          packageError = errorMessage(error);
        }
      }
      if (
        verification.status === 'integrity-verified' &&
        bundle &&
        (bundle.manifest.kind !== verification.manifestKind ||
          bundle.receipt.kind !== 'stellar-testnet' ||
          bundle.receipt.transactionHash !== txHash)
      )
        throw new ProductError(
          'STATE_CONFLICT',
          'Verification and evidence package identities disagree.',
        );
      return { verification, bundle, check, packageError };
    },
    [services, txHash],
  );
  const { result, retry } = useResource(`verify:${source}:${txHash}`, load);
  if (result.state === 'loading')
    return (
      <>
        <PageHeading
          eyebrow="Public verification"
          title="Checking the reported evidence."
        />
        <p role="status" className="text-sm text-muted-foreground">
          Waiting for the verifier and recomputing available manifest bytes…
        </p>
      </>
    );
  if (result.state === 'error')
    return (
      <>
        <PageHeading
          eyebrow="Public verification"
          title={
            result.error instanceof ProductError &&
            result.error.code === 'NOT_FOUND'
              ? 'Record not found.'
              : 'Verification unavailable.'
          }
        />
        <div role="alert">
          <Notice>
            {errorMessage(result.error)}
            <div className="mt-4 flex flex-wrap gap-3">
              <Button variant="outline" onClick={retry}>
                Retry verification
              </Button>
              <Button asChild variant="ghost">
                <Link href="/verify">Try another transaction</Link>
              </Button>
            </div>
          </Notice>
        </div>
        <p className="mt-6 break-all font-mono text-xs text-muted-foreground">
          Requested transaction: {txHash}
        </p>
      </>
    );
  const { verification, bundle, check, packageError } = result.value;
  const simulated =
    source === 'fixture' || verification.status === 'fixture-only';
  const failedBrowserCheck =
    check?.hash === 'mismatch' || check?.signature === 'invalid';
  const verified =
    verification.status === 'integrity-verified' && !failedBrowserCheck;
  const independentlyChecked =
    verified && check?.hash === 'match' && check.signature === 'valid';
  return (
    <>
      <PageHeading
        eyebrow="Public verification / Stellar testnet"
        title={
          failedBrowserCheck
            ? 'Evidence integrity mismatch.'
            : independentlyChecked
              ? 'Registered integrity matches.'
              : verified
                ? 'Verifier reports a matching record.'
                : simulated
                  ? 'Fixture evidence only.'
                  : 'Evidence is not verified.'
        }
        description="Registry integrity, signature checks and replay are separate from software correctness."
      />
      {simulated && (
        <div className="mb-6">
          <Notice>
            This response is simulated. No genuine blockchain attestation is
            established, regardless of its display values.
          </Notice>
        </div>
      )}
      {verification.status === 'unverified' && (
        <div role="alert" className="mb-6">
          <Notice>{verification.reason}</Notice>
        </div>
      )}
      {failedBrowserCheck && (
        <div role="alert" className="mb-6">
          <Notice>
            The supplied package does not pass the independent browser check. Do
            not treat a successful API claim as sufficient evidence.
          </Notice>
        </div>
      )}
      <div className="mb-7 flex flex-wrap gap-2">
        <Status
          tone={
            independentlyChecked ? 'success' : verified ? 'info' : 'warning'
          }
        >
          {simulated
            ? 'Fixture only'
            : verified
              ? 'Verifier reports a matching testnet record'
              : 'Unverified'}
        </Status>
        <Status>Software correctness: not established</Status>
      </div>
      <div className="product-grid">
        <div>
          <h2 className="mb-4 text-sm font-semibold">Verifier response</h2>
          <dl className="divide-y border-y">
            {verificationRows(verification).map(([label, value]) => (
              <div
                className="flex flex-wrap justify-between gap-2 py-4 text-sm"
                key={label}
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium capitalize">{value}</dd>
              </div>
            ))}
          </dl>
          <section className="mt-8">
            <h2 className="mb-3 text-sm font-semibold">
              Independent browser check
            </h2>
            {check ? (
              <dl className="metadata rounded-md border p-5">
                <div>
                  <dt>Recomputed canonical SHA-256</dt>
                  <dd className="font-mono text-xs">
                    {check.digest}
                    <CopyButton
                      value={check.digest}
                      label="Copy browser-computed hash"
                    />
                  </dd>
                </div>
                <div>
                  <dt>Manifest / raw signature</dt>
                  <dd>
                    {check.hash} / {check.signature.replaceAll('-', ' ')}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm leading-7 text-muted-foreground">
                {packageError ??
                  'No evidence package was supplied for a local browser check.'}
              </p>
            )}
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              The browser checks available bytes and the detached signature.
              Registered account binding and ledger observations are supplied by
              the trusted verifier. Replay is not performed by this page.
            </p>
          </section>
          {bundle && (
            <Button asChild variant="outline" className="mt-6">
              <Link
                href={sourceHref(`/proofs/${bundle.receipt.proofId}`, source)}
              >
                Inspect or download the manifest
              </Link>
            </Button>
          )}
        </div>
        <aside>
          <dl className="metadata">
            <div>
              <dt>Requested transaction hash</dt>
              <dd className="font-mono text-xs">
                {txHash}
                <CopyButton value={txHash} label="Copy transaction hash" />
              </dd>
            </div>
            <div>
              <dt>Evidence hash</dt>
              <dd className="font-mono text-xs">
                {verification.proofId ?? 'Not supplied'}
                {verification.proofId && (
                  <CopyButton
                    value={verification.proofId}
                    label="Copy verification evidence hash"
                  />
                )}
              </dd>
            </div>
            <div>
              <dt>Evidence classification</dt>
              <dd>
                {verification.status === 'fixture-only'
                  ? 'Simulated'
                  : verification.status === 'integrity-verified'
                    ? verification.manifestKind
                    : verification.kind}
              </dd>
            </div>
            {bundle ? (
              <>
                <div>
                  <dt>Repository</dt>
                  <dd>{bundle.manifest.repository.url}</dd>
                </div>
                <div>
                  <dt>Original commit</dt>
                  <dd className="font-mono text-xs">
                    {bundle.manifest.repository.baseCommit}
                    <CopyButton
                      value={bundle.manifest.repository.baseCommit}
                      label="Copy verified base commit"
                    />
                  </dd>
                </div>
                <div>
                  <dt>Agent identity</dt>
                  <dd>{bundle.manifest.agent.id}</dd>
                </div>
                {bundle.receipt.kind === 'stellar-testnet' && (
                  <>
                    <div>
                      <dt>Contract identifier</dt>
                      <dd className="font-mono text-xs">
                        {bundle.receipt.contractId}
                        <CopyButton
                          value={bundle.receipt.contractId}
                          label="Copy verified contract identifier"
                        />
                      </dd>
                    </div>
                    <div>
                      <dt>Registered agent account</dt>
                      <dd className="font-mono text-xs">
                        {bundle.receipt.agentAccount}
                      </dd>
                    </div>
                  </>
                )}
              </>
            ) : (
              <div>
                <dt>Contract / agent / repository</dt>
                <dd>Not supplied in the public summary.</dd>
              </div>
            )}
          </dl>
          {verified && !simulated && (
            <a
              className="mt-6 inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4"
              href={transactionExplorer(txHash) ?? undefined}
              target="_blank"
              rel="noreferrer"
            >
              Inspect transaction on Stellar Expert testnet
            </a>
          )}
        </aside>
      </div>
      <p className="mt-9 border-t pt-5 text-xs leading-7 text-muted-foreground">
        Stellar proves registration and integrity of the referenced evidence,
        not that an application is bug-free. Inspect the tests, artifact
        provenance and human review before relying on a fix.
      </p>
    </>
  );
}
