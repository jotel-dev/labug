import type { StellarTransactionEvidence } from '@labug/shared/v1';
import { ArtifactPanel } from '@/components/artifact-panel';
import { CopyButton } from '@/components/copy-button';
import { Status } from '@/components/status';
import type { ProductServices } from '@/lib/product-services';
import { observationComparison, xlmFromStroops } from '@/lib/stellar-view';
import { transactionExplorer } from '@/lib/proof-view';

/** Displays validated, supplied observations; it never queries or signs for Stellar. */
export function StellarObservations({
  records,
  services,
  allowExplorer,
}: {
  records: readonly StellarTransactionEvidence[];
  services: ProductServices;
  allowExplorer: boolean;
}) {
  return (
    <section aria-labelledby="stellar-observations-title">
      <h2
        id="stellar-observations-title"
        className="mb-4 text-sm font-semibold"
      >
        Supplied payment observations
      </h2>
      {!records.length && (
        <p className="text-sm leading-6 text-muted-foreground">
          No payment observations were supplied. No transaction status or
          balance is inferred.
        </p>
      )}
      <div className="space-y-5">
        {records.map((record, index) => (
          <div className="min-w-0 border-y py-5" key={index}>
            {record.kind === 'simulated' ? (
              <>
                <Status tone="warning">Simulated transaction · fixture</Status>
                <p className="mt-3 text-sm">{record.outcome}</p>
                <p className="mt-2 text-xs leading-6 text-muted-foreground">
                  {record.message}
                </p>
              </>
            ) : record.kind === 'local' ? (
              <>
                <Status>Not submitted</Status>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  {record.reason}
                </p>
              </>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap gap-2">
                  <Status tone="info">
                    Supplied Stellar testnet observation
                  </Status>
                  <Status
                    tone={
                      observationComparison(record) ===
                      'Matches supplied observation'
                        ? 'success'
                        : 'warning'
                    }
                  >
                    {observationComparison(record)}
                  </Status>
                </div>
                <dl className="metadata sm:grid-cols-2">
                  <div>
                    <dt>Horizon outcome / UI outcome</dt>
                    <dd>
                      {record.horizonOutcome} / {record.uiOutcome}
                    </dd>
                  </div>
                  <div>
                    <dt>Ledger / observed at (UTC)</dt>
                    <dd>
                      {record.ledger} / {record.observedAt}
                    </dd>
                  </div>
                  <div>
                    <dt>Balance before (XLM)</dt>
                    <dd className="font-mono">
                      {xlmFromStroops(record.balanceBeforeStroops)}
                    </dd>
                  </div>
                  <div>
                    <dt>Balance after (XLM)</dt>
                    <dd className="font-mono">
                      {xlmFromStroops(record.balanceAfterStroops)}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt>Source account</dt>
                    <dd className="font-mono text-xs">
                      {record.sourceAccount}
                      <CopyButton
                        value={record.sourceAccount}
                        label={`Copy observed source account ${index + 1}`}
                      />
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt>Transaction hash</dt>
                    <dd className="font-mono text-xs">
                      {record.transactionHash}
                      <CopyButton
                        value={record.transactionHash}
                        label={`Copy observed transaction hash ${index + 1}`}
                      />
                    </dd>
                  </div>
                </dl>
                <details className="mt-4">
                  <summary className="cursor-pointer text-xs font-medium">
                    Supplied Horizon artifact
                  </summary>
                  <ArtifactPanel
                    artifact={record.horizonResponse}
                    services={services}
                    title={`Horizon observation ${index + 1}`}
                  />
                </details>
                {allowExplorer && (
                  <a
                    className="mt-3 inline-flex min-h-11 items-center text-xs text-primary underline underline-offset-4"
                    href={
                      transactionExplorer(record.transactionHash) ?? undefined
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Inspect supplied transaction on Stellar Expert testnet
                  </a>
                )}
                <p className="mt-2 text-xs leading-6 text-muted-foreground">
                  These are supplied evidence fields. This page has not
                  independently queried Horizon or verified account ownership.
                </p>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
