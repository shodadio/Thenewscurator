// What Today says when it has nothing to show. One screen used to carry one claim — that the feeds
// published nothing — to a reader who had never added a feed, and to one who had paused every
// source. The state and the wording live here, so the difference can be held by a test without
// mounting the app.

export type DigestEmptyMode = 'muted' | 'unavailable' | 'no-feeds' | 'all-paused' | 'quiet';

export interface DigestEmptyInput {
  // Every story the edition carried was given a thumbs-down.
  muted: boolean;
  // The feeds carried stories whose pages gave nothing to read.
  unavailable: boolean;
  hasSources: boolean;
  hasActiveSource: boolean;
}

/**
 * Which empty screen Today shows. A muted edition and an unreadable one are about the stories that
 * arrived, so they come first; with no stories at all, whether the reader has feeds decides what
 * the screen is allowed to claim.
 */
export function digestEmptyMode(input: DigestEmptyInput): DigestEmptyMode {
  if (input.muted) return 'muted';
  if (input.unavailable) return 'unavailable';
  if (!input.hasSources) return 'no-feeds';
  if (!input.hasActiveSource) return 'all-paused';
  return 'quiet';
}

export interface DigestEmptyCounts {
  // Stories the reader hid, named by the restore control.
  mutedCount?: number;
  // Stories the feeds carried that no page could make readable.
  unreadableCount?: number;
}

export interface DigestEmptyCopy {
  heading: string;
  body: string;
  restoreLabel: string;
}

export function digestEmptyCopy(mode: DigestEmptyMode, counts: DigestEmptyCounts = {}): DigestEmptyCopy {
  const mutedCount = counts.mutedCount ?? 0;
  const unreadableCount = counts.unreadableCount ?? 0;
  const restoreLabel = mutedCount === 1 ? 'Restore the hidden story' : `Restore ${mutedCount} hidden stories`;

  switch (mode) {
    case 'muted':
      return {
                  heading: "Nothing left in today's edition",
        body: 'You marked every story here \u201cLess like this\u201d, so there is nothing left to read. Restore them to pick up where you left off, or choose Refresh at the top for a new mix.',
        restoreLabel,
      };
    case 'unavailable':
      return {
        heading: unreadableCount === 1
          ? 'Today\u2019s story could not be read'
          : 'Today\u2019s stories could not be read',
        body: unreadableCount === 1
          ? 'The feed carried this story, but the page behind its card gave nothing to read. Refresh at the top to look again, or read what your feeds published earlier.'
          : `The feeds carried ${unreadableCount} stories, but the pages behind the cards gave nothing to read. Refresh at the top to look again, or read what your feeds published earlier.`,
        restoreLabel,
      };
    case 'no-feeds':
      return {
        heading: 'No feeds yet',
        body: 'Add a feed, or import the list you already follow, and the next edition has something to read.',
        restoreLabel,
      };
    case 'all-paused':
      return {
        heading: 'Every source is paused',
        body: 'Nothing is read while every source is paused. Resume a source, and the next edition has something to read again.',
        restoreLabel,
      };
    default:
      return {
        heading: 'A quiet day for your feeds',
        body: 'Nothing new from the feeds you follow in the last 24 hours. Choose Refresh at the top to look again, or read what they published earlier.',
        restoreLabel,
      };
  }
}

/**
 * Whether there is older publishing to browse. A reader with no feeds, or with all of them paused,
 * has nothing behind the empty screen to offer, so the Feeds link would open an empty page too.
 */
export function digestEmptyShowsFeeds(mode: DigestEmptyMode): boolean {
  return mode === 'quiet' || mode === 'unavailable';
}
