'use client';
import { useCallback } from 'react';
import Link from 'next/link';
import { useProduct } from '@/components/product-context';
import { useResource } from '@/components/use-resource';
import { JobStatus, Notice, PageHeading } from '@/components/product-ui';
import { Button } from '@/components/ui/button';
import { sourceHref, type SourceMode } from '@/lib/product-services';
import { errorMessage } from '@/lib/product-api';
export function ScanSummary({
  scanId,
  source,
}: {
  scanId: string;
  source: SourceMode;
}) {
  const services = useProduct(source);
  const load = useCallback(
    () => services.api.getScan(scanId),
    [services, scanId],
  );
  const { result, retry } = useResource(`scan:${source}:${scanId}`, load);
  return (
    <>
      <PageHeading
        eyebrow="Workspace / Scan"
        title="Scan overview."
        description={scanId}
      />
      {result.state === 'loading' ? (
        <p role="status">Loading scan…</p>
      ) : result.state === 'error' ? (
        <div role="alert">
          <Notice>
            {errorMessage(result.error)}
            <Button onClick={retry} variant="outline" className="mt-3">
              Retry scan
            </Button>
          </Notice>
        </div>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap gap-3">
            <JobStatus status={result.value.status} />
            <span className="text-sm text-muted-foreground">
              Current phase: {result.value.phase}
            </span>
          </div>
          <dl className="metadata border-y py-6">
            <div>
              <dt>Authorized target</dt>
              <dd className="font-mono">{result.value.request.targetUrl}</dd>
            </div>
            <div>
              <dt>Repository</dt>
              <dd className="font-mono">
                {result.value.request.repository.url}
              </dd>
            </div>
            <div>
              <dt>
                Pinned commit {source === 'fixture' ? '(fixture value)' : ''}
              </dt>
              <dd className="font-mono">
                {result.value.request.repository.baseCommit}
              </dd>
            </div>
          </dl>
        </>
      )}
      <Button asChild variant="outline" className="mt-8">
        <Link href={sourceHref('/dashboard', source)}>Back to overview</Link>
      </Button>
    </>
  );
}
