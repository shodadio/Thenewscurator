import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyRefreshLine, refreshTraceDecision } from '../lib/refreshTrace.ts';

// A refresh that found nothing used to leave only a toast: three and a half seconds, then no
// sign at all of whether the refresh ran or what it found.

test('a refresh that finds nothing leaves a trace with the time it ran', () => {
  assert.deepEqual(
    refreshTraceDecision({ fresh: true, storyCount: 0, nowMs: 1_000 }),
    { kind: 'empty', atMs: 1_000 },
  );
});

test('stories arriving clear the trace', () => {
  assert.deepEqual(refreshTraceDecision({ fresh: true, storyCount: 3, nowMs: 1_000 }), { kind: 'edition' });
  assert.deepEqual(refreshTraceDecision({ fresh: false, storyCount: 3, nowMs: 1_000 }), { kind: 'edition' });
});

test('an ordinary quiet rebuild leaves what is on screen alone', () => {
  assert.deepEqual(refreshTraceDecision({ fresh: false, storyCount: 0, nowMs: 1_000 }), { kind: 'none' });
});

test('the line says when the refresh ran and what it found', () => {
  assert.equal(emptyRefreshLine('14:32'), 'Last refresh at 14:32 found nothing new in 24 hours.');
});
