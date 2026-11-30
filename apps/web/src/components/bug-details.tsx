'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, GitPullRequest } from 'lucide-react';
import { SCHEMA_VERSION } from '@labug/shared/v1';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/status';
import { CopyButton } from '@/components/copy-button';
import { ArtifactPanel } from '@/components/artifact-panel';
import { EscrowPanel } from '@/components/escrow-panel';
import { SabotageTimeline } from '@/components/sabotage-timeline';
import { Notice, PageHeading, Severity } from '@/components/product-ui';
import { useProduct } from '@/components/product-context';
import { useResource } from '@/components/use-resource';
import {
  sourceHref,
  scopeServices,
  type SourceMode,
} from '@/lib/product-services';
import { errorMessage, ProductError } from '@/lib/product-api';

export function BugDetails({
  bugId,
  source,
}: {
  bugId: string;
  source: SourceMode;
}) {
  const services = useProduct(source);
  const [requesting, setRequesting] = useState(false);
  const [notice, setNotice] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const key = useRef<string | null>(null);
  const mutation = useRef<AbortController | null>(null);
  useEffect(() => () => mutation.current?.abort(), []);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const scoped = scopeServices(services, signal);
      const bug = await scoped.api.getBug(bugId);
      const proofId = await scoped.proofForBug(bugId);
      const bundle = proofId ? await scoped.api.getProof(proofId) : null;
      if (
        bundle &&
        (bundle.manifest.bugId !== bug.id ||
          bundle.manifest.scanId !== bug.scanId ||
          (bug.status === 'confirmed' &&
            bundle.manifest.reproduction.test.sha256 !==
              bug.reproduction.test.sha256))
      )
        throw new ProductError(
          'STATE_CONFLICT',
          'The finding and evidence package have different identities.',
        );
      return { bug, bundle };
    },
    [bugId, services],
  );
  const { result, retry } = useResource(`bug:${source}:${bugId}`, load);
  if (result.state === 'loading')
    return (
      <p role="status" className="py-10 text-sm text-muted-foreground">
        Loading finding and available evidence…
      </p>
    );
  if (result.state === 'error')
    return (
      <>
        <PageHeading
          eyebrow="Workspace / Finding"
          title="Finding unavailable."
        />
        <div role="alert">
          <Notice>
            {errorMessage(result.error)}
            <Button className="mt-3" variant="outline" onClick={retry}>
              Retry finding
            </Button>
          </Notice>
        </div>
      </>
    );
  const { bug, bundle } = result.value;
  const manifest = bundle?.manifest;
  const simulated =
    source === 'fixture' ||
    manifest?.kind === 'simulated' ||
    (bug.status === 'confirmed' && bug.reproduction.kind === 'simulated');
  async function requestFix() {
    if (bug.status !== 'confirmed') return;
    setRequesting(true);
    setNotice('');
    key.current ??= crypto.randomUUID();
    const controller = new AbortController();
    mutation.current = controller;
    try {
      const fix = await scopeServices(services, controller.signal).api.fixBug(
        bug.id,
        {
          schemaVersion: SCHEMA_VERSION,
          baseCommit: bug.reproduction.baseline.commit,
          reproductionTestSha256: bug.reproduction.test.sha256,
        },
        key.current,
      );
      if (controller.signal.aborted) return;
      setNotice(
        `${simulated ? 'Simulated fix' : 'Isolated fix'} ${fix.id} is ${fix.status}. No merge or deployment was requested.`,
      );
    } catch (failure) {
      if (!controller.signal.aborted) setNotice(errorMessage(failure));
    } finally {
      if (!controller.signal.aborted) setRequesting(false);
    }
  }
  return (
    <>
      <Link
        className="mb-5 inline-flex min-h-11 items-center gap-2 text-xs text-muted-foreground hover:text-primary"
        href={sourceHref(`/scans/${bug.scanId}`, source)}
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Back to scan activity
      </Link>
      <PageHeading
        eyebrow={`Finding / ${bug.id}`}
        title={bug.title}
        description={bug.impact}
        actions={
          <div className="flex flex-wrap gap-2">
            <Severity value={bug.severity} />
            <Status tone={bug.status === 'confirmed' ? 'success' : 'warning'}>
              {bug.status === 'confirmed' ? 'Confirmed' : 'Suspected'}
              {simulated ? ' · fixture' : ''}
            </Status>
          </div>
        }
      />
      {simulated && (
        <div className="mb-7">
          <Notice>
            This report contains simulated evidence and synthetic commit
            identifiers. It is a UI walkthrough, not an autonomously discovered
            bug or executed fix.
          </Notice>
        </div>
      )}
      <div className="product-grid">
        <div className="space-y-9">
          <section>
            <h2 className="mb-4 text-sm font-semibold">Behavior and impact</h2>
            <dl className="grid gap-5 border-y py-5 sm:grid-cols-2">
              <div>
                <dt className="mb-2 text-xs font-medium">Expected behavior</dt>
                <dd className="text-sm leading-6 text-muted-foreground">
                  Not supplied as a separate field by the current API.
                </dd>
              </div>
              <div>
                <dt className="mb-2 text-xs font-medium">Observed behavior</dt>
                <dd className="text-sm leading-6 text-muted-foreground">
                  {bug.status === 'confirmed'
                    ? `${simulated ? 'The fixture metadata describes' : 'The recorded baseline contains'} ${bug.reproduction.baseline.assertionFailures} assertion failure(s).`
                    : 'Suspicious behavior only. No failing reproduction has been supplied.'}
                </dd>
              </div>
            </dl>
          </section>
          <section aria-labelledby="reproduction-title">
            <h2 id="reproduction-title" className="mb-4 text-sm font-semibold">
              Reproduction
            </h2>
            {bug.status === 'confirmed' ? (
              <>
                <ol className="mb-5 list-decimal space-y-2 pl-5 text-sm leading-7">
                  {bug.reproduction.steps.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ol>
                <ArtifactPanel
                  artifact={bug.reproduction.test}
                  services={services}
                  title="Immutable reproduction test"
                />
                <p className="mt-3 text-xs leading-6 text-muted-foreground">
                  No execution command was supplied by the API. Copy the
                  supplied source or artifact path; do not assume a runner.
                </p>
                <CopyButton
                  value={bug.reproduction.test.path}
                  label="Copy reproduction artifact path"
                />
              </>
            ) : (
              <Notice>
                This finding remains suspected. A genuine assertion failure is
                required before requesting a fix.
              </Notice>
            )}
          </section>
          <section>
            <h2 className="mb-4 text-sm font-semibold">Screenshot evidence</h2>
            <ArtifactPanel
              artifact={
                bug.status === 'confirmed' ? bug.reproduction.screenshot : null
              }
              services={services}
              title="Screenshot"
            />
          </section>
          <section aria-labelledby="patch-title">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 id="patch-title" className="text-sm font-semibold">
                Proposed patch
              </h2>
              <Status tone="warning">Human review required</Status>
            </div>
            {manifest ? (
              <>
                <p className="mb-4 text-xs leading-6 text-muted-foreground">
                  {simulated
                    ? 'A supplied UI demonstration diff. No repository was modified.'
                    : 'Review the supplied diff and pinned commits before making any merge decision.'}
                </p>
                <ArtifactPanel
                  artifact={manifest.patch.diff}
                  services={services}
                  title="Proposed patch diff"
                  diff
                />
                <ul className="mt-4 space-y-2 font-mono text-xs text-muted-foreground">
                  {manifest.patch.changedPaths.map((path) => (
                    <li className="break-all" key={path}>
                      {path}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="border-y py-6 text-sm text-muted-foreground">
                No patch evidence is linked to this report yet. Inspect scan
                activity for evidence availability.
              </p>
            )}
          </section>
          <section>
            <h2 className="mb-4 text-sm font-semibold">
              Regression validation
            </h2>
            {manifest?.validation.status !== undefined &&
            manifest.validation.status !== 'not-run' ? (
              <div
                className="overflow-x-auto rounded-md border"
                role="region"
                aria-label="Scrollable regression results"
                tabIndex={0}
              >
                <table className="data-table">
                  <caption className="sr-only">
                    Supplied {simulated ? 'simulated ' : ''}validation results
                  </caption>
                  <thead>
                    <tr>
                      <th>Execution</th>
                      <th>Outcome</th>
                      <th>Exit</th>
                      <th>Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      manifest.validation.reproduction,
                      ...manifest.validation.regressions,
                    ].map((run, index) => (
                      <tr key={`${run.testSha256}:${index}`}>
                        <td>
                          {index === 0 ? 'Reproduction' : `Regression ${index}`}
                        </td>
                        <td>
                          <Status
                            tone={
                              run.outcome === 'passed' ? 'success' : 'danger'
                            }
                          >
                            {run.outcome}
                          </Status>
                        </td>
                        <td className="font-mono">{run.exitCode ?? '—'}</td>
                        <td className="font-mono">
                          {run.durationMs} ms{simulated ? ' (sample)' : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {manifest?.validation.status === 'not-run'
                  ? manifest.validation.reason
                  : 'Validation results have not been supplied.'}
              </p>
            )}
          </section>
          <SabotageTimeline
            manifest={manifest ?? null}
            reproduction={bug.status === 'confirmed' ? bug.reproduction : null}
            services={services}
            simulated={simulated}
          />
          <EscrowPanel
            bugId={bug.id}
            source={source}
            hasReproduction={Boolean(bug.reproduction)}
            hasSabotagePass={manifest?.sabotage.status === 'passed'}
          />
          <section>
            <h2 className="mb-4 text-sm font-semibold">Bisect and fuzz</h2>
            <div className="grid gap-6 border-y py-5 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium">Culprit commit</p>
                {manifest?.bisect.status === 'identified' ? (
                  <>
                    <p className="break-all font-mono text-xs leading-6">
                      {manifest.bisect.culpritCommit}
                    </p>
                    <CopyButton
                      value={manifest.bisect.culpritCommit}
                      label="Copy culprit commit"
                    />
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {manifest?.bisect.reason ?? 'No bisect result supplied.'}
                  </p>
                )}
              </div>
              <div>
                <p className="mb-2 text-xs font-medium">Seeded fuzzing</p>
                {manifest?.fuzz.status && manifest.fuzz.status !== 'not-run' ? (
                  <p className="text-sm leading-7">
                    <span className="font-mono">
                      {manifest.fuzz.casesExecuted}
                    </span>{' '}
                    supplied case(s),{' '}
                    <span className="font-mono">{manifest.fuzz.failures}</span>{' '}
                    failure(s).
                    <br />
                    <span className="font-mono text-xs">
                      seed {manifest.fuzz.seed}
                    </span>
                    {simulated && (
                      <span className="block text-xs text-muted-foreground">
                        Synthetic result metadata; no fuzzing ran here.
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {manifest?.fuzz.status === 'not-run'
                      ? manifest.fuzz.reason
                      : 'No fuzzing result supplied.'}
                  </p>
                )}
              </div>
            </div>
            {manifest?.fuzz.status && manifest.fuzz.status !== 'not-run' && (
              <details className="mt-4">
                <summary className="cursor-pointer py-3 text-xs font-medium">
                  Inspect supplied fuzz output
                </summary>
                <ArtifactPanel
                  artifact={manifest.fuzz.output}
                  services={services}
                  title="Fuzz output"
                />
              </details>
            )}
          </section>
        </div>
        <aside className="space-y-6">
          <section className="border-y py-5">
            <h2 className="mb-3 text-sm font-semibold">Review, then decide.</h2>
            <p className="text-xs leading-6 text-muted-foreground">
              Patch generation is isolated. Merging and deployment remain human
              decisions outside this interface.
            </p>
            <Button
              className="mt-4 w-full whitespace-normal"
              disabled={bug.status !== 'confirmed' || requesting}
              onClick={() => void requestFix()}
            >
              <GitPullRequest aria-hidden="true" />
              {requesting
                ? 'Requesting…'
                : source === 'fixture'
                  ? 'Request simulated fix'
                  : 'Request isolated fix'}
            </Button>
            {notice && (
              <p role="status" className="mt-3 break-words text-xs leading-6">
                {notice}
              </p>
            )}
            <label className="mt-5 flex items-start gap-2 text-xs leading-6">
              <input
                className="mt-1 size-4 shrink-0 accent-primary"
                type="checkbox"
                checked={reviewed}
                onChange={(event) => setReviewed(event.target.checked)}
              />
              I have inspected the available evidence.
            </label>
            {reviewed && (
              <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                Acknowledged in this view only. No approval, merge or deployment
                was sent.
              </p>
            )}
          </section>
          <dl className="metadata">
            <div>
              <dt>Evidence provenance</dt>
              <dd>
                {simulated
                  ? 'Simulated fixture'
                  : bug.status === 'confirmed'
                    ? bug.reproduction.kind === 'stellar-testnet'
                      ? 'Stellar testnet observation'
                      : 'Local execution evidence'
                    : 'No confirmed execution'}
              </dd>
            </div>
            <div>
              <dt>Finding ID</dt>
              <dd className="font-mono text-xs">{bug.id}</dd>
            </div>
            <div>
              <dt>Scan ID</dt>
              <dd className="font-mono text-xs">{bug.scanId}</dd>
            </div>
            {manifest && (
              <>
                <div>
                  <dt>Original commit {simulated ? '(synthetic)' : ''}</dt>
                  <dd className="font-mono text-xs">
                    {manifest.patch.baseCommit}
                    <CopyButton
                      value={manifest.patch.baseCommit}
                      label="Copy original commit"
                    />
                  </dd>
                </div>
                <div>
                  <dt>Patched commit {simulated ? '(synthetic)' : ''}</dt>
                  <dd className="font-mono text-xs">
                    {manifest.patch.patchCommit}
                    <CopyButton
                      value={manifest.patch.patchCommit}
                      label="Copy patched commit"
                    />
                  </dd>
                </div>
              </>
            )}
            {bundle && (
              <div id="evidence">
                <dt>Evidence hash</dt>
                <Link
                  className="inline-flex min-h-11 items-center text-xs text-primary underline underline-offset-4"
                  href={sourceHref(`/proofs/${bundle.receipt.proofId}`, source)}
                >
                  Inspect evidence package
                </Link>
                <dd className="font-mono text-xs">
                  {bundle.receipt.proofId}
                  <CopyButton
                    value={bundle.receipt.proofId}
                    label="Copy evidence hash"
                  />
                </dd>
              </div>
            )}
          </dl>
        </aside>
      </div>
    </>
  );
}
