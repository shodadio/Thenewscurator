import test from 'node:test';
import assert from 'node:assert/strict';

import { embeddingCacheKey } from '../lib/embeddingCacheKey.ts';

// The server keeps one embedding cache for everyone. Its key used to be provider, base URL, model
// and text, so a reader's own key was not part of it: a second reader with a different key could
// be answered from the first reader's entry, without its provider being called at all.

const base = {
  provider: 'openai-compatible',
  baseUrl: 'https://api.example.com/v1',
  model: 'text-embedding-3-small',
  apiKey: 'reader-one-key',
  text: 'the story they voted on',
};

test('a different key never shares a cache entry', () => {
  const first = embeddingCacheKey(base);
  const second = embeddingCacheKey({ ...base, apiKey: 'reader-two-key' });
  assert.notEqual(first, second);
});

test('the same request still hits its own entry', () => {
  assert.equal(embeddingCacheKey(base), embeddingCacheKey({ ...base }));
});

test('the cache key does not carry the key itself', () => {
  const key = embeddingCacheKey(base);
  assert.equal(key.includes(base.apiKey), false);
  assert.equal(key.includes('reader-one-key'), false);
});

test('provider, endpoint, model and text still tell entries apart', () => {
  const key = embeddingCacheKey(base);
  assert.notEqual(key, embeddingCacheKey({ ...base, provider: 'gemini' }));
  assert.notEqual(key, embeddingCacheKey({ ...base, baseUrl: 'https://other.example.com/v1' }));
  assert.notEqual(key, embeddingCacheKey({ ...base, model: 'text-embedding-3-large' }));
  assert.notEqual(key, embeddingCacheKey({ ...base, text: 'another story' }));
});
