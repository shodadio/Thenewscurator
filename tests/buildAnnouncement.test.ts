import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILD_FAILED,
  BUILD_STARTING,
  BUILD_STOPPED,
  buildFinishedAnnouncement,
} from '../lib/buildAnnouncement.ts';

// The only status the page announced was the loading line, and it left the screen at the exact
// moment the edition arrived. A reader using a screen reader heard the build start and never heard
// it finish.

test('a build that starts says it is building', () => {
  assert.match(BUILD_STARTING, /building/i);
});

test('a finished build says how many stories arrived', () => {
  assert.equal(buildFinishedAnnouncement(1), 'Today\u2019s edition is ready: 1 story.');
  assert.equal(buildFinishedAnnouncement(4), 'Today\u2019s edition is ready: 4 stories.');
});

test('a build that found nothing does not claim an edition is ready', () => {
  const none = buildFinishedAnnouncement(0);
  assert.match(none, /no new stories/i);
  assert.doesNotMatch(none, /ready/i);
});

test('a failed build and a stopped one are told apart', () => {
  assert.match(BUILD_FAILED, /could not be built/i);
  assert.match(BUILD_FAILED, /try again/i);
  assert.notEqual(BUILD_STOPPED, BUILD_FAILED);
});

test('every announcement is a different sentence, so the live region changes', () => {
  const spoken = [BUILD_STARTING, buildFinishedAnnouncement(2), buildFinishedAnnouncement(0), BUILD_FAILED, BUILD_STOPPED];
  assert.equal(new Set(spoken).size, spoken.length);
});
