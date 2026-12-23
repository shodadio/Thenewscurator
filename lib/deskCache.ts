// The browser keeps the last desk edition so coming back to the Desk shows it straight away:
// the server does not read the feeds and does not call the writing service again.

import type { DeskEdition } from './deskTypes';

export const DESK_CACHE_KEY = 'curator_desk_edition';

// The desk covers the last 24 hours, so an edition older than that is rebuilt instead of shown.
export const DESK_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// A small clock difference between the browser and the server must not throw the edition away.
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export interface DeskCacheEntry {
  key: string;
  savedAt: number;
  edition: DeskEdition;
}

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

export function deskCacheEntry(edition: DeskEdition, key: string, nowMs: number): DeskCacheEntry {
  return { key, savedAt: nowMs, edition };
}

// The cached edition, or null when there is none for these inputs, it is too old, or the stored
// value is not a desk edition at all. A null answer means the screen builds a fresh one.
export function readDeskCache(
  raw: string | null,
  key: string,
  nowMs: number,
  maxAgeMs: number = DESK_CACHE_MAX_AGE_MS,
): DeskEdition | null {
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as Partial<DeskCacheEntry> | null;
    if (!entry || typeof entry !== 'object') return null;
    if (entry.key !== key) return null;
    if (typeof entry.savedAt !== 'number' || !Number.isFinite(entry.savedAt)) return null;
    const age = nowMs - entry.savedAt;
    if (age > maxAgeMs || age < -CLOCK_SKEW_MS) return null;
    const edition = entry.edition as Partial<DeskEdition> | undefined;
    if (!edition || typeof edition !== 'object') return null;
    if (!Array.isArray(edition.papers) || !Array.isArray(edition.stories) || !edition.meta) return null;
    return edition as DeskEdition;
  } catch {
    return null;
  }
}
