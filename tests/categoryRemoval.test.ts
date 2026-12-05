import test from 'node:test';
import assert from 'node:assert/strict';

import { feedCountsByCategory, withoutCategoryEverywhere } from '../lib/categoryRemoval.ts';

const sources = [
  { id: 'a', folder: 'General', categories: ['Tech & Policy', 'Economics'] },
  { id: 'b', folder: 'Global Tech', categories: ['tech & policy', 'General'] },
  { id: 'c', folder: 'Design & Craft', categories: ['Tech & Policy'] },
];

test('a category counts each feed that carries it once, whatever its case', () => {
  const counts = feedCountsByCategory(sources);

  assert.equal(counts['tech & policy'], 3);
  assert.equal(counts.economics, 1);
  assert.equal(counts.general, 1);
  assert.equal(counts['design & craft'], undefined);
});

test('a feed listing the same category twice is still one feed', () => {
  const doubled = [{ id: 'a', categories: ['Markets', 'markets'] }];

  assert.equal(feedCountsByCategory(doubled).markets, 1);
});

test('removing a category clears it from every feed that carries it', () => {
  const result = withoutCategoryEverywhere(sources, 'Tech & Policy');

  assert.equal(result.removedFrom, 3);
  assert.deepEqual(result.sources.map(source => source.categories), [
    ['Economics'],
    ['General'],
    [],
  ]);
});

test('a category nothing carries is reported as no change and leaves the list alone', () => {
  const result = withoutCategoryEverywhere(sources, 'Ancient History');

  assert.equal(result.removedFrom, 0);
  assert.deepEqual(result.sources, sources);
});

test('the feed it was taken from keeps its other categories in order', () => {
  const result = withoutCategoryEverywhere(
    [{ id: 'a', categories: ['Economics', 'Tech & Policy', 'Software & AI'] }],
    'tech & policy',
  );

  assert.deepEqual(result.sources[0].categories, ['Economics', 'Software & AI']);
});
