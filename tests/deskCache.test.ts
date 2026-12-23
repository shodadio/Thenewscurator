import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESK_CACHE_MAX_AGE_MS,
  deskCacheValue,
  deskFingerprint,
  readDeskCache,
} from '../lib/deskCache.ts';
import type { DeskEdition } from '../lib/deskTypes.ts';

const NOW = 1_800_000_000_000;

function edition(): DeskEdition {
  return {
    windowHours: 24,
    generatedAt: NOW - 60_000,
    stories: [],
    papers: [],
    contrasts: [],
    missed: [],
    warnings: [],
    meta: { sources: 0, items: 0, analysis: 'none', analysisStatus: 'not-configured' },
  } as unknown as DeskEdition;
}

test('the desk fingerprint changes with the sources or the writing service settings', () => {
  const base = deskFingerprint('a:https://a/rss', 'openai-compatible||https://x|m');
  assert.equal(base, deskFingerprint('a:https://a/rss', 'openai-compatible||https://x|m'));
  assert.notEqual(base, deskFingerprint('b:https://b/rss', 'openai-compatible||https://x|m'));
  assert.notEqual(base, deskFingerprint('a:https://a/rss', 'openai-compatible|secret|https://x|m'));
});

test('a fresh cached edition for the same inputs is shown again without a build', () => {
  const key = deskFingerprint('a:https://a/rss', 'provider||url|m');
  const raw = JSON.stringify({ key, savedAt: NOW - 5 * 60 * 1000, edition: edition() });
  const cached = readDeskCache(raw, key, NOW);
  assert.ok(cached);
  assert.equal(cached.generatedAt, NOW - 60_000);
});

test('a cached edition is not used when the inputs changed or the cache is too old', () => {
  const key = deskFingerprint('a:https://a/rss', 'provider||url|m');
  const raw = JSON.stringify({ key, savedAt: NOW - 5 * 60 * 1000, edition: edition() });
  const otherKey = deskFingerprint('b:https://b/rss', 'provider||url|m');
  assert.equal(readDeskCache(raw, otherKey, NOW), null);
  assert.equal(readDeskCache(raw, key, NOW + DESK_CACHE_MAX_AGE_MS + 1), null);
});

test('a built edition is kept, and an empty build clears the kept edition', () => {
  const key = deskFingerprint('a:https://a/rss', 'provider||url|m');
  const kept = deskCacheValue(edition(), key, NOW);
  assert.ok(readDeskCache(kept, key, NOW));
  const cleared = deskCacheValue(null, key, NOW);
  assert.equal(cleared, '');
  assert.equal(readDeskCache(cleared, key, NOW), null);
});

test('a broken or empty cache value is ignored, not shown', () => {
  const key = deskFingerprint('a:https://a/rss', 'provider||url|m');
  assert.equal(readDeskCache(null, key, NOW), null);
  assert.equal(readDeskCache('', key, NOW), null);
  assert.equal(readDeskCache('not json', key, NOW), null);
  assert.equal(readDeskCache(JSON.stringify({ key, savedAt: NOW, edition: { meta: {} } }), key, NOW), null);
  assert.equal(readDeskCache(JSON.stringify({ key, savedAt: NOW + 10 * 60 * 1000, edition: edition() }), key, NOW), null);
});
