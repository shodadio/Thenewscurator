import test from 'node:test';
import assert from 'node:assert/strict';

import { clusterStories } from '../lib/ranking.ts';

const NOW = 1_760_000_000_000;
const HOUR = 60 * 60 * 1000;

// Two chipmakers reporting on the same morning, both beating on the same demand. The headlines
// share almost every word, but Apple's quarter is not Microsoft's quarter: the reader who wants
// Nvidia's numbers must not be handed AMD's report as a footnote under Nvidia's card.
test('two chipmakers beating on the same demand stay two stories', () => {
  const clusters = clusterStories([
    {
      id: 'nvidia',
      source: 'The Verge',
      title: 'Nvidia beats earnings expectations as AI chip demand surges',
      publishedAtMs: NOW,
    },
    {
      id: 'amd',
      source: 'Ars Technica',
      title: 'AMD beats earnings expectations as AI chip demand surges',
      publishedAtMs: NOW + HOUR,
    },
  ], { nowMs: NOW + 2 * HOUR });

  assert.equal(clusters.length, 2, 'two companies are two stories, not one card with an angle');
  assert.ok(clusters.every(cluster => cluster.angles.length === 0));
});

test('two ad-funded platforms reporting the same morning stay two stories', () => {
  const clusters = clusterStories([
    {
      id: 'alphabet',
      source: 'Reuters',
      title: 'Alphabet beats earnings expectations as ad revenue climbs',
      publishedAtMs: NOW,
    },
    {
      id: 'meta',
      source: 'Bloomberg',
      title: 'Meta beats earnings expectations as ad revenue climbs',
      publishedAtMs: NOW + 45 * 60 * 1000,
    },
  ], { nowMs: NOW + 2 * HOUR });

  assert.equal(clusters.length, 2);
  assert.ok(clusters.every(cluster => cluster.angles.length === 0));
});

// The guard on any fix: a shared headline shape is not the only thing that makes two reports one
// story, and the genuine wire duplicate must still fold away. Raising the bar until nothing ever
// merges would trade a hidden story for four cards about the same rate decision.
test('two outlets carrying the same wire story still fold into one', () => {
  const clusters = clusterStories([
    {
      id: 'reuters',
      source: 'Reuters',
      title: 'Fed holds rates steady as inflation cools',
      publishedAtMs: NOW,
    },
    {
      id: 'ap',
      source: 'AP News',
      title: 'Fed holds interest rates steady as inflation cools further',
      publishedAtMs: NOW + 30 * 60 * 1000,
    },
  ], { nowMs: NOW + HOUR });

  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].angles.length, 1);
  assert.equal(clusters[0].lead.id, 'reuters');
});
