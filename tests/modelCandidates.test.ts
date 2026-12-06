import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODEL_CANDIDATE_LIMIT,
  modelCandidateFor,
  modelCandidates,
} from '../lib/modelCandidates.ts';

// The model was handed the local engine's own top 30, so it could only reorder a decision the
// engine had already made. These tests pin the spread that lets the model disagree.

interface PoolItem {
  id: string;
  title: string;
  source: string;
  folder: string;
  categories?: string[];
  summary?: string;
  readTime?: string;
  _interest?: string;
  _less?: string;
  _semantic?: number;
}

const pool = (size: number): PoolItem[] => Array.from({ length: size }, (_, index) => ({
  id: `story-${index}`,
  title: `Story ${index}`,
  source: `Source ${index % 7}`,
  folder: index % 2 ? 'Technology' : 'Culture',
  summary: `Summary ${index}`,
  readTime: `${2 + (index % 5)} min read`,
  _semantic: index / 1000,
}));

test('the model sees a spread of the pool, not only the local top 30', () => {
  const chosen = modelCandidates(pool(200));
  const indices = chosen.map(entry => entry.idx);

  assert.equal(chosen.length, MODEL_CANDIDATE_LIMIT);
  assert.equal(new Set(indices).size, indices.length, 'indices are unique');
  assert.deepEqual([...indices].sort((a, b) => a - b), indices, 'indices stay in pool order');

  // The engine's own favourites are kept, so a good local pick is never hidden from the model.
  assert.deepEqual(indices.slice(0, 10), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // And the list reaches past the thirtieth story, which it never used to.
  assert.ok(Math.max(...indices) >= 30, `deepest index was ${Math.max(...indices)}`);
  // The spread covers the pool rather than clustering at the top.
  assert.ok(Math.max(...indices) > 100, `deepest index was ${Math.max(...indices)}`);
});

test('a pool smaller than the limit is sent whole, in order', () => {
  const chosen = modelCandidates(pool(12));
  assert.deepEqual(chosen.map(entry => entry.idx), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test('the limit is a hard bound whatever the pool size', () => {
  for (const size of [0, 1, 39, 40, 41, 5000]) {
    assert.ok(modelCandidates(pool(size)).length <= MODEL_CANDIDATE_LIMIT, `pool of ${size}`);
  }
});

test('each candidate carries the fields the model reasons with, and its own pool index', () => {
  const item: PoolItem = {
    ...pool(1)[0],
    id: 'story-7',
    title: 'A title',
    source: 'A source',
    folder: 'Technology',
    categories: ['AI'],
    summary: 'A summary',
    readTime: '4 min read',
    _interest: 'AI',
    _less: 'Sport',
    _semantic: 0.123456,
  };

  const payload = modelCandidateFor(item, 7, ['story-7']);

  assert.equal(payload.idx, 7);
  assert.equal(payload.id, 'story-7');
  assert.equal(payload.title, 'A title');
  assert.equal(payload.source, 'A source');
  assert.equal(payload.folder, 'Technology');
  assert.deepEqual(payload.categories, ['AI']);
  assert.equal(payload.summary, 'A summary');
  assert.equal(payload.readTime, '4 min read');
  assert.equal(payload.isLiked, true);
  assert.equal(payload.matchesPreferredTopic, true);
  assert.equal(payload.matchesLessTopic, true);
  assert.equal(payload.semanticScore, 0.123, 'rounded to three decimals');

  const unliked = modelCandidateFor({ ...item, _interest: undefined, _less: undefined, _semantic: undefined }, 0, []);
  assert.equal(unliked.isLiked, false);
  assert.equal(unliked.matchesPreferredTopic, false);
  assert.equal(unliked.matchesLessTopic, false);
  assert.equal(unliked.semanticScore, 0);
});
