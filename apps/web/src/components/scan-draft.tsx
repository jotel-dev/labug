'use client';
import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { parseDraftTarget } from '@/lib/integration';
export function ScanDraft() {
  const [url, setUrl] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-10 space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        try {
          setUrl(parseDraftTarget(url));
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
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            setSaved(false);
            setError(null);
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
      <label className="flex items-start gap-3 rounded-md border p-4 text-sm leading-6">
        <input
          type="checkbox"
          required
          checked={authorized}
          onChange={(event) => {
            setAuthorized(event.target.checked);
            setSaved(false);
          }}
          className="mt-1 size-4 accent-primary"
        />
        I own this application or have explicit permission to test it within an
        agreed scope.
      </label>
      <Button type="submit" disabled={!authorized}>
        Review local draft
      </Button>
      {saved && (
        <div
          role="status"
          className="rounded-md border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900"
        >
          <strong>Local draft ready.</strong>
          <p className="break-all font-mono text-xs">{url}</p>
          <p>No scan has started. The engine API is not connected.</p>
        </div>
      )}
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <LockKeyhole size={14} aria-hidden="true" />
        No network request, storage or background execution.
      </p>
    </form>
  );
}
