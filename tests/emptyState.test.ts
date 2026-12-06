import test from 'node:test';
import assert from 'node:assert/strict';
import { digestEmptyCopy, digestEmptyMode, digestEmptyShowsFeeds } from '../lib/emptyState.ts';

// Today used to have one empty screen and one claim: the feeds published nothing. A reader who had
// never added a feed, or had paused them all, was told the same thing as a reader whose library
// genuinely had a quiet day.

test('a reader with no feeds is told to add one, not that their feeds were quiet', () => {
  const mode = digestEmptyMode({ muted: false, unavailable: false, hasSources: false, hasActiveSource: false });
  assert.equal(mode, 'no-feeds');
  const copy = digestEmptyCopy(mode, { mutedCount: 0, unreadableCount: 0 });
  assert.match(copy.heading, /no feeds yet/i);
  assert.match(copy.body, /add a feed|import/i);
  assert.doesNotMatch(copy.body, /last 24 hours/i);
  assert.doesNotMatch(copy.body, /published/i);
});

test('every feed paused is its own empty screen, and says pausing is why', () => {
  const mode = digestEmptyMode({ muted: false, unavailable: false, hasSources: true, hasActiveSource: false });
  assert.equal(mode, 'all-paused');
  const copy = digestEmptyCopy(mode, { mutedCount: 0, unreadableCount: 0 });
  assert.match(copy.heading, /paused/i);
  assert.match(copy.body, /paused/i);
  assert.doesNotMatch(copy.body, /last 24 hours/i);
});

test('a quiet day keeps the wording it already had', () => {
  const mode = digestEmptyMode({ muted: false, unavailable: false, hasSources: true, hasActiveSource: true });
  assert.equal(mode, 'quiet');
  const copy = digestEmptyCopy(mode, { mutedCount: 0, unreadableCount: 0 });
  assert.equal(copy.heading, 'A quiet day for your feeds');
  assert.match(copy.body, /last 24 hours/);
});

test('a muted edition and an unreadable one still win over the feed states', () => {
  assert.equal(digestEmptyMode({ muted: true, unavailable: true, hasSources: false, hasActiveSource: false }), 'muted');
  assert.equal(digestEmptyMode({ muted: false, unavailable: true, hasSources: true, hasActiveSource: false }), 'unavailable');
});

test('the unreadable count is named in full, singular and plural', () => {
  const one = digestEmptyCopy('unavailable', { mutedCount: 0, unreadableCount: 1 });
  const many = digestEmptyCopy('unavailable', { mutedCount: 0, unreadableCount: 3 });
  assert.match(one.body, /this story/i);
  assert.match(many.body, /3 stories/i);
  assert.match(one.heading, /could not be read/i);
});

test('the restore control names how many stories it brings back', () => {
  assert.match(digestEmptyCopy('muted', { mutedCount: 1, unreadableCount: 0 }).restoreLabel, /the hidden story/i);
  assert.match(digestEmptyCopy('muted', { mutedCount: 4, unreadableCount: 0 }).restoreLabel, /4 hidden stories/i);
});

test('only a feed state with something to browse offers the Feeds link', () => {
  assert.equal(digestEmptyShowsFeeds('quiet'), true);
  assert.equal(digestEmptyShowsFeeds('unavailable'), true);
  assert.equal(digestEmptyShowsFeeds('no-feeds'), false);
  assert.equal(digestEmptyShowsFeeds('all-paused'), false);
  assert.equal(digestEmptyShowsFeeds('muted'), false);
});
