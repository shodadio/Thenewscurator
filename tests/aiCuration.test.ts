import test from 'node:test';
import assert from 'node:assert/strict';
import { aiCurationNotice, aiCurationReport, curationFallbackLog } from '../lib/aiCuration.ts';

// The edition used to say "built with AI" whether the provider answered or not: a dead key left a
// successful build from the built-in ranking and nothing on screen said so.

test('a provider that never answered is not reported as an AI build', () => {
  const report = aiCurationReport({
    configured: true,
    error: 'AI provider error: 401 invalid key',
    resolvedSelections: 0,
  });
  assert.equal(report.curatedBy, 'built-in');
  assert.equal(report.ok, false);
  assert.equal(report.error, 'AI provider error: 401 invalid key');
  assert.match(aiCurationNotice(report) ?? '', /could not build this edition/);
});

test('a reply that named no story is not an AI build either', () => {
  const report = aiCurationReport({
    configured: true,
    error: 'The provider’s reply named no story the edition could use.',
    resolvedSelections: 0,
  });
  assert.equal(report.curatedBy, 'built-in');
  assert.equal(report.ok, false);
  assert.notEqual(aiCurationNotice(report), null);
});

test('a provider that built the edition says so and shows no notice', () => {
  const report = aiCurationReport({ configured: true, error: null, resolvedSelections: 6 });
  assert.deepEqual(report, { configured: true, ok: true, error: null, curatedBy: 'provider' });
  assert.equal(aiCurationNotice(report), null);
});

test('a reader with no provider gets no notice and no AI credit', () => {
  const report = aiCurationReport({ configured: false, error: null, resolvedSelections: 0 });
  assert.deepEqual(report, { configured: false, ok: false, error: null, curatedBy: 'built-in' });
  assert.equal(aiCurationNotice(report), null);
});

test('an edition from before the report existed shows no notice', () => {
  assert.equal(aiCurationNotice(null), null);
  assert.equal(aiCurationNotice(undefined), null);
});

// The reader's notice says only that the provider could not build the edition. These are the
// server's own lines, so the log says which answer the provider gave.
test('each reply that held nothing usable names itself in the server log', () => {
  assert.equal(
    curationFallbackLog({ stage: 'no-list', provider: 'openai-compatible' }),
    '[Curator] openai-compatible curation reply held no list of picks, falling back.',
  );
  assert.equal(
    curationFallbackLog({ stage: 'no-useful-story', provider: 'anthropic' }),
    '[Curator] anthropic curation named no story in the pool, falling back.',
  );
  assert.equal(
    curationFallbackLog({ stage: 'too-few-picks', provider: 'gemini', picked: 2, needed: 6 }),
    '[Curator] gemini curation picked 2 of 6, falling back.',
  );
  assert.equal(
    curationFallbackLog({ stage: 'pool-too-small', provider: 'openai-compatible', pool: 3 }),
    '[Curator] openai-compatible curation skipped: 3 stories in the pool, falling back.',
  );
});
