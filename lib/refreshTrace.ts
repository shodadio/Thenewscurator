// What a finished build leaves behind. A refresh that found nothing used to leave only a toast,
// which a reader can miss entirely; the screen now says when the refresh ran and what it found,
// until a build brings stories and there is nothing left to explain.

export type RefreshTraceDecision =
  // Stories arrived: whatever an earlier quiet refresh said no longer applies.
  | { kind: 'edition' }
  // A refresh the reader asked for found nothing to show.
  | { kind: 'empty'; atMs: number }
  // An ordinary rebuild that found nothing: the screen keeps whatever it was already saying.
  | { kind: 'none' };

export interface RefreshTraceInput {
  // The reader asked for a fresh read of every feed, rather than a rebuild of the edition.
  fresh: boolean;
  // Stories in the answer.
  storyCount: number;
  nowMs: number;
}

export function refreshTraceDecision(input: RefreshTraceInput): RefreshTraceDecision {
  if (input.storyCount > 0) return { kind: 'edition' };
  if (!input.fresh) return { kind: 'none' };
  return { kind: 'empty', atMs: input.nowMs };
}

// The line the edition carries, with the time already formatted by the screen so this stays a
// sentence rather than a locale.
export function emptyRefreshLine(timeLabel: string): string {
  return `Last refresh at ${timeLabel} found nothing new in 24 hours.`;
}
