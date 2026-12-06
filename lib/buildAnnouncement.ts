// What a screen reader is told while an edition is built. The page used to announce the loading
// line and nothing else, and that line leaves the screen at the very moment the edition arrives,
// so the one thing worth hearing — that the build finished — was never spoken. These sentences
// live outside the shell so the difference between a finished build and an empty one can be held
// by a test.

export const BUILD_STARTING = 'Building today\u2019s edition.';

export const BUILD_FAILED = 'The edition could not be built. Refresh to try again.';

// A reader who stopped the build is not told it failed.
export const BUILD_STOPPED = 'Build stopped. The edition already on the page is unchanged.';

/**
 * What arrives when a build finishes. A build that found nothing says so plainly rather than
 * announcing an edition the reader cannot see.
 */
export function buildFinishedAnnouncement(itemCount: number): string {
  if (!Number.isFinite(itemCount) || itemCount <= 0) return 'No new stories today.';
  return `Today\u2019s edition is ready: ${itemCount} ${itemCount === 1 ? 'story' : 'stories'}.`;
}
