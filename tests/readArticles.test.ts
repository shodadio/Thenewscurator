import test from 'node:test';
import assert from 'node:assert/strict';
import { READ_ARTICLES_LIMIT, addReadArticle, capReadArticles } from '../lib/readArticles.ts';

// The list of read stories is one browser key rewritten whole on every change. Nothing capped it,
// so it grew a record per story for as long as the reader kept reading.

test('the list keeps the newest reads and drops the oldest', () => {
  assert.deepEqual(capReadArticles(['a', 'b', 'c'], 2), ['b', 'c']);
  assert.deepEqual(capReadArticles(['a', 'b', 'c'], 5), ['a', 'b', 'c']);
});

test('the stored list is capped at the default limit on the way in', () => {
  const long = Array.from({ length: READ_ARTICLES_LIMIT + 50 }, (_, index) => `s${index}`);
  const capped = capReadArticles(long);
  assert.equal(capped.length, READ_ARTICLES_LIMIT);
  assert.equal(capped[0], 's50');
  assert.equal(capped[capped.length - 1], `s${READ_ARTICLES_LIMIT + 49}`);
});

test('a repeated or empty id changes nothing at all', () => {
  const ids = ['a', 'b'];
  assert.equal(addReadArticle(ids, 'a'), ids);
  assert.equal(addReadArticle(ids, ''), ids);
});

test('a new read is appended once and capped', () => {
  assert.deepEqual(addReadArticle(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(addReadArticle(['a', 'b'], 'c', 2), ['b', 'c']);
  // A damaged stored list is repaired on the way through, not carried forward.
  assert.deepEqual(capReadArticles(['a', 'a', '', 'b']), ['a', 'b']);
});
