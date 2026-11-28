'use client';
import { useCallback } from 'react';
import Link from 'next/link';
import { canonicalManifestBytes } from '@labug/shared/v1';
import { useProduct } from '@/components/product-context';
import { useResource } from '@/components/use-resource';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/copy-button';
import { DownloadButton } from '@/components/download-button';
import { SabotageTimeline } from '@/components/sabotage-timeline';
import { StellarObservations } from '@/components/stellar-observations';
import { Notice, PageHeading } from '@/components/product-ui';
import { Status } from '@/components/status';
import {
  sourceHref,
  scopeServices,
  type SourceMode,
} from '@/lib/product-services';
import { browserIntegrity, transactionExplorer } from '@/lib/proof-view';
import { errorMessage } from '@/lib/product-api';
export function ProofDetails({
  proofId,
  source,
}: {
  proofId: string;
  source: SourceMode;
}) {
  const services = useProduct(source);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const bundle = await scopeServices(services, signal).api.getProof(
        proofId,
      );
      return { bundle, check: await browserIntegrity(bundle) };
    },
    [proofId, services],
  );
  const { result, retry } = useResource(`proof:${source}:${proofId}`, load);
  if (result.state === 'loading')
    return (
      <p role="status" className="py-10 text-sm text-muted-foreground">
        Loading evidence and recomputing its canonical hash…
      </p>
    );
  if (result.state === 'error')
    return (
      <>
        <PageHeading eyebrow="Evidence" title="Evidence unavailable." />
        <div role="alert">
          <Notice>
            {errorMessage(result.error)}
            <Button className="mt-3" variant="outline" onClick={retry}>
              Retry evidence
            </Button>
          </Notice>
        </div>
      </>
    );
  const { bundle, check } = result.value;
  const { manifest, receipt } = bundle;
  const simulated = source === 'fixture' || manifest.kind === 'simulated';
  const genuine = !simulated && receipt.kind === 'stellar-testnet';
  return (
    <>
      <PageHeading
        eyebrow="Evidence / Independent inspection"
        title="Inspect the evidence."
        description="The manifest binds the published artifacts, execution identities and patch metadata. Its integrity and software correctness are separate questions."
        actions={
          <DownloadButton
            bytes={canonicalManifestBytes(manifest)}
            filename={`labug-manifest-${proofId}.json`}
          />
        }
      />
      <div className="mb-6 flex flex-wrap gap-2">
        <Status tone={simulated ? 'warning' : 'info'}>
          {simulated
            ? 'Simulated evidence'
            : manifest.kind === 'local'
              ? 'Local execution evidence'
              : 'Stellar testnet observations'}
        </Status>
        <Status tone={check.hash === 'match' ? 'success' : 'danger'}>
          {check.hash === 'match'
            ? 'Manifest hash matches'
            : 'Manifest hash mismatch'}
        </Status>
        <Status tone={genuine ? 'success' : 'neutral'}>
          {genuine
            ? 'Testnet registry receipt supplied'
            : simulated
              ? 'No blockchain attestation'
              : 'Not registered'}
        </Status>
      </div>
      {simulated && (
        <div className="mb-7">
          <Notice>
            This is a synthetic evidence package. Its actual canonical bytes can
            be hashed and downloaded, but no tests or blockchain operations
            occurred. Synthetic commits are not real repository history.
          </Notice>
        </div>
      )}
      {(check.hash === 'mismatch' || check.signature === 'invalid') && (
        <div role="alert" className="mb-7">
          <Notice>
            Evidence integrity failed. Do not rely on the claimed digest or
            signature.
          </Notice>
        </div>
      )}
      <div className="product-grid">
        <div className="space-y-9">
          <section>
            <h2 className="mb-4 text-sm font-semibold">
              Browser integrity checks
            </h2>
            <dl className="metadata grid-cols-1 border-y py-5 sm:grid-cols-2">
              <div>
                <dt>Canonical manifest SHA-256</dt>
                <dd className="font-mono text-xs">
                  {check.digest}
                  <CopyButton
                    value={check.digest}
                    label="Copy recomputed evidence hash"
                  />
                </dd>
              </div>
              <div>
                <dt>Detached Ed25519 signature</dt>
                <dd className="capitalize">
                  {check.signature.replaceAll('-', ' ')}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              These checks verify the supplied manifest and raw signature.
              Artifact bytes are checked when available and opened.
              Agent-account binding and registry reads require the trusted
              Stellar verifier; this page does not invent their results.
            </p>
          </section>
          <StellarObservations
            records={manifest.stellarTransactions}
            services={services}
            allowExplorer={!simulated}
          />
          <SabotageTimeline
            manifest={manifest}
            services={services}
            simulated={simulated}
          />
          <section className="border-t pt-6">
            <h2 className="text-sm font-semibold">
              Review the source evidence
            </h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              Inspect reproduction source, supplied patch, regression results,
              bisect and fuzz metadata in the finding report. Missing artifacts
              remain unavailable; a manifest download is not a complete replay
              bundle.
            </p>
            <Button asChild variant="outline" className="mt-4">
              <Link href={sourceHref(`/bugs/${manifest.bugId}`, source)}>
                Open finding and fix review
              </Link>
            </Button>
          </section>
        </div>
        <aside>
          <dl className="metadata">
            <div>
              <dt>Claimed evidence hash</dt>
              <dd className="font-mono text-xs">
                {receipt.proofId}
                <CopyButton
                  value={receipt.proofId}
                  label="Copy claimed evidence hash"
                />
              </dd>
            </div>
            <div>
              <dt>Repository</dt>
              <dd>{manifest.repository.url}</dd>
            </div>
            <div>
              <dt>Original commit {simulated ? '(synthetic)' : ''}</dt>
              <dd className="font-mono text-xs">
                {manifest.repository.baseCommit}
                <CopyButton
                  value={manifest.repository.baseCommit}
                  label="Copy evidence base commit"
                />
              </dd>
            </div>
            <div>
              <dt>Agent identity</dt>
              <dd>{manifest.agent.id}</dd>
            </div>
            <div>
              <dt>Agent public key</dt>
              <dd className="font-mono text-xs">
                {manifest.agent.publicKeyHex ?? 'Not supplied'}
              </dd>
            </div>
            <div>
              <dt>Canonical profile / schema</dt>
              <dd className="font-mono text-xs">
                labug-jcs-i53-v1
                <br />
                {manifest.schemaVersion}
              </dd>
            </div>
            {receipt.kind === 'unregistered' && (
              <div>
                <dt>Registration</dt>
                <dd>{receipt.reason}</dd>
              </div>
            )}
            {receipt.kind === 'stellar-testnet' && (
              <>
                <div>
                  <dt>Contract identifier</dt>
                  <dd className="font-mono text-xs">
                    {receipt.contractId}
                    <CopyButton
                      value={receipt.contractId}
                      label="Copy contract identifier"
                    />
                  </dd>
                </div>
                <div>
                  <dt>Registered agent</dt>
                  <dd className="font-mono text-xs">{receipt.agentAccount}</dd>
                </div>
                <div>
                  <dt>Transaction hash</dt>
                  <dd className="font-mono text-xs">
                    {receipt.transactionHash}
                    <CopyButton
                      value={receipt.transactionHash}
                      label="Copy registration transaction"
                    />
                  </dd>
                </div>
                <div>
                  <dt>Network</dt>
                  <dd>Stellar testnet · ledger {receipt.ledger}</dd>
                </div>
              </>
            )}
          </dl>
          {genuine && receipt.kind === 'stellar-testnet' && (
            <div className="mt-6 space-y-3">
              <Link
                className="block text-sm text-primary underline underline-offset-4"
                href={sourceHref(`/verify/${receipt.transactionHash}`, source)}
              >
                Verify the registered transaction
              </Link>
              <a
                className="block text-sm text-primary underline underline-offset-4"
                target="_blank"
                rel="noreferrer"
                href={transactionExplorer(receipt.transactionHash) ?? undefined}
              >
                Inspect on Stellar Expert testnet
              </a>
            </div>
          )}
        </aside>
      </div>
      <p className="mt-9 border-t pt-5 text-xs leading-6 text-muted-foreground">
        Stellar registers a reference to evidence integrity. It does not
        establish that the diagnosis is right, the patch is safe or the
        application is bug-free.
      </p>
    </>
  );
}
