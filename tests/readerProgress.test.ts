import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEPTH_RECORD_GAP_MS,
  PROGRESS_PAINT_GAP_MS,
  depthRecordDue,
  nextReadingStat,
  progressPaintDue,
  readingProgressPercent,
} from '../lib/readerProgress.ts';

// The reader used to write the whole reading profile and re-render the shell on every scroll
// tick. These are the rules that decide when a position is worth remembering.

test('the progress bar reads a percentage from the scroll box, clamped and rounded', () => {
  assert.equal(readingProgressPercent(0, 1000, 800), 0);
  assert.equal(readingProgressPercent(100, 1000, 800), 50);
  assert.equal(readingProgressPercent(200, 1000, 800), 100);
  // An over-scroll (iOS bounce) cannot report more than a full read, nor less than none.
  assert.equal(readingProgressPercent(260, 1000, 800), 100);
  assert.equal(readingProgressPercent(-40, 1000, 800), 0);
  // A page with nothing to scroll has no position to report.
  assert.equal(readingProgressPercent(10, 800, 800), 0);
  assert.equal(readingProgressPercent(10, 700, 800), 0);
});

test('a depth that has not advanced is not recorded', () => {
  assert.equal(depthRecordDue({
    previousDepth: 40,
    progress: 40,
    nowMs: 10_000,
    recordedAtMs: 0,
    finishDepth: 90,
  }), false);
  assert.equal(depthRecordDue({
    previousDepth: 40,
    progress: 12,
    nowMs: 10_000,
    recordedAtMs: 0,
    finishDepth: 90,
  }), false);
});

test('a deeper position waits for the gap instead of writing on every tick', () => {
  const base = { previousDepth: 10, progress: 11, finishDepth: 90, recordedAtMs: 1_000 };
  assert.equal(depthRecordDue({ ...base, nowMs: 1_100 }), false);
  assert.equal(depthRecordDue({ ...base, nowMs: 1_000 + DEPTH_RECORD_GAP_MS }), true);
});

test('crossing the finish depth is written at once, whatever the gap', () => {
  assert.equal(depthRecordDue({
    previousDepth: 89,
    progress: 90,
    nowMs: 1_010,
    recordedAtMs: 1_000,
    finishDepth: 90,
  }), true);
  // Already finished: the crossing happened earlier and is not re-recorded on every tick.
  assert.equal(depthRecordDue({
    previousDepth: 95,
    progress: 96,
    nowMs: 1_010,
    recordedAtMs: 1_000,
    finishDepth: 90,
  }), false);
});

test('the bar repaints on a gap rather than on every pixel, and always at the ends', () => {
  const base = { previousProgress: 41, progress: 42, nowMs: 1_000, paintedAtMs: 950 };
  assert.equal(progressPaintDue(base), false);
  assert.equal(progressPaintDue({ ...base, nowMs: 950 + PROGRESS_PAINT_GAP_MS }), true);
  // Nothing moved, so nothing is painted, however long the reader sits still.
  assert.equal(progressPaintDue({ ...base, progress: 41, nowMs: 9_000 }), false);
  // The two ends are the facts that matter: an empty bar and a finished one.
  assert.equal(progressPaintDue({ ...base, progress: 0, nowMs: 960 }), true);
  assert.equal(progressPaintDue({ ...base, progress: 100, nowMs: 960 }), true);
});

test('a recorded position keeps the furthest depth, marks the finish and stamps the read', () => {
  const first = nextReadingStat(undefined, 40, 90, 5_000);
  assert.deepEqual(first, { maxDepth: 40, finished: false, lastRead: 5_000 });
  const deeper = nextReadingStat(first!, 70, 90, 6_000);
  assert.deepEqual(deeper, { maxDepth: 70, finished: false, lastRead: 6_000 });
  // Scrolling back up never lowers what the reader has already read, and is not a change.
  assert.equal(nextReadingStat(deeper!, 20, 90, 7_000), null);
  const finished = nextReadingStat(deeper!, 90, 90, 8_000);
  assert.deepEqual(finished, { maxDepth: 90, finished: true, lastRead: 8_000 });
});

test('a position with nothing new to say is not a state change', () => {
  const current = { maxDepth: 70, finished: false, lastRead: 6_000 };
  assert.equal(nextReadingStat(current, 60, 90, 9_000), null);
  // A finished piece still deepens while the reader keeps going, and stops changing after that.
  const finished = { maxDepth: 95, finished: true, lastRead: 6_000 };
  assert.deepEqual(nextReadingStat(finished, 97, 90, 9_000), { maxDepth: 97, finished: true, lastRead: 9_000 });
  assert.equal(nextReadingStat({ maxDepth: 97, finished: true, lastRead: 9_000 }, 93, 90, 9_500), null);
});
