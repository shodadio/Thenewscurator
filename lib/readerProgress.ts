// When the reader's position is worth remembering. A scroll tick used to update the shell's
// state and write the whole reading profile; the only fact worth keeping is the furthest point,
// and that point moves at a human pace rather than at the scroll's.

// The depth at which a piece counts as read through. It is a product rule, not a per-screen
// guess, so the shell and the reader both read it here.
export const READ_THROUGH_DEPTH = 85;

// A new position is written at most this often. Scrolling for a second produces a hundred ticks
// and one write, instead of a hundred writes of an ever-growing record.
export const DEPTH_RECORD_GAP_MS = 1200;

// The percentage of the scroll box the reader has passed. A page with nothing to scroll has no
// position to report; an over-scroll (iOS bounce) is clamped rather than reported past the end.
export function readingProgressPercent(scrollTop: number, scrollHeight: number, clientHeight: number): number {
  const range = scrollHeight - clientHeight;
  if (!(range > 0)) return 0;
  return Math.min(100, Math.max(0, Math.round((scrollTop / range) * 100)));
}

export interface DepthRecordInput {
  // The furthest point already remembered for this piece.
  previousDepth: number;
  // Where the reader is now.
  progress: number;
  nowMs: number;
  // When the last position was written, 0 before the first.
  recordedAtMs: number;
  // The depth at which a piece counts as read.
  finishDepth: number;
  minGapMs?: number;
}

export function depthRecordDue(input: DepthRecordInput): boolean {
  const progress = Math.min(100, Math.max(0, Math.round(input.progress)));
  // Nothing further than what is already remembered.
  if (progress <= input.previousDepth) return false;
  // Finishing is the one fact that cannot wait for a gap: the reader may close the piece next
  // tick, and a finished story is what the edition draws on.
  if (progress >= input.finishDepth && input.previousDepth < input.finishDepth) return true;
  return input.nowMs - input.recordedAtMs >= (input.minGapMs ?? DEPTH_RECORD_GAP_MS);
}

// How often the bar itself may repaint. A scroll produces a tick per frame; four paints a second
// look the same to a reader and stop every tick from re-rendering the shell.
export const PROGRESS_PAINT_GAP_MS = 250;

export interface ProgressPaintInput {
  previousProgress: number;
  progress: number;
  nowMs: number;
  paintedAtMs: number;
  minGapMs?: number;
}

export function progressPaintDue(input: ProgressPaintInput): boolean {
  const progress = Math.min(100, Math.max(0, Math.round(input.progress)));
  if (progress === input.previousProgress) return false;
  // An empty bar and a full one are the two facts the line exists to show.
  if (progress === 0 || progress === 100) return true;
  return input.nowMs - input.paintedAtMs >= (input.minGapMs ?? PROGRESS_PAINT_GAP_MS);
}

export interface ReadingStat {
  maxDepth?: number;
  finished?: boolean;
  lastRead?: number;
}

// The record a position writes, or null when it says nothing new. The furthest point never
// falls, so scrolling back up changes nothing; the last-read stamp follows the deeper read.
export function nextReadingStat(
  current: ReadingStat | undefined,
  progress: number,
  finishDepth: number,
  nowMs: number,
): ReadingStat | null {
  const previous = Math.max(0, Math.round(current?.maxDepth || 0));
  const depth = Math.max(previous, Math.min(100, Math.max(0, Math.round(progress))));
  const finished = depth >= finishDepth;
  if (depth === previous && finished === Boolean(current?.finished)) return null;
  return {
    maxDepth: depth,
    finished,
    lastRead: depth > previous ? nowMs : (current?.lastRead ?? nowMs),
  };
}
