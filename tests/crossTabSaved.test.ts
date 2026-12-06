import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeSavedIds,
  mergeSavedStories,
  readSavedIds,
  readSavedStories,
} from '../lib/crossTabSaved.ts';

interface Story { id: string; title: string; fullText?: string }

const story = (id: string, title = id, fullText = ''): Story => ({ id, title, fullText });

// Two tabs write the same two browser keys. With no listener, the tab that wrote last wiped the
// other's saved story, and the reader was never told.

test('a story saved in the other tab is kept', () => {
  assert.deepEqual(
    mergeSavedStories([story('a')], [story('b')]),
    [{ id: 'a', title: 'a', fullText: '' }, { id: 'b', title: 'b', fullText: '' }],
  );
});

test('where both tabs hold a story, the copy in front of this reader wins', () => {
  const merged = mergeSavedStories([story('a', 'here', 'full body')], [story('a', 'there', '')]);
  assert.deepEqual(merged, [{ id: 'a', title: 'here', fullText: 'full body' }]);
});

test('nothing new is the same list, so the screen does not re-render', () => {
  const local = [story('a'), story('b')];
  assert.equal(mergeSavedStories(local, [story('a')]), local);
  assert.equal(mergeSavedStories(local, []), local);
});

test('repeated and blank ids in the other tab are ignored', () => {
  assert.deepEqual(
    mergeSavedStories([story('a')], [story('b'), story('b'), story('')]).map(entry => entry.id),
    ['a', 'b'],
  );
  assert.deepEqual(mergeSavedIds(['a'], ['b', 'a', '', 'b']), ['a', 'b']);
});

test('the saved ids merge the same way, and keep the local order', () => {
  assert.deepEqual(mergeSavedIds(['b', 'a'], ['c', 'a']), ['b', 'a', 'c']);
  const local = ['a'];
  assert.equal(mergeSavedIds(local, ['a']), local);
});

test('the other tab’s stored value is read defensively', () => {
  assert.equal(readSavedIds(null), null);
  assert.equal(readSavedIds('not json'), null);
  assert.equal(readSavedIds('{"a":1}'), null);
  assert.deepEqual(readSavedIds('["a","",2,"b"]'), ['a', 'b']);

  const readStory = (value: unknown): Story | null => {
    const entry = value as { id?: unknown; title?: unknown };
    return typeof entry?.id === 'string' && entry.id ? story(entry.id, String(entry.title || entry.id)) : null;
  };
  assert.equal(readSavedStories(null, readStory), null);
  assert.equal(readSavedStories('nonsense', readStory), null);
  assert.deepEqual(readSavedStories('[{"id":"a","title":"A"},{"id":""},3]', readStory), [story('a', 'A')]);
});
