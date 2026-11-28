'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { parseDraftTarget } from '@/lib/integration';
import { scanRequest, emptyScanFields, type ScanFields } from '@/lib/scan-form';
import {
  sourceHref,
  scopeServices,
  type SourceMode,
} from '@/lib/product-services';
import { sampleRequest } from '@/lib/fixture-api';
import { errorMessage } from '@/lib/product-api';
import { useProduct } from '@/components/product-context';
import { useResource } from '@/components/use-resource';
import type { ScanRequest } from '@labug/shared/v1';
export function ScanDraft({ source = 'api' }: { source?: SourceMode }) {
  const router = useRouter();
  const services = useProduct(source);
  const [fields, setFields] = useState<ScanFields>(emptyScanFields);
  const [authorized, setAuthorized] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const issueSummary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (issues.length) issueSummary.current?.focus();
  }, [issues]);
  const prepared = useRef<{ request: ScanRequest; key: string } | null>(null);
  const mutation = useRef<AbortController | null>(null);
  useEffect(() => () => mutation.current?.abort(), []);
  const loadHealth = useCallback(
    (signal: AbortSignal) => scopeServices(services, signal).api.health(),
    [services],
  );
  const { result: health, retry } = useResource(
    `scan-health:${source}`,
    loadHealth,
  );
  const apiReady =
    health.state === 'ready' &&
    health.value.components.engine === 'ready' &&
    health.value.components.browser === 'ready';
  function change<K extends keyof ScanFields>(name: K, value: ScanFields[K]) {
    setFields((current) => ({ ...current, [name]: value }));
    setSaved(false);
    setError(null);
    setIssues([]);
    prepared.current = null;
  }
  async function start() {
    const parsed = scanRequest(fields, authorized);
    if (!parsed.success) {
      setIssues(
        parsed.error.issues.map(
          (issue) =>
            `${issue.path.join('.') || 'Authorization'}: ${issue.path.includes('baseCommit') ? 'Enter the full 40-character lowercase commit hash. Branch names are not supported.' : issue.message}`,
        ),
      );
      return;
    }
    if (source === 'api' && !apiReady) {
      setIssues([
        'The engine and authenticated session must be connected before a real scan can start.',
      ]);
      return;
    }
    prepared.current ??= { request: parsed.data, key: crypto.randomUUID() };
    setSubmitting(true);
    setIssues([]);
    const controller = new AbortController();
    mutation.current = controller;
    try {
      const job = await scopeServices(
        services,
        controller.signal,
      ).api.createScan(prepared.current.request, prepared.current.key);
      if (controller.signal.aborted) return;
      router.push(sourceHref(`/scans/${job.id}`, source));
    } catch (failure) {
      if (!controller.signal.aborted) setIssues([errorMessage(failure)]);
    } finally {
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }
  return (
    <form
      className="mt-10 space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        try {
          change('target', parseDraftTarget(fields.target));
          setError(null);
          setSaved(true);
        } catch {
          setSaved(false);
          setError('Use an HTTP(S) URL without credentials or a fragment.');
        }
      }}
    >
      <div>
        <label htmlFor="target-url" className="text-sm font-medium">
          Target URL
        </label>
        <input
          required
          type="url"
          id="target-url"
          value={fields.target}
          onChange={(event) => {
            change('target', event.target.value);
          }}
          placeholder="https://your-authorized-app.example"
          aria-describedby="target-help target-error"
          aria-invalid={error !== null}
          className="mt-2 h-12 w-full rounded-md border border-input px-3 text-sm"
        />
        <p
          id="target-help"
          className="mt-2 text-xs leading-5 text-muted-foreground"
        >
          A draft is not authorization. The engine must enforce an exact
          allowlist and reject private-network access.
        </p>
      </div>
      {error && (
        <p id="target-error" role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="repository">
            Repository URL
          </label>
          <input
            id="repository"
            className="field font-mono"
            type="url"
            value={fields.repository}
            onChange={(event) => change('repository', event.target.value)}
            placeholder="https://github.com/owner/repository.git"
          />
          <p className="field-help">
            Exact HTTPS repository identity. Required to submit a scan; optional
            for a local URL draft.
          </p>
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="commit">
            Pinned commit
          </label>
          <input
            id="commit"
            className="field font-mono"
            value={fields.commit}
            onChange={(event) => change('commit', event.target.value)}
            placeholder="Full 40-character Git commit"
            autoComplete="off"
          />
          <p className="field-help">
            The proposed API accepts a full commit, not a branch name.
          </p>
        </div>
        <div>
          <label className="field-label" htmlFor="actor">
            Owner identifier
          </label>
          <input
            id="actor"
            className="field"
            value={fields.actor}
            onChange={(event) => change('actor', event.target.value)}
            placeholder={
              source === 'fixture' ? 'fixture-owner' : 'Authenticated owner ID'
            }
          />
          <p className="field-help">
            The API must bind this value to your authenticated session.
          </p>
        </div>
        <div>
          <label className="field-label" htmlFor="seed">
            Deterministic seed
          </label>
          <input
            id="seed"
            className="field font-mono"
            value={fields.seed}
            onChange={(event) => change('seed', event.target.value)}
          />
          <p className="field-help">16 lowercase hexadecimal characters.</p>
        </div>
      </div>
      <details className="rounded-md border p-4">
        <summary className="cursor-pointer text-sm font-medium">
          Scope and resource limits
        </summary>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="field-label" htmlFor="local-exception">
              Local target permission
            </label>
            <select
              id="local-exception"
              className="field"
              value={fields.localException ? 'allowed' : 'none'}
              onChange={(event) =>
                change('localException', event.target.value === 'allowed')
              }
            >
              <option value="none">No internal-network exception</option>
              <option value="allowed">
                Allow exactly http://127.0.0.1:3001
              </option>
            </select>
            <p className="field-help">
              This exception cannot authorize another address, port or redirect.
              Authorization expires 15 minutes after submission.
            </p>
          </div>
          {(
            [
              ['maxActions', 'Maximum actions'],
              ['maxDurationMs', 'Time limit (ms)'],
              ['maxRetries', 'Maximum retries'],
              ['memoryMiB', 'Memory limit (MiB)'],
              ['cpuMillis', 'CPU time (ms)'],
              ['maxFuzzCases', 'Maximum fuzz cases'],
              ['maxEvidenceBytes', 'Evidence budget (bytes)'],
            ] as const
          ).map(([name, label]) => (
            <div key={name}>
              <label className="field-label" htmlFor={name}>
                {label}
              </label>
              <input
                id={name}
                className="field font-mono"
                type="number"
                min="0"
                value={fields[name]}
                onChange={(event) => change(name, event.target.value)}
              />
            </div>
          ))}
        </div>
      </details>
      {source === 'fixture' && (
        <div className="border-y py-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setFields({
                ...emptyScanFields,
                target: sampleRequest.targetUrl,
                repository: sampleRequest.repository.url,
                commit: sampleRequest.repository.baseCommit,
                actor: 'fixture-owner',
                localException: true,
              });
              prepared.current = null;
              setIssues([]);
              setSaved(false);
            }}
          >
            Use explicit local fixture configuration
          </Button>
          <p className="field-help">
            Synthetic repository/commit values. This simulation never contacts
            the target.
          </p>
        </div>
      )}
      <label className="flex items-start gap-3 rounded-md border p-4 text-sm leading-6">
        <input
          type="checkbox"
          required
          checked={authorized}
          onChange={(event) => {
            setAuthorized(event.target.checked);
            setSaved(false);
            prepared.current = null;
          }}
          className="mt-1 size-4 accent-primary"
        />
        I own this application or have explicit permission to test it within an
        agreed scope.
      </label>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={!authorized}>
          Review local draft
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void start()}
          disabled={
            !authorized || submitting || (source === 'api' && !apiReady)
          }
        >
          {submitting
            ? 'Submitting…'
            : source === 'fixture'
              ? 'Start simulated scan'
              : 'Submit authorized scan'}
        </Button>
      </div>
      {source === 'api' && (
        <div className="text-xs leading-6 text-muted-foreground">
          {health.state === 'loading'
            ? 'Checking API availability…'
            : apiReady
              ? 'API engine available. Server authorization is still required.'
              : 'The engine is not connected. Real scan submission is unavailable.'}
          {!apiReady && health.state !== 'loading' && (
            <Button type="button" size="sm" variant="ghost" onClick={retry}>
              Retry API connection
            </Button>
          )}
        </div>
      )}
      {issues.length > 0 && (
        <div
          id="scan-errors"
          ref={issueSummary}
          tabIndex={-1}
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <p className="font-medium">Review the scan configuration.</p>
          <ul className="mt-2 list-inside list-disc space-y-1 break-words">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
      {saved && (
        <div
          role="status"
          className="rounded-md border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900"
        >
          <strong>Local draft ready.</strong>
          <p className="break-all font-mono text-xs">{fields.target}</p>
          <p>No scan has started. This draft sends no API request.</p>
        </div>
      )}
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <LockKeyhole size={14} aria-hidden="true" />
        Drafts do not contact your target or start background execution.
      </p>
    </form>
  );
}
