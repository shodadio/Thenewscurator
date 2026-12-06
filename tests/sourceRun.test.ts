import test from 'node:test';
import assert from 'node:assert/strict';

import { planSourceRun } from '../lib/sourceRun.ts';

// A library wider than one run is the normal case: forty feeds, one run that can read fourteen.
// The lie this guards against is the app reading the same fourteen for ever, and never telling the
// reader that the other twenty-six were not looked at.
interface TestSource {
  id: string;
  title: string;
  feedUrl: string;
  status: string;
}

const library = (count: number): TestSource[] => Array.from({ length: count }, (_, index) => ({
  id: `src_${index}`,
  title: `Publication ${index}`,
  feedUrl: `https://example${index}.com/feed.xml`,
  status: 'active',
}));

const dayKey = (day: number): string =>
  new Date(Date.UTC(2026, 0, 1) + day * 86_400_000).toISOString().slice(0, 10);

test('a run reads its cap and names every feed it did not read', () => {
  const sources = library(40);
  const { run, skipped } = planSourceRun(sources, { maxPerRun: 14, dayKey: dayKey(0) });

  assert.equal(run.length, 14);
  assert.equal(skipped.length, 26);
  assert.equal(
    new Set([...run, ...skipped].map((source: TestSource) => source.id)).size,
    40,
    'every feed is accounted for: read or skipped, never silently dropped',
  );
  assert.equal(new Set(run.map((source: TestSource) => source.id)).size, 14, 'a feed is never fetched twice in one run');
});

test('a library that fits the cap is read whole', () => {
  const sources = library(9);
  const { run, skipped } = planSourceRun(sources, { maxPerRun: 14, dayKey: dayKey(0) });

  assert.deepEqual(run.map((source: TestSource) => source.id), sources.map((source: TestSource) => source.id));
  assert.deepEqual(skipped, []);
});

test('the same day plans the same run, so two devices asking at once agree', () => {
  const sources = library(40);
  const first = planSourceRun(sources, { maxPerRun: 14, dayKey: dayKey(3) });
  const second = planSourceRun(sources, { maxPerRun: 14, dayKey: dayKey(3) });

  assert.deepEqual(
    first.run.map((source: TestSource) => source.id),
    second.run.map((source: TestSource) => source.id),
  );
});

test('a feed is never starved: a month of ordinary builds reaches the whole library', () => {
  const sources = library(40);
  const seen = new Set<string>();

  for (let day = 0; day < 30; day += 1) {
    planSourceRun(sources, { maxPerRun: 14, dayKey: dayKey(day) }).run
      .forEach((source: TestSource) => seen.add(source.id));
  }

  // The failing feed of the frozen seed: yesterday's run and today's are the same fourteen, so
  // twenty-six publications can never reach Today however long the reader waits.
  assert.deepEqual([...seen].sort(), sources.map((source: TestSource) => source.id).sort());
});
