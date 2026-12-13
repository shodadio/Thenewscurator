import type { DigestItem } from './types';

// Text rules shared by more than one screen: the note that belongs on a card, the short form of a
// feed address, the line naming other outlets, and the tab names. Each one decides what a reader
// sees, so it lives here once rather than inside whichever screen needs it first.

const SUBSCRIPTION_ONLY_NOTE = /^From your .+ subscription\.?$/i;
export const hasCuratorNote = (why?: string): boolean => {
  const note = (why || '').trim();
  return Boolean(note) && !SUBSCRIPTION_ONLY_NOTE.test(note);
};

// The note on a large card: the engine's own reason for the pick. A note that only names the
// source and the shelf says nothing the card's own header does not, so it stays in the reader —
// the front page prints notes where the engine has evidence, and silence where it does not.
const CARD_NOTE_KINDS = new Set(['liked', 'interest', 'close', 'shape', 'model']);
export const cardNote = (item: DigestItem): string =>
  hasCuratorNote(item.why) && CARD_NOTE_KINDS.has(String(item.whyKind || '')) ? item.why.trim() : '';

// Show a feed URL short enough to scan: host plus a path cut on a slash, never
// mid-word. The full URL stays on the title tooltip.
export function formatFeedUrlForDisplay(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, '');
    const text = parsed.hostname + path;
    if (text.length <= 44) return text;
    const trimmed = path.slice(0, Math.max(0, 44 - parsed.hostname.length));
    const cut = trimmed.lastIndexOf('/');
    return parsed.hostname + (cut > 0 ? trimmed.slice(0, cut) : trimmed) + '…';
  } catch {
    return url;
  }
}

export const TAB_LABELS = { today: 'Today', desk: 'Desk', feeds: 'Feeds', saved: 'Saved', sources: 'Sources' } as const;

// The other outlets that carried this event, as one short line. A phone already truncates the
// headline, so the line names the first other outlet and counts the rest rather than wrapping to
// three rows of publication names. It is a door rather than a label: the count is the number of
// versions the sheet behind it lists, so it is built from the reports that can actually be opened.
export const otherAngleLine = (sources: string[]): string => {
  if (sources.length === 0) return '';
  return sources.length === 1
    ? `Also reported by ${sources[0]}`
    : `Also reported by ${sources[0]} +${sources.length - 1}`;
};
