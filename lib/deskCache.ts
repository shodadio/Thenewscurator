// The browser keeps the last desk edition so coming back to the Desk shows it straight away:
// the server does not read the feeds and does not call the writing service again.

import type { DeskEdition } from './deskTypes';

export const DESK_CACHE_KEY = 'curator_desk_edition';

// The desk covers the last 24 hours, so an edition older than that is rebuilt instead of shown.
export const DESK_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// A short fingerprint of what built the desk: the source list and the writing service settings.
// The raw settings (with the key) are not written to the cache.
export function deskFingerprint(sourcesKey: string, providerKey: string): string {
  const text = `${sourcesKey}##${providerKey}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

// The value to keep after a build: the edition, or '' for an empty desk so a copy from an earlier
// visit is cleared and does not come back on the next open.
export function deskCacheValue(edition: DeskEdition | null, key: string, nowMs: number): string {
  return edition ? JSON.stringify({ key, savedAt: nowMs, edition }) : '';
}

// The cached edition, or null when there is none for these inputs, it is too old, or the stored
// value is not a desk edition at all. A null answer means the screen builds a fresh one.
export function readDeskCache(raw: string | null, key: string, nowMs: number): DeskEdition | null {
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as { key?: unknown; savedAt?: unknown; edition?: Partial<DeskEdition> } | null;
    if (!entry || entry.key !== key || typeof entry.savedAt !== 'number') return null;
    const age = nowMs - entry.savedAt;
    // The same browser wrote the value, so a negative age means the clock moved back; rebuild.
    if (age < 0 || age > DESK_CACHE_MAX_AGE_MS) return null;
    const edition = entry.edition;
    if (!edition || !Array.isArray(edition.papers) || !Array.isArray(edition.stories) || !edition.meta) return null;
    return edition as DeskEdition;
  } catch {
    return null;
  }
}
