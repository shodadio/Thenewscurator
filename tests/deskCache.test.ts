import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESK_CACHE_MAX_AGE_MS,
  deskCacheEntry,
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
  const raw = JSON.stringify(deskCacheEntry(edition(), key, NOW - 5 * 60 * 1000));
  const cached = readDeskCache(raw, key, NOW);
  assert.ok(cached);
  assert.equal(cached.generatedAt, NOW - 60_000);
});

test('a cached edition is not used when the inputs changed or the cache is too old', () => {
  const key = deskFingerprint('a:https://a/rss', 'provider||url|m');
  const raw = JSON.stringify(deskCacheEntry(edition(), key, NOW - 5 * 60 * 1000));
  const otherKey = deskFingerprint('b:https://b/rss', 'provider||url|m');
  assert.equal(readDeskCache(raw, otherKey, NOW), null);

  const old = JSON.stringify(deskCacheEntry(edition(), key, NOW - DESK_CACHE_MAX_AGE_MS - 1));
  assert.equal(readDeskCache(old, key, NOW), null);
});

test('a broken or empty cache value is ignored, not shown', () => {
  const key = deskFingerprint('a:https://a/rss', 'provider||url|m');
  assert.equal(readDeskCache(null, key, NOW), null);
  assert.equal(readDeskCache('', key, NOW), null);
  assert.equal(readDeskCache('not json', key, NOW), null);
  assert.equal(readDeskCache(JSON.stringify({ key, savedAt: NOW, edition: { meta: {} } }), key, NOW), null);
  assert.equal(readDeskCache(JSON.stringify({ key, savedAt: NOW + 10 * 60 * 1000, edition: edition() }), key, NOW), null);
});
