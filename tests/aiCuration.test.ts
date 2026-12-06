import test from 'node:test';
import assert from 'node:assert/strict';
import { aiCurationNotice, aiCurationReport } from '../lib/aiCuration.ts';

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
