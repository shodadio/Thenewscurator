import test from 'node:test';
import assert from 'node:assert/strict';

import { mapWithConcurrency } from '../lib/mapWithConcurrency.ts';

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

test('never runs more than the ceiling at once', async () => {
  let inFlight = 0;
  let peak = 0;

  const results = await mapWithConcurrency(Array.from({ length: 30 }, (_, i) => i), 6, async (item) => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await pause(1);
    inFlight -= 1;
    return item * 2;
  });

  assert.equal(peak, 6);
  assert.equal(results.length, 30);
});

test('results keep the order of the input, however the work interleaves', async () => {
  // The last item finishes first, and the answer still follows the input.
  const results = await mapWithConcurrency([30, 10, 20, 1], 4, async (ms) => {
    await pause(ms / 10);
    return ms;
  });

  assert.deepEqual(results, [30, 10, 20, 1]);
});

test('an empty list does no work and answers empty', async () => {
  let calls = 0;
  const results = await mapWithConcurrency([], 6, async () => {
    calls += 1;
    return 1;
  });

  assert.deepEqual(results, []);
  assert.equal(calls, 0);
});

test('a ceiling larger than the list simply runs every item once', async () => {
  let calls = 0;
  const results = await mapWithConcurrency(['a', 'b'], 100, async (item) => {
    calls += 1;
    return item.toUpperCase();
  });

  assert.deepEqual(results, ['A', 'B']);
  assert.equal(calls, 2);
});

test('a ceiling below one still makes progress instead of hanging', async () => {
  const results = await mapWithConcurrency([1, 2, 3], 0, async (item) => item + 1);

  assert.deepEqual(results, [2, 3, 4]);
});
