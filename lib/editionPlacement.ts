// A story whose feed carried no body is a stub: it only earns a slot in the edition when there is
// something behind its card. That used to mean prose alone, so a channel feed's item — no body in
// the feed, no article on the page, a player and nothing else — was dropped for being unreadable
// when the video was in fact the piece. The rule lives here, away from the route, so a later
// change to selection can be held to it without standing up a server.

import { readVideoEmbed } from './videoEmbed';

export interface EditionCandidate {
  // The feed carried no body, so only the page can make the piece readable.
  stub?: boolean;
  // The page was read and gave up no article.
  articleUnavailable?: boolean;
  // The video the feed or the page carried, as stored or as read back from a save.
  video?: unknown;
}

/**
 * Whether a story keeps its place in the edition. A piece with a body always does. A stub only
 * does when something is behind its card — and a playable video counts, because the reader plays
 * it rather than landing on an empty page. A damaged or unplayable video is not a reason to keep
 * a card that opens nothing.
 */
export function keepsEditionPlace(item: EditionCandidate): boolean {
  if (!item.stub) return true;
  if (readVideoEmbed(item.video)) return true;
  return !item.articleUnavailable;
}

export interface TodayEdition<T extends EditionCandidate> {
  // The pieces Today shows, in the edition's own order.
  stories: T[];
  // Pieces the edition carried that no reader can open: no body in the feed, nothing on the page.
  unreadable: T[];
  // Why Today has nothing to show. 'quiet' means the feeds carried no stories at all;
  // 'unavailable' means they carried stories nobody could read; null means there is something here.
  emptyReason: 'quiet' | 'unavailable' | null;
}

/**
 * What Today shows, and — when it shows nothing — which kind of nothing it is. An empty screen used
 * to mean both "the feeds published nothing" and "the pages would not load", so one failed page
 * became a claim about the world. A piece with prose behind it keeps its place even when its page
 * gave nothing; a card with nothing behind it leaves and is named as unreadable, not forgotten.
 */
export function todayEdition<T extends EditionCandidate>(items: readonly T[]): TodayEdition<T> {
  const stories: T[] = [];
  const unreadable: T[] = [];
  for (const item of items) {
    if (keepsEditionPlace(item)) stories.push(item);
    else unreadable.push(item);
  }
  const emptyReason = stories.length > 0 ? null : unreadable.length > 0 ? 'unavailable' : 'quiet';
  return { stories, unreadable, emptyReason };
}
