import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { carouselEdges } from '../lib/carouselEdges';

// The strip of source circles scrolls sideways with its scrollbar hidden. These cases pin down
// when each end of the strip should show its hint: circles past an edge by a visible amount, none
// when they all fit or only a sliver is hidden, and nothing at an end the reader has reached.

test('a strip whose circles all fit shows no hint', () => {
  const edges = carouselEdges({ scrollLeft: 0, clientWidth: 320, scrollWidth: 320 });
  assert.deepEqual(edges, { moreBefore: false, moreAfter: false });
});

test('the start of a wider strip points only to the right', () => {
  const edges = carouselEdges({ scrollLeft: 0, clientWidth: 320, scrollWidth: 800 });
  assert.deepEqual(edges, { moreBefore: false, moreAfter: true });
});

test('the end of a wider strip points only to the left', () => {
  const edges = carouselEdges({ scrollLeft: 480, clientWidth: 320, scrollWidth: 800 });
  assert.deepEqual(edges, { moreBefore: true, moreAfter: false });
});

test('the middle of a wider strip points both ways', () => {
  const edges = carouselEdges({ scrollLeft: 200, clientWidth: 320, scrollWidth: 800 });
  assert.deepEqual(edges, { moreBefore: true, moreAfter: true });
});

test('a strip pulled past its edges still counts as being at that edge', () => {
  const pulledLeft = carouselEdges({ scrollLeft: -14, clientWidth: 320, scrollWidth: 800 });
  assert.deepEqual(pulledLeft, { moreBefore: false, moreAfter: true });
  const pulledRight = carouselEdges({ scrollLeft: 506, clientWidth: 320, scrollWidth: 800 });
  assert.deepEqual(pulledRight, { moreBefore: true, moreAfter: false });
});

test('a fraction of a pixel short of the end still counts as the end', () => {
  const edges = carouselEdges({ scrollLeft: 479.6, clientWidth: 320, scrollWidth: 800 });
  assert.deepEqual(edges, { moreBefore: true, moreAfter: false });
});

test('a sliver of a circle hidden past an edge shows no hint', () => {
  const nearlyFits = carouselEdges({ scrollLeft: 0, clientWidth: 320, scrollWidth: 324 });
  assert.deepEqual(nearlyFits, { moreBefore: false, moreAfter: false });
  const nudged = carouselEdges({ scrollLeft: 6, clientWidth: 320, scrollWidth: 800 });
  assert.deepEqual(nudged, { moreBefore: false, moreAfter: true });
});

test('a strip that has not been laid out yet shows no hint', () => {
  assert.deepEqual(carouselEdges({ scrollLeft: 0, clientWidth: 0, scrollWidth: 800 }), {
    moreBefore: false,
    moreAfter: false,
  });
});

// There is no browser harness here to render the strip, so this guard reads the screen and the
// stylesheet and fails if one side's hint, or the styling that draws it, is dropped later.
test('the strip draws a hint on each side it can travel towards', () => {
  const screen = readFileSync(new URL('../src/screens/FeedsScreen.tsx', import.meta.url), 'utf8');
  assert.match(screen, /data-carousel-cue="before"/);
  assert.match(screen, /data-carousel-cue="after"/);

  const stylesheet = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(stylesheet, /\[data-carousel-cue='before'\]\s*\{/);
  assert.match(stylesheet, /\[data-carousel-cue='after'\]\s*\{/);
});
