import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketLine, formatGbp, formatTokens, formatUsd, monthTokensLine, rateNote, speechLine, speechMoneyNote } from '../lib/usageView';

test('pounds show pennies, and less than a penny shows enough places to see it', () => {
  assert.equal(formatGbp(0), '0.00');
  assert.equal(formatGbp(1.5), '1.50');
  assert.equal(formatGbp(0.004), '0.0040');
  assert.equal(formatGbp(Number.NaN), '0.00');
});

test('dollars keep a tenth of a cent, and a missing figure reads as nothing', () => {
  assert.equal(formatUsd(0.15), '0.1500');
  assert.equal(formatUsd(undefined), '0.0000');
  assert.equal(formatUsd(Number.NaN), '0.0000');
});

test('tokens read at a glance', () => {
  assert.equal(formatTokens(12), '12');
  assert.equal(formatTokens(1234), '1.2k');
  assert.equal(formatTokens(1_234_567), '1.23M');
  assert.equal(formatTokens(Number.NaN), '0');
});

test('a tally row breaks down what was counted, and only what was measured', () => {
  assert.equal(bucketLine(undefined), 'No tally yet');
  assert.equal(
    bucketLine({ outboundRequests: 12, aiCalls: 3, apiCalls: 9 }),
    '12 outbound · 3 AI · 9 app calls',
  );
  assert.equal(
    bucketLine({ outboundRequests: 12, aiCalls: 3, apiCalls: 9, feedFetches: 4 }),
    '12 outbound · 3 AI · 9 app calls · 4 feed fetches',
  );
});

test('the month token line appears only when there is a month to report', () => {
  assert.equal(monthTokensLine(null), '');
  assert.equal(monthTokensLine({ inputTokens: 0, outputTokens: 0 }), '');
  assert.equal(
    monthTokensLine({ inputTokens: 2000, outputTokens: 400 }),
    'Tokens this month: 2.0k in · 400 out',
  );
  assert.equal(
    monthTokensLine({ inputTokens: 2000, cachedInputTokens: 300, outputTokens: 400 }),
    'Tokens this month: 2.0k in (300 cached) · 400 out',
  );
});

test('the speech row reads today\'s clips and audio tokens, and a new day reads as nothing', () => {
  assert.equal(speechLine(undefined), 'No speech counted yet');
  assert.equal(speechLine({ clips: 0, audioTokens: 0, dailyCap: 8 }), 'No clips made today');
  assert.equal(
    speechLine({ clips: 3, audioTokens: 35_164, dailyCap: 8 }),
    '3 of 8 clips · 35.2k audio tokens',
  );
  assert.equal(speechLine({ clips: 1, audioTokens: 0, dailyCap: 8 }), '1 of 8 clips');
});

test('the speech note keeps the money line honest instead of a silent zero', () => {
  const note = speechMoneyNote();
  assert.match(note, /Free tier/);
  assert.match(note, /adds nothing to the money above/);
  assert.match(note, /midnight Pacific/);
});

test('the rate note names the rates in use and whether this hour bills double', () => {
  const note = rateNote({ rates: { inputMiss: 0.15, inputHit: 0.003, output: 0.6 }, usdPerGbp: 1.32 });
  assert.equal(
    note,
    'Estimate at $0.15/1M input, $0.003/1M cached input and $0.6/1M output, converted at £1 = $1.32. Peak hours (Mon–Fri, 01:00–04:00 and 06:00–10:00 UTC) double these rates.',
  );
  assert.match(rateNote({ peakNow: true }), /Peak hours now — these calls bill at 2×\.$/);
  // A reply without rates still explains the estimate rather than rendering "undefined".
  assert.match(rateNote(), /Estimate at \$0\.15\/1M input/);
  assert.doesNotMatch(rateNote(), /undefined/);
});
