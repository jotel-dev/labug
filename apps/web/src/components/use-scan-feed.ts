'use client';
import { useEffect, useRef, useState } from 'react';
import type { BugReport, ScanEvent, ScanJob } from '@labug/shared/v1';
import type { ProductServices, SourceMode } from '@/lib/product-services';
import { appendEvents } from '@/lib/event-view';
import { ProductError } from '@/lib/product-api';
type Snapshot = {
  job: ScanJob;
  bugs: BugReport[];
  events: ScanEvent[];
  terminal: boolean;
};
export function useScanFeed(
  id: string,
  source: SourceMode,
  services: ProductServices,
) {
  const key = `${source}:${id}`;
  const cache = useRef<{ key: string; after: number; events: ScanEvent[] }>({
    key,
    after: 0,
    events: [],
  });
  const [view, setView] = useState<{
    key: string;
    snapshot: Snapshot | null;
    error: unknown;
  }>({ key, snapshot: null, error: null });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (cache.current.key !== key)
      cache.current = { key, after: 0, events: [] };
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    async function poll() {
      try {
        const previous = cache.current;
        const page = await services.api.getEvents(id, previous.after);
        const [job, bugs] = await Promise.all([
          services.api.getScan(id),
          services.api.getBugs(id),
        ]);
        if (!active) return;
        const events = appendEvents(previous.events, page);
        cache.current = { key, after: page.nextAfter, events };
        setView({
          key,
          snapshot: { job, bugs: bugs.items, events, terminal: page.terminal },
          error: null,
        });
        if (Date.now() - started > 600_000 && !page.terminal)
          throw new ProductError(
            'TIMEOUT',
            'Polling window ended. Reconnect to continue reading stored events.',
          );
        if (page.items.length === 200) timer = setTimeout(() => void poll(), 0);
        else if (!page.terminal && source === 'api')
          timer = setTimeout(() => void poll(), 1500);
      } catch (error) {
        if (active)
          setView((current) => ({
            key,
            snapshot: current.key === key ? current.snapshot : null,
            error,
          }));
      }
    }
    void poll();
    return () => {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [id, key, revision, services, source]);
  return {
    snapshot: view.key === key ? view.snapshot : null,
    error: view.key === key ? view.error : null,
    refresh: () => setRevision((value) => value + 1),
  };
}
