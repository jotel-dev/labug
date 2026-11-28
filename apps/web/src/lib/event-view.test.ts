import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixtures from '@labug/shared/fixtures/v1.json' with { type: 'json' };
import { ArtifactSchema, ScanEventsResponseSchema } from '@labug/shared/v1';
import { appendEvents, diffSides, eventTitle } from './event-view.ts';
import { checkedArtifact } from './browser-evidence.ts';
import { DISPLAY_PATCH } from './fixture-api.ts';
test('event pages retain order and reject replayed, foreign or missing cursors', () => {
  const page = ScanEventsResponseSchema.parse(fixtures.events);
  const events = appendEvents([], page);
  assert.equal(events.length, page.items.length);
  assert.match(eventTitle(events[0]!), /Scan/);
  assert.throws(() => appendEvents(events, page), /cursor mismatch/);
  assert.throws(() => appendEvents([], { ...page, after: 1 }));
});
test('split diff contains only supplied hunk content and plaintext is not invented as a patch', () => {
  assert.deepEqual(diffSides(DISPLAY_PATCH), {
    before: "export const label = 'pending';",
    after: "export const label = 'ready';",
  });
  assert.equal(diffSides('SIMULATED patch metadata only.'), null);
});
test('artifact display rejects changed bytes instead of showing unverified source', async () => {
  const artifact = ArtifactSchema.parse(
    fixtures.proof.manifest.reproduction.test,
  );
  await assert.rejects(
    checkedArtifact(artifact, new TextEncoder().encode('changed test source')),
    /do not match/,
  );
});
