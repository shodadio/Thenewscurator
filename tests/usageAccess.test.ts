import test from 'node:test';
import assert from 'node:assert/strict';
import { countsOf, usageAccess } from '../lib/usageAccess.ts';

// /api/usage answered anyone who asked with a day's tokens and what they cost. Counts are
// harmless; a deployment's spending is the operator's business.

const bucket = {
  date: '2026-12-06',
  apiCalls: 12,
  outboundRequests: 40,
  feedFetches: 9,
  aiCalls: 3,
  inputTokens: 1200,
  cachedInputTokens: 300,
  outputTokens: 400,
  usd: 0.42,
  gbp: 0.33,
};

test('the app’s own page keeps the full report when no token is set', () => {
  assert.equal(usageAccess({ token: '', presented: null, sameOrigin: true }), 'full');
});

test('anyone else gets counts only when no token is set', () => {
  assert.equal(usageAccess({ token: '', presented: null, sameOrigin: false }), 'counts-only');
  assert.equal(usageAccess({ token: '   ', presented: 'guess', sameOrigin: false }), 'counts-only');
});

test('a host’s token is the way to the detailed report from anywhere', () => {
  assert.equal(usageAccess({ token: 'open-sesame', presented: 'open-sesame', sameOrigin: false }), 'full');
  assert.equal(usageAccess({ token: 'open-sesame', presented: 'open-sesamf', sameOrigin: false }), 'counts-only');
  assert.equal(usageAccess({ token: 'open-sesame', presented: null, sameOrigin: true }), 'counts-only');
  assert.equal(usageAccess({ token: 'open-sesame', presented: '', sameOrigin: false }), 'counts-only');
});

test('a counts-only bucket keeps what it read and serves nothing about money or tokens', () => {
  const counts = countsOf(bucket);
  assert.deepEqual(counts, {
    date: '2026-12-06',
    apiCalls: 12,
    outboundRequests: 40,
    feedFetches: 9,
    aiCalls: 3,
  });
  assert.equal('usd' in counts, false);
  assert.equal('gbp' in counts, false);
  assert.equal('inputTokens' in counts, false);
  assert.equal('outputTokens' in counts, false);
});
