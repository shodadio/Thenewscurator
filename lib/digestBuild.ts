import type { EditionFeedCounts } from './feedReport';

// The decisions around building an edition that are not network calls: when coming back to
// Today should rebuild, what the edition's cache entry looks like, and what a refresh says.

// A cached edition younger than this is the edition the reader is in, so returning to Today
// does not rebuild it and does not lose the reader's place.
export const EDITION_REOPEN_REBUILD_MS = 5 * 60 * 1000;

export interface RebuildOnOpenInput {
  tab: string;
  previousTab: string;
  curatedAt: number;
  nowMs: number;
  hasSources: boolean;
  hasActiveSource: boolean;
  setupOpen: boolean;
  // A fresh search already on its way; the setting change waits for that edition to land.
  freshPending: boolean;
  loading: boolean;
  minAgeMs?: number;
}

export function shouldRebuildOnOpen(input: RebuildOnOpenInput): boolean {
  // Only a move into Today builds. The launch build belongs to the auto-build.
  if (input.tab !== 'today' || input.previousTab === 'today') return false;
  const minAgeMs = input.minAgeMs ?? EDITION_REOPEN_REBUILD_MS;
  if (input.curatedAt <= 0 || input.nowMs - input.curatedAt < minAgeMs) return false;
  if (input.setupOpen || !input.hasSources || !input.hasActiveSource) return false;
  if (input.freshPending || input.loading) return false;
  return true;
}

// What the browser keeps so a later visit can show the edition without a build. The feed tally
// travels with it only when the run reported one.
export function digestCacheEntry<T>(
  builtAt: number,
  items: T[],
  counts: EditionFeedCounts | null,
): {
  curatedAt: number;
  items: T[];
  feedsRead?: number;
  feedsWithNews?: number;
  feedsInLibrary?: number;
  feedsSkipped?: number;
} {
  return {
    curatedAt: builtAt,
    items,
    ...(counts ? {
      feedsRead: counts.read,
      feedsWithNews: counts.withNews,
      feedsInLibrary: counts.library,
      feedsSkipped: counts.skipped,
    } : {}),
  };
}

// One sentence about the run, for the top of the edition: how many feeds were read and how many of
// them published anything inside the day. A quiet morning then reads as a quiet morning rather than
// as an app with little to show. A feed that did not answer is already named by the failure line
// above the edition, so this counts what was read; a run that reported no tally says nothing.
export function editionDayLine(counts: EditionFeedCounts | null): string {
  if (!counts) return '';
  const published = counts.withNews === 0
    ? 'none published anything new'
    : `${counts.withNews} published anything new`;
  return `${counts.read} ${counts.read === 1 ? 'feed' : 'feeds'} read, ${published}.`;
}

export function refreshedEditionToast(storyCount: number): string {
  return `Edition refreshed · ${storyCount} ${storyCount === 1 ? 'story' : 'stories'}`;
}
