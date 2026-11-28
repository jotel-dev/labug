import {
  ScanEventsResponseSchema,
  canonicalize,
  type ScanEvent,
  type ScanEventsResponse,
} from '@labug/shared/v1';
import { ProductError } from './product-api.ts';

/** Local idempotent assembly only. HTTP still requires the exact requested cursor. */
export function mergeEventPage(
  current: readonly ScanEvent[],
  page: ScanEventsResponse,
): ScanEvent[] {
  const parsed = ScanEventsResponseSchema.parse(page);
  const last = current.at(-1)?.sequence ?? 0;
  if (
    parsed.after > last ||
    (current[0] && current[0].scanId !== parsed.scanId)
  )
    throw new ProductError(
      'STATE_CONFLICT',
      'The event stream has a missing cursor or a different scan identity.',
    );
  const known = new Map(current.map((event) => [event.sequence, event]));
  for (const event of parsed.items) {
    const previous = known.get(event.sequence);
    if (
      event.sequence <= last &&
      (!previous || canonicalize(previous) !== canonicalize(event))
    )
      throw new ProductError(
        'STATE_CONFLICT',
        'A repeated event identifier has conflicting content. Reconnect without accepting the changed history.',
      );
  }
  const fresh = parsed.items.filter((event) => event.sequence > last);
  if (current.length + fresh.length > 2000)
    throw new ProductError(
      'RESOURCE_LIMIT',
      'The 2,000-event display limit was reached. Inspect retained evidence before opening a fresh view.',
    );
  return appendEvents(current, {
    ...parsed,
    after: last,
    items: fresh,
    nextAfter: Math.max(last, parsed.nextAfter),
  });
}
export function appendEvents(
  current: readonly ScanEvent[],
  page: ScanEventsResponse,
): ScanEvent[] {
  const parsed = ScanEventsResponseSchema.parse(page);
  const after = current.at(-1)?.sequence ?? 0;
  if (
    after !== parsed.after ||
    (current[0] && current[0].scanId !== parsed.scanId)
  )
    throw new Error('Event history identity or cursor mismatch.');
  if (current.length + parsed.items.length > 2000)
    throw new Error(
      'The event display limit was reached. Inspect the stored evidence or start a fresh view.',
    );
  return [...current, ...parsed.items];
}
export function eventTitle(event: ScanEvent): string {
  switch (event.type) {
    case 'scan.status':
      return `Scan ${event.data.status}`;
    case 'phase.changed':
      return `${event.data.phase[0]?.toUpperCase()}${event.data.phase.slice(1)} phase entered`;
    case 'bug.reported':
      return `${event.data.status === 'confirmed' ? 'Confirmed' : 'Suspected'} finding recorded`;
    case 'fix.status':
      return `Fix ${event.data.status}`;
    case 'log':
      return event.data.message;
    case 'proof.ready':
      return 'Evidence package available';
  }
}
/** Display supplied unified diff content only; never constructs an imagined source file. */
export function diffSides(
  diff: string,
): { before: string; after: string } | null {
  if (!/^@@ /m.test(diff) || !/^--- /m.test(diff) || !/^\+\+\+ /m.test(diff))
    return null;
  const before: string[] = [];
  const after: string[] = [];
  let inHunk = false;
  for (const line of diff.split('\n')) {
    if (
      line.startsWith('--- ') ||
      line.startsWith('+++ ') ||
      line.startsWith('diff --git ')
    ) {
      inHunk = false;
      continue;
    }
    if (line.startsWith('@@ ')) {
      inHunk = true;
      continue;
    }
    if (!inHunk || line.startsWith('\\')) continue;
    if (line.startsWith('-')) before.push(line.slice(1));
    else if (line.startsWith('+')) after.push(line.slice(1));
    else if (line.startsWith(' ')) {
      before.push(line.slice(1));
      after.push(line.slice(1));
    }
  }
  return { before: before.join('\n'), after: after.join('\n') };
}
