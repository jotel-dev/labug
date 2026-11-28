import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
import { ScanEventsResponseSchema } from '@labug/shared/v1';
import { mergeEventPage } from './event-view.ts';

test('event integration assembler deduplicates identical pages without accepting changed identifiers', () => {
  const page = ScanEventsResponseSchema.parse(fixtures.events);
  const first = mergeEventPage([], page);
  assert.deepEqual(mergeEventPage(first, page), first);
  const conflicting = ScanEventsResponseSchema.parse({
    ...page,
    items: page.items.map((event) => ({
      ...event,
      occurredAt: '2026-11-28T00:00:01.000Z',
    })),
  });
  assert.throws(
    () => mergeEventPage(first, conflicting),
    /conflicting content/,
  );
});

test('event integration assembler accepts a contiguous overlapping replay and rejects gaps or foreign scans', () => {
  const firstPage = ScanEventsResponseSchema.parse(fixtures.events);
  const original = firstPage.items[0]!;
  const second = { ...original, sequence: 2 };
  const overlap = ScanEventsResponseSchema.parse({
    ...firstPage,
    items: [original, second],
    nextAfter: 2,
  });
  const events = mergeEventPage(mergeEventPage([], firstPage), overlap);
  assert.deepEqual(
    events.map((event) => event.sequence),
    [1, 2],
  );
  assert.throws(
    () =>
      mergeEventPage([], {
        ...firstPage,
        after: 1,
        items: [second],
        nextAfter: 2,
      }),
    /missing cursor/,
  );
  assert.throws(
    () =>
      mergeEventPage(events, {
        ...firstPage,
        scanId: 'scan_foreign',
        items: [{ ...original, scanId: 'scan_foreign' }],
      }),
    /different scan identity/,
  );
  assert.throws(() =>
    mergeEventPage(events, {
      ...firstPage,
      after: 2,
      items: [second],
      nextAfter: 2,
    }),
  );
});
