import test from 'node:test';
import assert from 'node:assert/strict';

import { keepsEditionPlace } from '../lib/editionPlacement.ts';

const youtube = { url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', kind: 'embed' };
const clip = { url: 'https://cdn.example.com/clip.mp4', kind: 'file' };

test('a video-only piece keeps its place in the edition', () => {
  // A channel feed's whole item: no body in the feed, no article on the page, only the player.
  assert.equal(keepsEditionPlace({ stub: true, articleUnavailable: true, video: youtube }), true);
  assert.equal(keepsEditionPlace({ stub: true, articleUnavailable: true, video: clip }), true);
});

test('a stub with nothing behind its card loses its place', () => {
  assert.equal(keepsEditionPlace({ stub: true, articleUnavailable: true }), false);
});

test('a stub whose page gave prose keeps its place', () => {
  assert.equal(keepsEditionPlace({ stub: true, articleUnavailable: false }), true);
});

test('a story with a body keeps its place whatever the page said', () => {
  assert.equal(keepsEditionPlace({ stub: false, articleUnavailable: true }), true);
  assert.equal(keepsEditionPlace({ stub: false }), true);
});

test('a video the app cannot play does not hold a slot open', () => {
  // A damaged save, a hand-edited backup, or a frame from a host we do not trust.
  assert.equal(keepsEditionPlace({
    stub: true,
    articleUnavailable: true,
    video: { url: 'https://example.com/player', kind: 'embed' },
  }), false);
  assert.equal(keepsEditionPlace({
    stub: true,
    articleUnavailable: true,
    video: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  }), false);
});
