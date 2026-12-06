import test from 'node:test';
import assert from 'node:assert/strict';

import { buildReadableDigest } from '../lib/digestAvailability.ts';

interface Item {
  id: string;
  source: string;
  articleUnavailable?: boolean;
  otherAngles?: Array<{ id?: string }>;
}

// The backfill draws from the whole ranked pool, so it can fetch page after page with nothing to
// show for it, and the pool still holds the other reports of an event the edition already shows
// once. Both limits are tested here.

test('the backfill stops at its deadline instead of walking the whole pool', async () => {
  let clock = 0;
  let enrichCalls = 0;
  const candidates: Item[] = Array.from({ length: 60 }, (_, index) => ({
    id: `empty-${index}`,
    source: `S${index}`,
  }));

  const digest = await buildReadableDigest(
    [],
    candidates,
    3,
    1,
    async items => {
      enrichCalls += 1;
      clock += 10;
      return items.map(item => ({ ...item, articleUnavailable: true }));
    },
    6,
    { deadlineMs: 15, now: () => clock },
  );

  assert.deepEqual(digest, []);
  assert.equal(enrichCalls, 2);
});

test('a folded-away report of a story already in the edition is not drawn in', async () => {
  const selected: Item[] = [
    { id: 'main-report', source: 'A', otherAngles: [{ id: 'second-report' }] },
  ];
  const ranked: Item[] = [
    ...selected,
    { id: 'second-report', source: 'B' },
    { id: 'unrelated', source: 'C' },
  ];

  const digest = await buildReadableDigest(
    selected,
    ranked,
    2,
    2,
    async items => items,
    6,
    { deadlineMs: 10_000 },
  );

  assert.deepEqual(digest.map(item => item.id), ['main-report', 'unrelated']);
});

test('a report that names the card already included is left out too', async () => {
  const selected: Item[] = [{ id: 'first', source: 'A' }];
  const ranked: Item[] = [
    ...selected,
    { id: 'angle', source: 'B', otherAngles: [{ id: 'first' }] },
  ];

  const digest = await buildReadableDigest(
    selected,
    ranked,
    2,
    2,
    async items => items,
    6,
    { deadlineMs: 10_000 },
  );

  assert.deepEqual(digest.map(item => item.id), ['first']);
});
