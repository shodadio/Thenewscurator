import test from 'node:test';
import assert from 'node:assert/strict';

import { relativeAge, whyDetailRows, WHY_RESEMBLANCE_SCORE, type WhyDetail } from '../lib/whyDetail.ts';
import { whyBand } from '../lib/ranking.ts';

const NOW = 1_760_000_000_000;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const labels = (detail: WhyDetail): string[] => whyDetailRows(detail, NOW).map(row => row.label);
const valueFor = (detail: WhyDetail, label: string): string | undefined =>
  whyDetailRows(detail, NOW).find(row => row.label === label)?.value;

test('the detail names the closest liked piece and how old that vote is', () => {
  const detail: WhyDetail = {
    similarity: 0.38,
    score: 0.25,
    local: 0.38,
    matched: {
      title: 'Jensen Huang on the stand',
      source: 'The Verge',
      similarity: 0.42,
      atMs: NOW - 3 * DAY,
      via: 'vote',
    },
    substance: 0.4,
    discount: 0.34,
    interest: 'AI and Technology',
  };

  assert.deepEqual(labels(detail), ['Semantic match', 'Match cut', 'Closest like', 'Topic']);
  assert.equal(valueFor(detail, 'Semantic match'), '0.38 of 1 — how closely this reads like the pieces you liked.');
  assert.equal(valueFor(detail, 'Match cut'), '34% — the feed carried only part of the piece, so the match was cut to 0.25.');
  assert.equal(
    valueFor(detail, 'Closest like'),
    '“Jensen Huang on the stand” — The Verge, upvoted 3 days ago · similarity 0.42.',
  );
  assert.equal(valueFor(detail, 'Topic'), 'You asked for more of AI and Technology.');
});

test('a blended score names both engines and a finished read is not called a vote', () => {
  const detail: WhyDetail = {
    similarity: 0.38,
    score: 0.38,
    local: 0.26,
    provider: 0.44,
    matched: {
      title: 'Rust memory safety',
      source: 'Systems Weekly',
      similarity: 0.4,
      atMs: NOW - 2 * HOUR,
      via: 'finished',
    },
    substance: 1,
    discount: 0,
    publishedAtMs: NOW - 6 * HOUR,
  };

  assert.equal(
    valueFor(detail, 'Semantic match'),
    '0.38 of 1 — 0.44 from the matching service and 0.26 from the built-in engine, blended.',
  );
  assert.equal(valueFor(detail, 'Match cut'), undefined, 'a whole piece is not discounted');
  assert.equal(
    valueFor(detail, 'Closest like'),
    '“Rust memory safety” — Systems Weekly, read to the end 2 hours ago · similarity 0.40.',
  );
  assert.equal(valueFor(detail, 'Published'), '6 hours ago.');
});

test('a disliked piece is named only when it is close enough to have pulled', () => {
  const base: WhyDetail = { similarity: 0.2, score: 0.2, substance: 1, discount: 0 };
  const near = whyDetailRows({
    ...base,
    avoided: { title: 'Crypto tokens', source: 'Coin Desk', similarity: 0.12, atMs: NOW - 5 * DAY },
  }, NOW);
  const far = whyDetailRows({
    ...base,
    avoided: { title: 'Crypto tokens', source: 'Coin Desk', similarity: 0.01, atMs: NOW - 5 * DAY },
  }, NOW);

  const row = near.find(entry => entry.label === 'Closest dislike');
  assert.equal(row?.value, '“Crypto tokens” — Coin Desk, voted down 5 days ago · similarity 0.12.');
  assert.equal(far.some(entry => entry.label === 'Closest dislike'), false, 'a token overlap is not evidence');
});

test('a pick nothing resembles says so instead of printing a rounding zero', () => {
  // The case from the reader's own screenshot: the blend rounds to 0.00, yet the sheet was
  // quoting a like at 0.21 and a dislike at 0.09 as though they explained the pick.
  const detail: WhyDetail = {
    similarity: 0.004,
    score: 0,
    substance: 1,
    discount: 0,
    matched: { title: 'Paul Smith on the stand', source: 'AP', similarity: 0.21, atMs: NOW - 2 * DAY },
    avoided: { title: 'Crypto tokens', source: 'Coin Desk', similarity: 0.09, atMs: NOW - 4 * DAY },
  };

  assert.deepEqual(labels(detail), ['Semantic match']);
  assert.equal(
    valueFor(detail, 'Semantic match'),
    'Nothing you have upvoted or downvoted reads like this yet.',
  );
});

test('the sheet and the note draw the same floor under resemblance', () => {
  assert.equal(
    whyBand(WHY_RESEMBLANCE_SCORE, WHY_RESEMBLANCE_SCORE),
    '',
    'at the floor the note claims nothing either',
  );
  assert.equal(
    whyBand(WHY_RESEMBLANCE_SCORE + 0.01, WHY_RESEMBLANCE_SCORE + 0.01),
    'close',
    'and above it the strongest card of an edition may say so',
  );

  const base: WhyDetail = { similarity: WHY_RESEMBLANCE_SCORE, score: WHY_RESEMBLANCE_SCORE, substance: 1, discount: 0 };
  const above: WhyDetail = { ...base, similarity: WHY_RESEMBLANCE_SCORE + 0.01, score: WHY_RESEMBLANCE_SCORE + 0.01 };

  assert.equal(
    valueFor(base, 'Semantic match'),
    'Nothing you have upvoted or downvoted reads like this yet.',
    'the line itself is still below the note\'s "shares a shape" phrase, so it is still nothing',
  );
  assert.equal(valueFor(above, 'Semantic match'), '0.19 of 1 — how closely this reads like the pieces you liked.');
});

test('a low pick keeps its topic and drops the cut and the quotes', () => {
  const detail: WhyDetail = {
    similarity: 0.09,
    score: 0.06,
    substance: 0.4,
    discount: 0.34,
    matched: { title: 'Jensen Huang on the stand', source: 'The Verge', similarity: 0.19, atMs: NOW - 3 * DAY },
    avoided: { title: 'Crypto tokens', source: 'Coin Desk', similarity: 0.11, atMs: NOW - 5 * DAY },
    interest: 'World',
    publishedAtMs: NOW - 3 * HOUR,
  };

  assert.deepEqual(labels(detail), ['Semantic match', 'Topic', 'Published']);
  assert.equal(valueFor(detail, 'Semantic match'), 'Nothing you have upvoted or downvoted reads like this yet.');
  assert.equal(valueFor(detail, 'Topic'), 'You asked for more of World.');
});

test('nothing explained means no sheet to open', () => {
  assert.deepEqual(whyDetailRows(undefined, NOW), []);
  assert.deepEqual(whyDetailRows({ similarity: 0, score: 0, substance: 1, discount: 0 }, NOW), []);
});

test('a future publication stamp does not produce a negative age', () => {
  const rows = whyDetailRows({
    similarity: 0.1,
    score: 0.1,
    substance: 1,
    discount: 0,
    publishedAtMs: NOW + HOUR,
  }, NOW);
  assert.equal(rows.some(row => row.label === 'Published'), false);
});

test('relativeAge speaks in the unit a reader would use', () => {
  assert.equal(relativeAge(0), 'just now');
  assert.equal(relativeAge(30 * 1000), 'just now');
  assert.equal(relativeAge(5 * MINUTE), '5 minutes ago');
  assert.equal(relativeAge(MINUTE), '1 minute ago');
  assert.equal(relativeAge(90 * MINUTE), '2 hours ago');
  assert.equal(relativeAge(25 * HOUR), '1 day ago');
  assert.equal(relativeAge(10 * DAY), '10 days ago');
  assert.equal(relativeAge(21 * DAY), '3 weeks ago');
  assert.equal(relativeAge(100 * DAY), '3 months ago');
  assert.equal(relativeAge(800 * DAY), '2 years ago');
  assert.equal(relativeAge(-5 * MINUTE), 'just now');
});
