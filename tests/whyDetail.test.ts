import test from 'node:test';
import assert from 'node:assert/strict';

import { relativeAge, whyDetailRows, type WhyDetail } from '../lib/whyDetail.ts';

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
