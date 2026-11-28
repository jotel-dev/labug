'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Circle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/copy-button';
import { Status } from '@/components/status';
import { ArtifactPanel } from '@/components/artifact-panel';
import {
  JobStatus,
  Notice,
  PageHeading,
  Severity,
} from '@/components/product-ui';
import { useProduct } from '@/components/product-context';
import { useScanFeed } from '@/components/use-scan-feed';
import { sourceHref, type SourceMode } from '@/lib/product-services';
import { errorMessage } from '@/lib/product-api';
import { eventTitle } from '@/lib/event-view';
const phaseNames = [
  'authorization',
  'exploration',
  'reproduction',
  'patching',
  'validation',
  'sabotage',
  'bisect',
  'fuzz',
  'evidence',
  'attestation',
];
export function ScanSummary({
  scanId,
  source,
}: {
  scanId: string;
  source: SourceMode;
}) {
  const services = useProduct(source);
  const { snapshot, error, refresh } = useScanFeed(scanId, source, services);
  const [actionError, setActionError] = useState('');
  const [advancing, setAdvancing] = useState(false);
  async function advance() {
    setAdvancing(true);
    setActionError('');
    try {
      await services.advance?.(scanId);
      refresh();
    } catch (failure) {
      setActionError(errorMessage(failure));
    } finally {
      setAdvancing(false);
    }
  }
  if (!snapshot)
    return (
      <>
        <PageHeading
          eyebrow="Workspace / Scan"
          title="Scan workspace."
          description={scanId}
        />
        {error ? (
          <div role="alert">
            <Notice>
              {errorMessage(error)}
              <Button className="mt-3" variant="outline" onClick={refresh}>
                Reconnect activity
              </Button>
            </Notice>
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Loading scan and recorded activity…
          </p>
        )}
      </>
    );
  const { job, bugs, events } = snapshot;
  const screenshot = bugs.find(
    (bug) => bug.status === 'confirmed' && bug.reproduction.screenshot !== null,
  );
  const proof = events.findLast((event) => event.type === 'proof.ready');
  const visited = new Set<string>(
    events.flatMap((event) =>
      event.type === 'phase.changed' ? [event.data.phase] : [],
    ),
  );
  return (
    <>
      <PageHeading
        eyebrow="Workspace / Scan"
        title="Scan workspace."
        description={job.request.targetUrl}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={refresh}>
              <RefreshCw aria-hidden="true" />
              Refresh activity
            </Button>
            {source === 'fixture' && (
              <Button
                disabled={advancing || snapshot.terminal}
                onClick={() => void advance()}
              >
                {advancing ? 'Advancing…' : 'Advance simulated step'}
                <ArrowRight aria-hidden="true" />
              </Button>
            )}
          </div>
        }
      />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <JobStatus status={job.status} />
        <span className="text-sm text-muted-foreground">
          Current phase: {job.phase}
        </span>
        <span className="ml-auto break-all font-mono text-[10px] text-muted-foreground">
          {scanId}
        </span>
      </div>
      {(error || actionError) && (
        <div role="alert" className="mb-6">
          <Notice>
            <strong>Activity disconnected.</strong>{' '}
            {actionError || errorMessage(error)} Last validated data remains
            visible.
            <Button variant="outline" className="mt-3" onClick={refresh}>
              Reconnect activity
            </Button>
          </Notice>
        </div>
      )}
      {job.error && (
        <div role="alert" className="mb-6">
          <Notice>{job.error.message}</Notice>
        </div>
      )}
      <div className="product-grid">
        <div className="space-y-9">
          <section aria-labelledby="activity-title">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 id="activity-title" className="text-sm font-semibold">
                {source === 'fixture' ? 'Simulated activity' : 'Agent activity'}
              </h2>
              <span className="font-mono text-[10px] text-muted-foreground">
                cursor {events.at(-1)?.sequence ?? 0} ·{' '}
                {snapshot.terminal
                  ? 'snapshot terminal'
                  : source === 'fixture'
                    ? 'manual playback'
                    : 'polling'}
              </span>
            </div>
            <ol className="divide-y border-y">
              {events.map((event) => (
                <li
                  className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-2 py-3"
                  key={event.sequence}
                >
                  <span className="pt-1 font-mono text-[10px] text-muted-foreground">
                    {event.sequence.toString().padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <p className="break-words text-sm leading-6">
                      {eventTitle(event)}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-muted-foreground">
                      <time dateTime={event.occurredAt}>
                        {event.occurredAt.slice(11, 19)} UTC
                      </time>
                      <span className="font-mono">{event.type}</span>
                      {event.type === 'bug.reported' && (
                        <Link
                          className="text-primary underline underline-offset-4"
                          href={sourceHref(`/bugs/${event.data.bugId}`, source)}
                        >
                          Inspect finding
                        </Link>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="findings-title">
            <h2 id="findings-title" className="mb-4 text-sm font-semibold">
              Findings · {job.confirmedBugCount} confirmed /{' '}
              {job.bugCount - job.confirmedBugCount} suspected
            </h2>
            {bugs.length ? (
              <ul className="divide-y border-y">
                {bugs.map((bug) => (
                  <li className="py-5" key={bug.id}>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Severity value={bug.severity} />
                      <Status
                        tone={
                          bug.status === 'confirmed' ? 'success' : 'warning'
                        }
                      >
                        {bug.status === 'confirmed' ? 'Confirmed' : 'Suspected'}
                        {source === 'fixture' ? ' · fixture' : ''}
                      </Status>
                    </div>
                    <Link
                      href={sourceHref(`/bugs/${bug.id}`, source)}
                      className="text-sm font-medium hover:text-primary hover:underline"
                    >
                      {bug.title}
                    </Link>
                    <p className="mt-2 text-xs leading-6 text-muted-foreground">
                      {bug.impact}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-y py-7 text-sm text-muted-foreground">
                No findings have been supplied yet. A suspicion is not a
                confirmed bug.
              </p>
            )}
          </section>
          <section>
            <h2 className="mb-4 text-sm font-semibold">Browser evidence</h2>
            <ArtifactPanel
              artifact={
                screenshot?.status === 'confirmed'
                  ? screenshot.reproduction.screenshot
                  : null
              }
              services={services}
              title="Screenshot"
            />
          </section>
        </div>
        <aside className="space-y-7">
          <section>
            <h2 className="mb-4 text-sm font-semibold">Recorded phases</h2>
            <ol className="space-y-3">
              {phaseNames.map((phase) => (
                <li
                  key={phase}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span
                    className={`flex items-center gap-2 capitalize ${job.phase === phase ? 'font-medium text-primary' : 'text-muted-foreground'}`}
                  >
                    <Circle
                      className="size-2.5"
                      fill={visited.has(phase) ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                    {phase}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {job.phase === phase
                      ? 'Current'
                      : visited.has(phase)
                        ? 'Recorded'
                        : 'Not recorded'}
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-[11px] leading-5 text-muted-foreground">
              Entering a phase is not a passing execution result.
            </p>
          </section>
          <dl className="metadata border-t pt-5">
            <div>
              <dt>Repository</dt>
              <dd>{job.request.repository.url}</dd>
            </div>
            <div>
              <dt>Pinned commit {source === 'fixture' ? '(synthetic)' : ''}</dt>
              <dd className="font-mono text-xs">
                {job.request.repository.baseCommit}
                <CopyButton
                  value={job.request.repository.baseCommit}
                  label="Copy pinned commit"
                />
              </dd>
            </div>
            <div>
              <dt>Seed</dt>
              <dd className="font-mono">{job.request.seed}</dd>
            </div>
            <div>
              <dt>Registration</dt>
              <dd>
                {source === 'fixture'
                  ? 'Unavailable for simulated evidence'
                  : job.phase === 'attestation' && job.status === 'running'
                    ? 'Registration phase running; no receipt supplied yet'
                    : 'No registered receipt supplied'}
              </dd>
            </div>
          </dl>
          {proof?.type === 'proof.ready' && (
            <section className="border-t pt-5">
              <h2 className="text-sm font-semibold">Available evidence hash</h2>
              <Link
                className="mt-3 inline-flex min-h-11 items-center text-xs text-primary underline underline-offset-4"
                href={sourceHref(`/proofs/${proof.data.proofId}`, source)}
              >
                Inspect evidence package
              </Link>
              <p className="mt-3 break-all font-mono text-[11px] leading-6">
                {proof.data.proofId}
              </p>
              <CopyButton
                value={proof.data.proofId}
                label="Copy available evidence hash"
              />
              <p className="text-xs leading-5 text-muted-foreground">
                {source === 'fixture'
                  ? 'Canonical fixture package. Not an on-chain proof.'
                  : 'An evidence identifier, not a transaction hash.'}
              </p>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
