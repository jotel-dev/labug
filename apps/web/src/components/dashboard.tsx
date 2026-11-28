'use client';
import { useCallback, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  EmptyState,
  JobStatus,
  Notice,
  PageHeading,
} from '@/components/product-ui';
import { useProduct } from '@/components/product-context';
import { useResource } from '@/components/use-resource';
import {
  sourceHref,
  scopeServices,
  type SourceMode,
} from '@/lib/product-services';
import { errorMessage } from '@/lib/product-api';
export function Dashboard({ source }: { source: SourceMode }) {
  const services = useProduct(source);
  const [filter, setFilter] = useState('all');
  const load = useCallback(
    async (signal: AbortSignal) => {
      const scoped = scopeServices(services, signal);
      const jobs = await scoped.history();
      let connectionError: string | null = null;
      if (source === 'api') {
        try {
          const health = await scoped.api.health();
          if (health.components.engine !== 'ready')
            connectionError =
              'The engine is unavailable. Existing session records remain readable.';
        } catch (error) {
          connectionError = errorMessage(error);
        }
      }
      const evidence = await Promise.all(
        jobs.map(async (job) => {
          try {
            const bugs = await scoped.api.getBugs(job.id);
            for (const bug of bugs.items) {
              const id = await scoped.proofForBug(bug.id);
              if (id) {
                const bundle = await scoped.api.getProof(id);
                return { scanId: job.id, id, kind: bundle.receipt.kind };
              }
            }
          } catch {
            /* Missing linkage stays unknown; no fixture fallback. */
          }
          return null;
        }),
      );
      return { jobs, connectionError, evidence };
    },
    [services, source],
  );
  const { result, retry } = useResource(`dashboard:${source}`, load);
  const jobs = result.state === 'ready' ? result.value.jobs : [];
  const visible = jobs.filter(
    (job) => filter === 'all' || job.status === filter,
  );
  return (
    <>
      <PageHeading
        eyebrow="Workspace / Overview"
        title="Your testing workspace."
        description={
          source === 'fixture'
            ? 'Inspect a generic sample, or create a simulated scan and advance its events yourself.'
            : 'Scans opened or created in this browser session. No server-wide history endpoint is assumed.'
        }
        actions={
          <Button asChild>
            <Link href={sourceHref('/scans/new', source)}>
              <Plus aria-hidden="true" />
              New scan
            </Link>
          </Button>
        }
      />
      {result.state === 'loading' && (
        <div
          role="status"
          className="border-y py-8 text-sm text-muted-foreground"
        >
          Loading scan history…
        </div>
      )}
      {result.state === 'error' && (
        <div role="alert">
          <Notice>
            {errorMessage(result.error)}
            <Button variant="outline" onClick={retry} className="mt-3">
              <RefreshCw aria-hidden="true" />
              Retry history
            </Button>
          </Notice>
        </div>
      )}
      {result.state === 'ready' && (
        <>
          {result.value.connectionError && (
            <div role="alert" className="mb-7">
              <Notice>
                <p>{result.value.connectionError}</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <Button variant="outline" onClick={retry}>
                    Retry connection
                  </Button>
                  <Button variant="ghost" asChild>
                    <Link href="/dashboard?mode=fixture">
                      Explore simulation
                      <ArrowRight aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </Notice>
            </div>
          )}
          <dl className="mb-8 grid grid-cols-3 gap-4 border-y py-5">
            {[
              ['Scans in session', jobs.length],
              [
                'Confirmed findings',
                jobs.reduce((sum, job) => sum + job.confirmedBugCount, 0),
              ],
              [
                'Suspected findings',
                jobs.reduce(
                  (sum, job) => sum + job.bugCount - job.confirmedBugCount,
                  0,
                ),
              ],
            ].map(([label, count]) => (
              <div key={label}>
                <dt className="text-xs leading-5 text-muted-foreground">
                  {label}
                </dt>
                <dd className="mt-1 font-mono text-2xl tabular-nums">
                  {count}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Scan history</h2>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <label htmlFor="scan-status-filter">Status</label>
              <select
                id="scan-status-filter"
                className="field w-auto text-xs"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                {[
                  'all',
                  'queued',
                  'running',
                  'completed',
                  'failed',
                  'cancelled',
                ].map((value) => (
                  <option key={value} value={value}>
                    {value === 'all' ? 'All statuses' : value}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {visible.length > 0 && (
            <p className="mb-3 text-xs text-muted-foreground lg:hidden">
              Scroll the table to inspect every column. Keyboard users can focus
              the table region.
            </p>
          )}
          {visible.length ? (
            <div
              className="overflow-x-auto rounded-md border"
              role="region"
              aria-label="Scrollable scan history"
              tabIndex={0}
            >
              <table className="data-table min-w-[46rem]">
                <caption className="sr-only">
                  Scans known to the current{' '}
                  {source === 'fixture' ? 'simulated' : 'browser'} session
                </caption>
                <thead>
                  <tr>
                    <th>Target / Scan</th>
                    <th>Status</th>
                    <th>Findings</th>
                    <th>Phase</th>
                    <th>Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((job) => (
                    <tr key={job.id}>
                      <td className="min-w-[12rem] max-w-[22rem]">
                        <Link
                          className="break-all font-medium hover:text-primary hover:underline"
                          href={sourceHref(`/scans/${job.id}`, source)}
                        >
                          {new URL(job.request.targetUrl).host}
                        </Link>
                        <p className="mt-2 break-all font-mono text-[11px] text-muted-foreground">
                          {job.id}
                        </p>
                      </td>
                      <td>
                        <JobStatus status={job.status} />
                      </td>
                      <td className="whitespace-nowrap">
                        <span className="font-mono">
                          {job.confirmedBugCount}
                        </span>{' '}
                        confirmed
                        <br />
                        <span className="mt-1 inline-block text-xs text-muted-foreground">
                          {job.bugCount - job.confirmedBugCount} suspected
                        </span>
                      </td>
                      <td className="capitalize">
                        {job.phase}
                        <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                          {new Date(job.createdAt).toISOString().slice(0, 10)}
                        </p>
                      </td>
                      <td>
                        {(() => {
                          const evidence = result.value.evidence.find(
                            (item) => item?.scanId === job.id,
                          );
                          return evidence ? (
                            <Link
                              className="inline-flex min-h-11 items-center whitespace-nowrap text-xs text-primary underline underline-offset-4"
                              href={sourceHref(
                                `/proofs/${evidence.id}`,
                                source,
                              )}
                            >
                              {evidence.kind === 'simulated'
                                ? 'Fixture package'
                                : evidence.kind === 'stellar-testnet'
                                  ? 'Testnet receipt'
                                  : 'Unregistered package'}
                            </Link>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Not linked
                            </span>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="border-y">
              <EmptyState
                title={
                  jobs.length ? 'No matching scans.' : 'No scans have run.'
                }
                action={
                  <Button asChild variant="outline">
                    <Link href={sourceHref('/scans/new', source)}>
                      Prepare an authorized scan
                    </Link>
                  </Button>
                }
              >
                {jobs.length
                  ? 'Choose another status to see session records.'
                  : 'Start with an authorized target. Fixture data is available only when you explicitly enter simulation.'}
              </EmptyState>
            </div>
          )}
          <section className="mt-9 border-t pt-6">
            <h2 className="text-sm font-semibold">Recent activity</h2>
            {jobs.length ? (
              <ul className="mt-4 divide-y">
                {jobs
                  .slice(-5)
                  .reverse()
                  .map((job) => (
                    <li
                      key={job.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                    >
                      <Link
                        href={sourceHref(`/scans/${job.id}`, source)}
                        className="break-all font-mono hover:underline"
                      >
                        {job.id}
                      </Link>
                      <span className="text-muted-foreground">
                        {source === 'fixture'
                          ? 'Fixture snapshot'
                          : 'Last known snapshot'}{' '}
                        · {job.status}
                      </span>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                No activity in this browser session.
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}
