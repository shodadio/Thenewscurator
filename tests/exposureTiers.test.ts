import assert from 'node:assert/strict';
import test from 'node:test';

import { buildExposurePenalty } from '../lib/ranking';

// A piece the browser already showed is pushed down, hardest right after it ran. The hours and
// the weights are written down once; the function used to carry its own copy of the same ladder,
// so moving a step meant finding both. These are the ladder's own edges, stated as literals so a
// change to either copy would show up here.
const now = Date.UTC(2026, 11, 6, 12, 0, 0);
const hoursAgo = (hours: number) => ({ id: 'story-1', shownAt: now - hours * 60 * 60 * 1000 });
const penaltyAt = (hours: number) => buildExposurePenalty([hoursAgo(hours)], now).get('story-1') || 0;

test('a story shown just now is pushed down hardest', () => {
  assert.equal(penaltyAt(0), 65);
  assert.equal(penaltyAt(17.9), 65);
});

test('the penalty steps down as the showing ages', () => {
  assert.equal(penaltyAt(18), 28);
  assert.equal(penaltyAt(71.9), 28);
  assert.equal(penaltyAt(72), 8);
  assert.equal(penaltyAt(335.9), 8);
});

test('two weeks on, a story is no longer held back', () => {
  assert.equal(penaltyAt(336), 0);
  assert.equal(penaltyAt(1000), 0);
});
