import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCORE_WEIGHTS,
  blendSemanticScores,
  buildDeterministicDigest,
  buildExposurePenalty,
  buildSemanticVectors,
  clusterStories,
  composeSemanticText,
  composeVoteText,
  cosineSimilarity,
  denseFeedbackScores,
  feedbackDecay,
  finishedLikeVotes,
  localSemanticMatches,
  localSemanticScores,
  matchesInterest,
  maxPerFolderFor,
  maxPerSourceFor,
  providerCandidates,
  recencyPhrase,
  recencyWeight,
  scoreCandidates,
  selectDiverse,
  semanticTermCounts,
  semanticTokens,
  sparseCosine,
  freshCandidates,
  rebuildCandidates,
  stableJitter,
  stretchTargetFor,
  withinDigestWindow,
  whyBand,
  whyReason,
  DIGEST_MAX_AGE_MS,
  DENSE_FEEDBACK_HALF_LIFE_MS,
  SEMANTIC_SUBSTANCE_FLOOR,
  SUBSTANCE_PARAGRAPH_WORDS,
  substanceFactor,
  substanceShare,
  SEMANTIC_DECAY_FLOOR,
  SEMANTIC_TITLE_WEIGHT,
  type SemanticVoteExample,
} from '../lib/ranking.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_760_000_000_000;

const approx = (actual: number, expected: number, message?: string) => {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${message || 'value'}: expected ${expected}, got ${actual}`,
  );
};

const vote = (overrides: Partial<SemanticVoteExample> & { text: string }): SemanticVoteExample => ({
  id: overrides.id || 'vote_1',
  vote: overrides.vote || 'like',
  title: overrides.title || 'Example',
  text: overrides.text,
  timestamp: overrides.timestamp ?? NOW,
  source: overrides.source,
  folder: overrides.folder,
});

// ---------------------------------------------------------------------------
// Tokenising and TF-IDF vectors
// ---------------------------------------------------------------------------

test('semanticTokens lowercases, strips markup, drops stopwords and stems plurals', () => {
  const tokens = semanticTokens('<p>The <b>Rust</b> programmes guard memory safely</p>');
  assert.ok(tokens.includes('rust'));
  assert.ok(tokens.includes('programme'), `expected stemmed "programme" in ${tokens.join(',')}`);
  assert.ok(tokens.includes('guard'));
  assert.ok(tokens.includes('memory'));
  assert.ok(!tokens.includes('the'), 'stopwords must be dropped');
  assert.ok(tokens.includes('safely'), 'longer words keep their shape');
});

test('semanticTokens keeps two-letter and technical terms', () => {
  const tokens = semanticTokens('AI and ML at C++ and .NET, gpt-4 in the EU, a VC round');
  for (const expected of ['ai', 'ml', 'c++', '.net', 'gpt-4', 'eu', 'vc']) {
    assert.ok(tokens.includes(expected), `expected ${expected} in ${tokens.join(',')}`);
  }
  for (const stopword of ['and', 'at', 'in']) {
    assert.ok(!tokens.includes(stopword), `two-letter stopword ${stopword} stays dropped`);
  }
});

test('semanticTokens keeps plural stems honest and technical forms intact', () => {
  assert.ok(semanticTokens('business').includes('business'), 'business is not a plural');
  assert.ok(semanticTokens('analysis').includes('analysis'));
  assert.ok(semanticTokens('news').includes('news'), 'a stem that collapses into a stopword is refused');
  assert.ok(semanticTokens('programmes').includes('programme'));
  assert.ok(semanticTokens('node.js').includes('node.js'));
});

test('semanticTokens reads non-Latin scripts and bigrams space-free ones', () => {
  const russian = semanticTokens('Квантовые вычисления');
  assert.ok(russian.includes('квантовые'));
  assert.ok(russian.includes('вычисления'));
  assert.deepEqual(semanticTokens('量子计算'), ['量子', '子计', '计算']);
});

test('composeSemanticText describes an article once and caps the body', () => {
  const text = composeSemanticText({
    title: 'Quantum error correction',
    folder: 'Science',
    categories: ['Physics', 'Computing'],
    summary: 'Logical qubits improve',
    fullText: 'x'.repeat(5000),
  });
  assert.equal(text.split('Quantum error correction').length - 1, 1, 'the title appears once');
  assert.ok(text.includes('Science'));
  assert.ok(text.includes('Physics. Computing'));
  assert.ok(text.includes('Logical qubits improve'));
  assert.ok(text.length <= 1800 + 200, 'the body is capped near 1,800 characters');

  const voteText = composeVoteText(vote({ title: 'Example', text: 'body text only' }));
  assert.ok(voteText.startsWith('Example'), 'the vote title leads its body');
  assert.equal(voteText.split('Example').length - 1, 1, 'the title is not repeated into the body');
});

test('composeSemanticText weighs a headline deliberately without a second composer', () => {
  const document = { title: 'Quantum error correction', summary: 'Logical qubits improve' };
  const occurrences = (text: string) => text.split('Quantum error correction').length - 1;

  assert.equal(occurrences(composeSemanticText(document)), 1, 'the default keeps one title');
  assert.equal(
    occurrences(composeSemanticText(document, { titleEmphasis: SEMANTIC_TITLE_WEIGHT })),
    SEMANTIC_TITLE_WEIGHT,
    'the engine counts the headline deliberately more',
  );
  assert.ok(
    composeSemanticText(document, { titleEmphasis: 4 }).includes('Logical qubits improve'),
    'emphasis never touches the body',
  );
  assert.equal(occurrences(composeSemanticText(document, { titleEmphasis: 0 })), 1, 'emphasis floors at one');
  assert.equal(occurrences(composeSemanticText(document, { titleEmphasis: 99 })), 4, 'emphasis is clamped');
});

test('a headline match outweighs the same words buried in a body', () => {
  const feedback = [vote({
    title: 'Quantum error correction',
    text: 'filler words about office furniture',
    timestamp: NOW,
  })];
  const scores = localSemanticScores(feedback, [
    { id: 'headline', title: 'Quantum error correction' },
    { id: 'buried', title: 'Office furniture', fullText: 'Quantum error correction' },
  ], NOW);

  assert.ok(
    (scores.get('headline') || 0) > (scores.get('buried') || 0),
    `headline ${scores.get('headline')} should beat buried ${scores.get('buried')}`,
  );
});

test('semanticTermCounts adds adjacent bigrams at half weight', () => {
  const counts = semanticTermCounts('rust memory');
  assert.equal(counts.get('rust'), 1);
  assert.equal(counts.get('memory'), 1);
  assert.equal(counts.get('rust_memory'), 0.5);
});

test('buildSemanticVectors produces unit-length vectors and down-weights ubiquitous terms', () => {
  const [a, b, c] = buildSemanticVectors([
    'common alpha beta',
    'common alpha gamma',
    'common delta',
  ]);
  for (const vector of [a, b, c]) {
    const magnitude = Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0));
    approx(magnitude, 1, 'vector magnitude');
  }
  // "common" appears in all three documents so its IDF weight is the smallest term weight.
  const commonWeight = a.get('common') || 0;
  const alphaWeight = a.get('alpha') || 0;
  assert.ok(alphaWeight > commonWeight, 'a rare term must outweigh a ubiquitous one');
});

test('sparseCosine is 0 for unrelated vectors and 1 for identical normalised ones', () => {
  const [a, b] = buildSemanticVectors(['alpha beta', 'alpha beta']);
  approx(sparseCosine(a, b), 1, 'identical documents');
  const [x, y] = buildSemanticVectors(['alpha beta', 'gamma delta']);
  assert.equal(sparseCosine(x, y), 0);
  assert.equal(sparseCosine(new Map(), a), 0);
});

// ---------------------------------------------------------------------------
// Feedback maths: sparse and dense matching, decay and blending
// ---------------------------------------------------------------------------

test('a recent like dominates a years-old like when directions differ', () => {
  const feedback = [
    vote({ id: 'new', vote: 'like', text: 'rust memory safety borrow checker' }),
    vote({ id: 'old', vote: 'like', text: 'gardening tomatoes compost beds', timestamp: NOW - 5 * 365 * DAY }),
  ];
  const candidates = [
    { id: 'rust', title: 'Borrow checker', summary: 'rust memory safety borrow checker' },
    { id: 'garden', title: 'Compost', summary: 'gardening tomatoes compost beds' },
  ];
  const staleScores = localSemanticScores(feedback, candidates, NOW);
  const bothFresh = feedback.map(entry => ({ ...entry, timestamp: NOW }));
  const freshScores = localSemanticScores(bothFresh, candidates, NOW);
  const recentRust = staleScores.get('rust') || 0;
  const staleGarden = staleScores.get('garden') || 0;
  const freshGarden = freshScores.get('garden') || 0;

  assert.ok(recentRust > 0.4, `a fresh vote should still score, got ${recentRust}`);
  approx(recentRust, freshScores.get('rust') || 0, 'the recent interest keeps its score');
  assert.ok(staleGarden < freshGarden * 0.2, 'a five-year-old vote decays to the floor');
  assert.ok(staleGarden > 0, 'the floor keeps a dormant interest alive');
});

test('localSemanticScores returns nothing without feedback or candidates', () => {
  assert.equal(localSemanticScores([], [{ id: 'a', title: 'x' }], NOW).size, 0);
  assert.equal(localSemanticScores([vote({ text: 'x' })], [], NOW).size, 0);
});

test('localSemanticScores ranks a liked topic above an unrelated one', () => {
  const feedback = [vote({ text: 'rust memory safety borrow checker' })];
  const scores = localSemanticScores(feedback, [
    { id: 'rust', title: 'Rust memory safety', summary: 'borrow checker' },
    { id: 'cook', title: 'Sourdough starter', summary: 'flour hydration' },
  ], NOW);
  assert.ok((scores.get('rust') || 0) > (scores.get('cook') || 0));
});

test('the engine can name the piece behind a match, not only its score', () => {
  const feedback = [
    vote({ id: 'liked_rust', title: 'Rust memory safety', text: 'rust memory safety borrow checker' }),
    vote({ id: 'liked_garden', title: 'Garden compost', text: 'gardening tomatoes compost soil' }),
  ];
  const candidates = [
    { id: 'rust', title: 'Rust memory safety', summary: 'borrow checker' },
    { id: 'bread', title: 'Sourdough starter', summary: 'flour hydration' },
  ];
  const details = localSemanticMatches(feedback, candidates, NOW);
  const rust = details.get('rust');

  assert.equal(rust?.matched?.id, 'liked_rust', 'the liked piece whose words matched is named');
  assert.equal(rust?.matched?.title, 'Rust memory safety');
  assert.ok((rust?.matched?.similarity || 0) > 0.3, `a shared headline is a close match, got ${rust?.matched?.similarity}`);
  assert.equal(rust?.negative, 0, 'no dislike was compared');
  approx(rust?.positive || 0, localSemanticScores(feedback, candidates, NOW).get('rust') || 0, 'the evidence and the score agree');
  assert.equal(details.get('bread')?.matched, undefined, 'a piece nothing matched names nobody');
});

test('the age of a vote decides which liked piece is named', () => {
  const text = 'nvidia chips datacenter gpu';
  const feedback = [
    vote({ id: 'fresh', title: 'Nvidia chips', text, timestamp: NOW - DAY }),
    vote({ id: 'stale', title: 'Nvidia chips', text, timestamp: NOW - 3 * 365 * DAY }),
  ];
  const candidates = [{ id: 'c', title: 'Nvidia chips', summary: 'gpu datacenter' }];
  const matched = localSemanticMatches(feedback, candidates, NOW).get('c')?.matched;

  assert.equal(matched?.id, 'fresh', 'the recent vote is the one that counted');
  assert.equal(matched?.ageMs, DAY);
  assert.ok((matched?.weight || 0) < (matched?.similarity || 0), 'the weight is the similarity after decay');
});

test('a disliked piece is kept as the one a pick was pulled away from', () => {
  const feedback = [
    vote({ id: 'liked', vote: 'like', title: 'Rust memory safety', text: 'rust memory safety borrow checker' }),
    vote({ id: 'hated', vote: 'dislike', title: 'Crypto tokens', text: 'crypto tokens speculation airdrop' }),
  ];
  const details = localSemanticMatches(feedback, [
    { id: 'mixed', title: 'Token speculation', summary: 'crypto tokens and rust borrow checker' },
  ], NOW);
  const detail = details.get('mixed');

  assert.equal(detail?.matched?.id, 'liked');
  assert.equal(detail?.avoided?.id, 'hated');
  assert.ok((detail?.negative || 0) > 0, 'the dislike still counted against it');
});

test('the evidence table is the same pass the score is read from', () => {
  const feedback = [vote({ text: 'quantum error correction qubits' })];
  const candidates = [{ id: 'q', title: 'Quantum error correction', summary: 'logical qubits' }];
  const details = localSemanticMatches(feedback, candidates, NOW);
  assert.deepEqual(
    [...localSemanticScores(feedback, candidates, NOW, details)],
    [...localSemanticScores(feedback, candidates, NOW)],
    'handing the table in changes nothing about the score',
  );
});

test('without feedback there is no evidence to name', () => {
  assert.equal(localSemanticMatches([], [{ id: 'a', title: 'x' }], NOW).size, 0);
  assert.equal(localSemanticMatches([vote({ text: 'x' })], [], NOW).size, 0);
});

test('localSemanticScores preserves separate liked topics instead of averaging them', () => {
  const feedback = [
    vote({ id: 'rust', title: 'Rust memory safety', text: 'rust memory safety borrow checker' }),
    vote({ id: 'garden', title: 'Garden compost soil', text: 'gardening tomatoes compost soil' }),
  ];
  const scores = localSemanticScores(feedback, [
    { id: 'rust', title: 'Rust memory safety', summary: 'borrow checker' },
    { id: 'garden', title: 'Garden compost soil', summary: 'tomatoes gardening' },
    { id: 'unrelated', title: 'Classical music', summary: 'symphonies and orchestras' },
  ], NOW);
  assert.ok((scores.get('rust') || 0) > 0.7, 'the Rust interest remains independently strong');
  assert.ok((scores.get('garden') || 0) > 0.7, 'the gardening interest remains independently strong');
  assert.ok((scores.get('rust') || 0) > (scores.get('unrelated') || 0));
  assert.ok((scores.get('garden') || 0) > (scores.get('unrelated') || 0));
});

test('localSemanticScores pushes disliked topics down', () => {
  const feedback = [vote({ vote: 'dislike', text: 'crypto tokens speculation airdrop' })];
  const scores = localSemanticScores(feedback, [
    { id: 'crypto', title: 'Token speculation', summary: 'airdrop crypto tokens' },
    { id: 'bread', title: 'Sourdough starter', summary: 'flour hydration' },
  ], NOW);
  assert.ok((scores.get('crypto') || 0) < (scores.get('bread') || 0));
});

test('matching positive and negative feedback cancels into a neutral score', () => {
  const feedback = [
    vote({ id: 'up', vote: 'like', text: 'design typography grids' }),
    vote({ id: 'down', vote: 'dislike', text: 'design typography grids' }),
  ];
  const scores = localSemanticScores(feedback, [
    { id: 'same', title: 'Design typography', summary: 'grids' },
  ], NOW);
  // Identical text liked and disliked cancels out: (sim - sim) / 2 === 0.
  approx(scores.get('same') || 0, 0, 'opposed votes on the same text cancel');
});

test('an unrelated dislike does not rescale the liked topics', () => {
  const liked = vote({
    id: 'liked',
    vote: 'like',
    title: 'Quantum error correction',
    text: 'quantum computing qubits logical qubit',
  });
  const neighbours = [
    vote({ id: 'n1', vote: 'like', title: 'Quantum hardware', text: 'quantum computing qubits roadmap', timestamp: NOW - DAY }),
    vote({ id: 'n2', vote: 'like', title: 'Quantum advantage', text: 'quantum computing qubits scale', timestamp: NOW - 2 * DAY }),
  ];
  const unrelated = vote({
    id: 'hated',
    vote: 'dislike',
    title: 'Red carpet fashion',
    text: 'celebrity gossip designer dresses stylist',
  });
  const candidates = [{ id: 'on_topic', title: 'Quantum error correction', summary: 'logical qubits and quantum computing' }];

  const withoutDislike = localSemanticScores([liked, ...neighbours], candidates, NOW).get('on_topic') || 0;
  const withDislike = localSemanticScores([liked, ...neighbours, unrelated], candidates, NOW).get('on_topic') || 0;

  assert.ok(withoutDislike > 0.4, `the liked topic should score strongly, got ${withoutDislike}`);
  assert.ok(
    Math.abs(withDislike - withoutDislike) < 0.05,
    `an unrelated dislike shifted the topic from ${withoutDislike} to ${withDislike}`,
  );
});

test('substanceShare tells a bare headline from a piece the reader can read', () => {
  const paragraph = Array.from({ length: SUBSTANCE_PARAGRAPH_WORDS }, (_, index) => `w${index}`).join(' ');
  assert.equal(substanceShare({}), 0, 'a bare headline has nothing behind it');
  assert.equal(substanceShare({ fullText: paragraph }), 1, 'a paragraph counts in full');
  assert.equal(substanceShare({ summary: paragraph, fullText: paragraph }), 1, 'longer changes nothing');
  approx(substanceShare({ summary: 'one two three four five' }), 0.1);
});

test('substanceFactor keeps a stub below its own article, but never at zero', () => {
  assert.equal(substanceFactor(0), SEMANTIC_SUBSTANCE_FLOOR);
  assert.equal(substanceFactor(1), 1, 'a full share earns the whole score');
  assert.equal(substanceFactor(2), 1, 'more than a full share changes nothing');
  approx(substanceFactor(0.5), (SEMANTIC_SUBSTANCE_FLOOR + 1) / 2);
  const paragraph = Array.from({ length: SUBSTANCE_PARAGRAPH_WORDS }, (_, index) => `w${index}`).join(' ');
  assert.ok(
    substanceFactor(substanceShare({})) < substanceFactor(substanceShare({ fullText: paragraph })),
    'a bare headline counts for less than a headline with a body',
  );
});

test('finished reads become implicit likes, newest first', () => {
  const poolById = new Map([
    ['old', { id: 'old', title: 'Old rust story', summary: 'borrow checker', fullText: 'ownership rules' }],
    ['new', { id: 'new', title: 'New rust story', summary: 'async runtimes', fullText: 'tokio executor', source: 'Rust Weekly', folder: 'Systems' }],
  ]);
  const votes = finishedLikeVotes(
    {
      old: { finished: true, lastRead: NOW - 1000 },
      new: { finished: true, lastRead: NOW },
      open: { finished: false, lastRead: NOW },
      gone: { finished: true, lastRead: NOW },
    },
    poolById,
    new Set<string>(),
    10,
    NOW,
  );
  assert.deepEqual(votes.map(entry => entry.id), ['new', 'old']);
  assert.equal(votes[0]?.vote, 'like');
  assert.equal(votes[0]?.timestamp, NOW, 'a finished read counts from when it was read');
  assert.ok((votes[0]?.text || '').includes('tokio executor'));
  assert.equal(votes[0]?.source, 'Rust Weekly');
});

test('implicit likes never double an explicit vote and respect the budget', () => {
  const poolById = new Map([
    ['a', { id: 'a', title: 'Story A', summary: 'words here' }],
    ['b', { id: 'b', title: 'Story B', summary: 'other words' }],
  ]);
  const stats = {
    a: { finished: true, lastRead: NOW },
    b: { finished: true, lastRead: NOW },
  };
  assert.deepEqual(
    finishedLikeVotes(stats, poolById, new Set(['a']), 10, NOW).map(entry => entry.id),
    ['b'],
    'an explicit vote is not doubled',
  );
  assert.equal(finishedLikeVotes(stats, poolById, new Set<string>(), 1, NOW).length, 1, 'the example budget is shared');
  assert.deepEqual(finishedLikeVotes(null, poolById, new Set<string>(), 10, NOW), [], 'missing stats are fine');
});

test('a matching dislike pulls its own topic below neutral', () => {
  const feedback = [
    vote({ id: 'like', vote: 'like', title: 'Rust memory safety', text: 'rust memory safety borrow checker' }),
    vote({ id: 'hate', vote: 'dislike', title: 'Crypto tokens', text: 'crypto tokens speculation airdrop' }),
  ];
  const scores = localSemanticScores(feedback, [
    { id: 'rust', title: 'Rust memory safety', summary: 'borrow checker' },
    { id: 'crypto', title: 'Token speculation', summary: 'airdrop crypto tokens' },
  ], NOW);
  assert.ok((scores.get('rust') || 0) > 0.5);
  assert.ok((scores.get('crypto') || 0) < 0, 'a disliked topic scores below neutral');
});

test('decay is measured from the clock and stops at the floor', () => {
  const feedback = [vote({
    vote: 'like',
    title: 'Rust memory safety',
    text: 'rust memory safety borrow checker',
    timestamp: NOW,
  })];
  const candidates = [{ id: 'rust', title: 'Rust memory safety', summary: 'borrow checker' }];

  const fresh = localSemanticScores(feedback, candidates, NOW).get('rust') || 0;
  const stale = localSemanticScores(feedback, candidates, NOW + 3 * 365 * DAY).get('rust') || 0;

  assert.ok(fresh > 0.9, `a fresh vote counts in nearly full, got ${fresh}`);
  approx(stale, fresh * SEMANTIC_DECAY_FLOOR, 'a stale vote keeps the floor, not its full weight');
  approx(feedbackDecay(0, DAY), 1);
  approx(feedbackDecay(DAY, DAY), 0.5);
  approx(feedbackDecay(30 * DAY, 60 * DAY), Math.pow(0.5, 0.5));
  approx(feedbackDecay(10 * 365 * DAY, 60 * DAY), SEMANTIC_DECAY_FLOOR);
});

test('cosineSimilarity is a dot product and rejects mismatched widths', () => {
  approx(cosineSimilarity([1, 0], [1, 0]), 1);
  approx(cosineSimilarity([1, 0], [0, 1]), 0);
  approx(cosineSimilarity([0.5, 0.5], [1, 0]), 0.5);
  assert.equal(cosineSimilarity([1, 0], [1, 0, 0]), 0);
  assert.equal(cosineSimilarity([], []), 0);
});

test('denseFeedbackScores preserves multiple interests and decays older votes', () => {
  const feedback = [
    vote({ id: 'recent', vote: 'like', text: 'recent', timestamp: NOW }),
    vote({ id: 'older', vote: 'like', text: 'older', timestamp: NOW - DENSE_FEEDBACK_HALF_LIFE_MS }),
  ];
  const scores = denseFeedbackScores(
    feedback,
    [[1, 0], [0, 1]],
    [[1, 0], [0, 1]],
    NOW,
  );
  approx(scores[0], 1, 'most recent matching interest');
  approx(scores[1], 0.5, 'one-half-life-old interest is down-weighted');
});

test('a stub is discounted whichever engine scored it', () => {
  const paragraph = Array.from({ length: SUBSTANCE_PARAGRAPH_WORDS }, (_, index) => `word${index}`).join(' ');
  const headline = { id: 'thin', title: 'Ownership lessons', source: 'S', folder: 'F', publishedAtMs: NOW };
  const article = { ...headline, id: 'full', fullText: paragraph };
  const semanticScores = new Map([['thin', 1], ['full', 1]]);
  const { scored } = scoreCandidates([headline, article], { seed: 's', semanticScores, nowMs: NOW });
  const byId = new Map(scored.map(item => [item.id, item]));
  assert.equal(byId.get('thin')!._semantic, substanceFactor(0), 'a bare headline keeps the stub floor');
  approx(byId.get('full')!._semantic, 1, 'a full article keeps the whole match');
});

test('a perfect headline-only match beats a half match with a paragraph', () => {
  // Arithmetic, not a reproduced ranking complaint: a perfect match on a bare headline scored 72
  // (0.6 of 120) while a 0.5 match with a paragraph scored 78 (60 plus the 18-point readability
  // bonus). The weaker match must not win.
  const paragraph = Array.from({ length: 60 }, (_, index) => `word${index}`).join(' ');
  // Equal luck: the tie-break must not decide this comparison.
  const zeroJitter = (seed: string): string[] => {
    const ids: string[] = [];
    for (let index = 0; index < 20_000 && ids.length < 2; index += 1) {
      const id = `j${index}`;
      if (stableJitter(seed, id) === 0) ids.push(id);
    }
    return ids;
  };
  const ids = zeroJitter('stub');
  assert.equal(ids.length, 2, 'two ids with no luck should exist in the sample');
  const thin = { id: ids[0], title: 'Ownership lessons', source: 'S', folder: 'F', publishedAtMs: NOW };
  const full = {
    id: ids[1],
    title: 'A different piece',
    source: 'T',
    folder: 'G',
    publishedAtMs: NOW,
    fullText: paragraph,
  };
  const semanticScores = new Map([[thin.id, 1], [full.id, 0.5]]);
  const { scored } = scoreCandidates([thin, full], { seed: 'stub', semanticScores, nowMs: NOW });
  assert.equal(scored[0].id, thin.id, 'the perfect headline match must lead the weaker full-text match');
});

test('provider embeddings are blended 65/35 with the built-in engine', () => {
  approx(blendSemanticScores(1, 0), 0.65);
  approx(blendSemanticScores(0, 1), 0.35);
  approx(blendSemanticScores(0.4, 0.2), 0.4 * 0.65 + 0.2 * 0.35);
});

// ---------------------------------------------------------------------------
// Freshness, interest matching and the editorial "why" line
// ---------------------------------------------------------------------------

test('recencyWeight decays on a twelve-hour half-life and defaults to 0.45', () => {
  approx(recencyWeight({ publishedAtMs: NOW }, NOW), 1);
  approx(recencyWeight({ publishedAtMs: NOW - 12 * 60 * 60 * 1000 }, NOW), 0.5);
  approx(recencyWeight({ publishedAtMs: NOW - DAY }, NOW), 0.25);
  approx(recencyWeight({}, NOW), 0.45);
  approx(recencyWeight({ publishedAtMs: 0 }, NOW), 0.45);
});

test('a story dated in the future is not fresh, and does not take the top slot', () => {
  // A feed that mislabels a date clamped to "just published", so it won every edition and, with
  // nothing to age it, stayed there. A date ahead of the clock is no date at all.
  approx(recencyWeight({ publishedAtMs: NOW + 700 * DAY }, NOW), 0.45, 'a wildly future date is no date');
  approx(recencyWeight({ publishedAtMs: NOW + 5 * DAY }, NOW), 0.45, 'five days ahead is not freshness');
  approx(recencyWeight({ publishedAtMs: NOW + 30 * 60 * 1000 }, NOW), 1, 'a little clock drift still counts as now');

  const future = { id: 'future', title: 'Dated next year', source: 'S', folder: 'F', publishedAtMs: NOW + 700 * DAY };
  const today = { id: 'today', title: 'Published this morning', source: 'T', folder: 'F', publishedAtMs: NOW - 60 * 60 * 1000 };
  const { scored } = scoreCandidates([future, today], { seed: 's', nowMs: NOW });
  assert.equal(scored[0].id, 'today', 'a future-dated story must not outrank one published an hour ago');

  assert.equal(recencyPhrase({ publishedAtMs: NOW + 5 * DAY }, NOW), '', 'a bad date is not described as today');
});

test('buildExposurePenalty applies 65/28/8 across the 18h/72h/14-day tiers', () => {
  const penalty = buildExposurePenalty([
    { id: 'just_seen', shownAt: NOW - 60 * 60 * 1000 },
    { id: 'yesterday', shownAt: NOW - 2 * DAY },
    { id: 'last_week', shownAt: NOW - 7 * DAY },
    { id: 'long_ago', shownAt: NOW - 30 * DAY },
  ], NOW);
  assert.equal(penalty.get('just_seen'), 65);
  assert.equal(penalty.get('yesterday'), 28);
  assert.equal(penalty.get('last_week'), 8);
  assert.equal(penalty.has('long_ago'), false);
});

test('buildExposurePenalty keeps the harshest tier when a piece was shown twice', () => {
  const penalty = buildExposurePenalty([
    { id: 'twice', shownAt: NOW - 10 * DAY },
    { id: 'twice', shownAt: NOW - 60 * 60 * 1000 },
  ], NOW);
  assert.equal(penalty.get('twice'), 65);
});

test('matchesInterest honours whole words and exact categories', () => {
  assert.equal(matchesInterest({ title: 'The Art of War' }, 'Art'), true);
  assert.equal(matchesInterest({ title: 'Artificial intelligence' }, 'Art'), false);
  assert.equal(matchesInterest({ title: 'Artificial intelligence', categories: ['Art'] }, 'Art'), true);
  assert.equal(matchesInterest({ title: 'AI & Tech weekly' }, 'AI & Tech'), true);
  assert.equal(matchesInterest({ title: 'anything' }, ''), false);
});

test('an interest chip in another script matches instead of normalising away', () => {
  // The normaliser kept only Latin letters and digits, so a chip written in Chinese, Japanese,
  // Arabic or Cyrillic became an empty needle: it looked active in Settings and matched nothing.
  assert.equal(matchesInterest({ title: '人工智能正在改变医疗行业' }, '人工智能'), true, 'Chinese');
  assert.equal(matchesInterest({ title: '新月の観測記録' }, '観測'), true, 'Japanese');
  assert.equal(matchesInterest({ title: 'تقرير عن الاقتصاد العالمي' }, 'الاقتصاد'), true, 'Arabic');
  assert.equal(matchesInterest({ title: 'Отчёт об экономике' }, 'экономике'), true, 'Cyrillic');
  assert.equal(matchesInterest({ title: 'Nothing here' }, '人工智能'), false, 'an absent chip still matches nothing');
  assert.equal(matchesInterest({ title: 'Economía circular en España' }, 'economía'), true, 'accented Latin keeps working');
  assert.equal(matchesInterest({ title: 'Artificial intelligence' }, 'Art'), false, 'whole words still hold where a script has spaces');
});

test('the note leads with the reason that actually applied', () => {
  const item = { source: 'Stratechery', folder: 'Strategy', publishedAtMs: NOW };
  assert.match(whyReason(item, 0, { liked: true, semanticScore: 0 }, NOW).text, /reading interest in Strategy/);
  assert.match(whyReason(item, 0, { liked: false, interest: 'Economics', semanticScore: 0 }, NOW).text, /asked for more of Economics/);
  assert.match(whyReason(item, 0, { liked: false, semanticScore: 0.45, editionBestScore: 0.5 }, NOW).text, /upvoting/);
  assert.match(whyReason(item, 0, { liked: false, semanticScore: 0.2, editionBestScore: 0.5 }, NOW).text, /shape of articles/);
  assert.match(whyReason(item, 0, { liked: false, semanticScore: 0 }, NOW).text, /today from Stratechery · Strategy/);
});

test('the note names a feed by its category, not the folder it is filed in', () => {
  const item = {
    source: 'Claude’s Notebook',
    folder: 'General',
    categories: ['General', 'AI and Technology'],
    publishedAtMs: NOW,
  };
  const line = whyReason(item, 0, { liked: false, semanticScore: 0 }, NOW).text;
  assert.match(line, /AI and Technology\.$/);
  assert.doesNotMatch(line, /General/);
});

test('the bands are cut in thirds from the edition\'s own best score', () => {
  const best = 0.9; // the strongest similarity anywhere in this edition
  const at = (semanticScore: number) => whyBand(semanticScore, best);

  assert.equal(at(0.9), 'close', 'the best card leads with the strongest claim');
  assert.equal(at(0.6), 'close', 'two thirds of the best is still the top third');
  assert.equal(at(0.59), 'shape', 'just under two thirds is the middle third');
  assert.equal(at(0.3), 'shape', 'one third of the best closes the middle third');
  assert.equal(at(0.29), '', 'below one third of the best a story is only new');
  assert.equal(at(0), '', 'and nothing measured claims nothing');
});

test('a weak edition still tells its reader which card is its closest match', () => {
  // Nothing here resembles much, and a fixed line would have quietly said nothing about the best
  // card in the edition. Measured against its own best, the strongest card is still the strongest.
  assert.equal(whyBand(0.22, 0.22), 'close', 'the best card of a weak edition still says so');
  assert.equal(whyBand(0.19, 0.45), 'shape', 'and the middle third is a shape, not a close match');
});

test('a strong edition stops calling its middle third a close match', () => {
  // The 0.45 that a fixed 0.4 line called close is the middle third once the edition reaches 0.9.
  assert.equal(whyBand(0.45, 0.9), 'shape');
});

test('nothing under the resemblance floor is called a match, however the edition scores', () => {
  assert.equal(whyBand(0.17, 0.2), '', 'under the floor the numbers only share a few words');
  assert.equal(whyBand(0.2, 0.2), 'close', 'at the floor the strongest card can still say so');
  assert.equal(whyBand(0, 0), '', 'an edition with nothing resembling says nothing');
});

test('the note rotates its phrasing so cards do not repeat a sentence', () => {
  const item = { source: 'Stratechery', folder: 'Strategy' };
  const lines = [0, 1, 2, 3].map(index => whyReason(item, index, { liked: false, semanticScore: 0 }, NOW).text);
  assert.equal(new Set(lines).size, 4);
  assert.equal(whyReason(item, 4, { liked: false, semanticScore: 0 }, NOW).text, lines[0], 'the rotation wraps');
});

// ---------------------------------------------------------------------------
// Score composition
// ---------------------------------------------------------------------------

test('stableJitter is deterministic per seed and spreads ids apart', () => {
  assert.equal(stableJitter('seed-a', 'item-1'), stableJitter('seed-a', 'item-1'));
  const values = new Set(['a', 'b', 'c', 'd', 'e'].map(id => stableJitter('seed-a', id)));
  assert.ok(values.size > 1, 'different ids should not all share one jitter');
  const jitter = stableJitter('seed-a', 'item-1');
  assert.ok(jitter >= 0 && jitter < 1);
});

test('scoreCandidates applies each documented weight exactly', () => {
  const item = { id: 'a', title: 'Plain title', source: 'S', folder: 'F', publishedAtMs: NOW };
  const base = ({ scored }: { scored: any[] }) => scored[0]._score;

  const baseline = base(scoreCandidates([item], { seed: 's', nowMs: NOW }));
  approx(
    baseline,
    recencyWeight(item, NOW) * SCORE_WEIGHTS.recency + stableJitter('s', 'a') * SCORE_WEIGHTS.jitter,
    'baseline',
  );

  approx(
    base(scoreCandidates([item], { seed: 's', nowMs: NOW, semanticScores: new Map([['a', 0.5]]) })),
    baseline + 0.5 * SCORE_WEIGHTS.semantic * substanceFactor(0),
    'semantic weight, after the stub discount',
  );
  approx(
    base(scoreCandidates([item], { seed: 's', nowMs: NOW, moreIds: ['a'] })),
    baseline + SCORE_WEIGHTS.liked,
    'exact article thumbs-up',
  );
  approx(
    base(scoreCandidates([item], { seed: 's', nowMs: NOW, moreTopics: ['Plain'] })),
    baseline + SCORE_WEIGHTS.interest,
    'interest topic',
  );
  approx(
    base(scoreCandidates([item], { seed: 's', nowMs: NOW, lessTopics: ['Plain'] })),
    baseline + SCORE_WEIGHTS.lessTopic,
    'de-emphasised topic',
  );
  approx(
    base(scoreCandidates([item], { seed: 's', nowMs: NOW, readingStats: { a: { finished: true } } })),
    baseline + SCORE_WEIGHTS.finished,
    'previously finished',
  );
  approx(
    base(scoreCandidates([item], { seed: 's', nowMs: NOW, exposurePenalty: new Map([['a', 65]]) })),
    baseline - 65,
    'recent exposure',
  );
});

test('scoreCandidates sorts best-first and reports what freshness pushed down', () => {
  const pool = [
    { id: 'plain', title: 'Plain', source: 'S1', publishedAtMs: NOW },
    { id: 'liked', title: 'Liked', source: 'S1', publishedAtMs: NOW },
    { id: 'hidden', title: 'Hidden', source: 'S1', publishedAtMs: NOW },
  ];
  const { scored, deprioritizedIds } = scoreCandidates(pool, {
    seed: 'fixed',
    nowMs: NOW,
    semanticScores: new Map([['liked', 0.8], ['plain', 0.1]]),
    exposurePenalty: new Map([['hidden', 65]]),
  });
  assert.equal(scored[0].id, 'liked');
  assert.equal(scored[scored.length - 1].id, 'hidden');
  assert.deepEqual([...deprioritizedIds], ['hidden']);
  for (let index = 1; index < scored.length; index += 1) {
    assert.ok(scored[index - 1]._score >= scored[index]._score, 'scores must be descending');
  }
});

test('scoreCandidates carries the interest labels it matched onto the item', () => {
  const { scored } = scoreCandidates(
    [{ id: 'x', title: 'Economics of shipping', source: 'S', publishedAtMs: NOW }],
    { seed: 's', nowMs: NOW, moreTopics: ['Economics'], lessTopics: ['Shipping'] },
  );
  assert.equal(scored[0]._interest, 'Economics');
  assert.equal(scored[0]._less, 'Shipping');
  assert.equal(scored[0].isOutOfBubble, false);
});

// ---------------------------------------------------------------------------
// Diversity and the deterministic edition
// ---------------------------------------------------------------------------

test('selectDiverse caps a single prolific source while alternatives exist', () => {
  const ranked = [
    ...['a', 'b', 'c'].map(id => ({ id, source: 'Noisy' })),
    ...['d', 'e'].map(id => ({ id, source: 'Quiet' })),
  ];
  const chosen = selectDiverse(ranked, 4, 2);
  assert.equal(chosen.length, 4);
  const perSource = chosen.reduce<Record<string, number>>((acc, item) => {
    acc[item.source] = (acc[item.source] || 0) + 1;
    return acc;
  }, {});
  assert.ok((perSource.Noisy || 0) <= 2, 'the prolific source is capped');
});

test('selectDiverse relaxes the cap rather than returning a short digest', () => {
  const ranked = ['a', 'b', 'c', 'd'].map(id => ({ id, source: 'Only' }));
  assert.equal(selectDiverse(ranked, 4, 2).length, 4);
});

test('selectDiverse honours priority picks, dedupes ids and handles a zero count', () => {
  const ranked = [{ id: 'a', source: 'S' }, { id: 'b', source: 'S' }];
  const priority = [{ id: 'z', source: 'P' }];
  const chosen = selectDiverse(ranked, 2, 2, priority);
  assert.equal(chosen[0].id, 'z');
  assert.equal(chosen.length, 2);
  assert.equal(selectDiverse([{ id: 'a', source: 'S' }, { id: 'a', source: 'S' }], 5, 2).length, 1);
  assert.deepEqual(selectDiverse(ranked, 0, 2), []);
});

test('maxPerSourceFor keeps the cap sane for wide and narrow libraries', () => {
  assert.equal(maxPerSourceFor(6, 1), 6, 'a single source may fill the digest');
  assert.equal(maxPerSourceFor(6, 3), 2);
  assert.equal(maxPerSourceFor(15, 2), 8);
  assert.equal(maxPerSourceFor(3, 10), 2);
});

test('stretchTargetFor scales with the serendipity dial', () => {
  assert.equal(stretchTargetFor(0, 6), 0);
  assert.equal(stretchTargetFor(19, 6), 0);
  assert.equal(stretchTargetFor(20, 6), 1);
  assert.equal(stretchTargetFor(49, 6), 1);
  assert.equal(stretchTargetFor(50, 6), 2);
  assert.equal(stretchTargetFor(100, 1), 1, 'never more than the digest holds');
});

test('buildDeterministicDigest puts a deliberate stretch on unfamiliar ground', () => {
  const ranked = [
    { id: 'fav1', source: 'Favourite', folder: 'Tech', categories: ['Tech', 'Software & AI'], publishedAtMs: NOW },
    { id: 'fav2', source: 'Favourite', folder: 'Tech', categories: ['Tech', 'Software & AI'], publishedAtMs: NOW },
    { id: 'other1', source: 'Elsewhere', folder: 'History', publishedAtMs: NOW },
    { id: 'other2', source: 'Elsewhere', folder: 'History', publishedAtMs: NOW },
  ];
  const digest = buildDeterministicDigest(ranked, {
    itemCount: 4,
    serendipityDial: 60,
    maxPerSource: 2,
    likedFeedback: [vote({ id: 'fav1', text: 'tech', source: 'Favourite', folder: 'Tech' })],
    nowMs: NOW,
  });
  assert.equal(digest.length, 4);
  const stretch = digest.filter(item => item.isOutOfBubble);
  assert.equal(stretch.length, 2);
  for (const item of stretch) {
    assert.equal(item.folder, 'History');
    // The shelf is Tech; the source goes by its category, so the sentence says that instead.
    assert.match(item.why, /^Deliberate stretch: outside your usual Software & AI routine\.$/);
  }
  assert.equal(digest[digest.length - 1].isOutOfBubble, true, 'stretch picks close the edition');
});

test('a stretch never takes a card the edition would have picked anyway', () => {
  // Every candidate fits the edition, so no story is being left out: the freshest one keeps an
  // ordinary card instead of being labelled a deliberate stretch and pushed to the sidenote.
  const ranked = [
    { id: 'newest', source: 'Favourite', folder: 'Tech', publishedAtMs: NOW },
    { id: 'second', source: 'Favourite', folder: 'Tech', publishedAtMs: NOW - 60 * 60 * 1000 },
    { id: 'third', source: 'Elsewhere', folder: 'History', publishedAtMs: NOW - 2 * 60 * 60 * 1000 },
  ];
  const digest = buildDeterministicDigest(ranked, {
    itemCount: 8,
    serendipityDial: 25,
    maxPerSource: 8,
    likedFeedback: [vote({ text: 'tech', source: 'Favourite', folder: 'Tech' })],
    nowMs: NOW,
  });
  assert.equal(digest.some(item => item.isOutOfBubble), false);
  assert.deepEqual(digest.map(item => item.id), ['newest', 'second', 'third']);
});

test('buildDeterministicDigest adds no stretch when serendipity is dialled down', () => {
  const ranked = [
    { id: 'a', source: 'Favourite', folder: 'Tech', publishedAtMs: NOW },
    { id: 'b', source: 'Elsewhere', folder: 'History', publishedAtMs: NOW },
  ];
  const digest = buildDeterministicDigest(ranked, {
    itemCount: 2,
    serendipityDial: 0,
    maxPerSource: 2,
    likedFeedback: [vote({ text: 'tech', source: 'Favourite', folder: 'Tech' })],
    nowMs: NOW,
  });
  assert.equal(digest.length, 2);
  assert.equal(digest.some(item => item.isOutOfBubble), false);
});

test('buildDeterministicDigest refuses stale or familiar stretch candidates', () => {
  const ranked = [
    { id: 'fav', source: 'Favourite', folder: 'Tech', publishedAtMs: NOW },
    { id: 'stale', source: 'Elsewhere', folder: 'History', publishedAtMs: NOW - 90 * DAY },
  ];
  const digest = buildDeterministicDigest(ranked, {
    itemCount: 2,
    serendipityDial: 80,
    maxPerSource: 5,
    likedFeedback: [vote({ text: 'tech', source: 'Favourite', folder: 'Tech' })],
    nowMs: NOW,
  });
  assert.equal(digest.some(item => item.isOutOfBubble), false, 'a 90-day-old article is not a stretch pick');
  assert.deepEqual(digest.map(item => item.id), ['fav', 'stale'], 'it can still appear as an ordinary card');
});

test('buildDeterministicDigest infers a familiar folder from the digest when there are no votes', () => {
  const ranked = [
    { id: 'a', source: 'S1', folder: 'Tech', publishedAtMs: NOW },
    { id: 'b', source: 'S2', folder: 'Tech', publishedAtMs: NOW },
    { id: 'c', source: 'S3', folder: 'History', publishedAtMs: NOW },
  ];
  const digest = buildDeterministicDigest(ranked, {
    itemCount: 3,
    serendipityDial: 30,
    maxPerSource: 3,
    nowMs: NOW,
  });
  const stretch = digest.filter(item => item.isOutOfBubble);
  assert.equal(stretch.length, 1);
  assert.equal(stretch[0].folder, 'History');
});

test('the digest only draws from the last day of publishing', () => {
  assert.equal(DIGEST_MAX_AGE_MS, DAY);
  assert.equal(withinDigestWindow({ publishedAtMs: NOW - 23 * 60 * 60 * 1000 }, NOW), true);
  assert.equal(withinDigestWindow({ publishedAtMs: NOW - DAY }, NOW), true, 'exactly a day old still counts');
  assert.equal(withinDigestWindow({ publishedAtMs: NOW - DAY - 1 }, NOW), false, 'any older than a day is out');
  // Undated feeds and posts dated slightly ahead (timezone drift) are never treated as stale.
  assert.equal(withinDigestWindow({}, NOW), true);
  assert.equal(withinDigestWindow({ publishedAtMs: NaN }, NOW), true);
  assert.equal(withinDigestWindow({ publishedAtMs: NOW + 60 * 60 * 1000 }, NOW), true);
});

test('a refresh drops actioned, already-shown and previous-edition stories', () => {
  const pool = [{ id: 'saved' }, { id: 'opened' }, { id: 'shown' }, { id: 'previous' }, { id: 'new' }];
  const kept = freshCandidates(pool, {
    actionedIds: ['saved', 'opened'],
    shownIds: ['shown'],
    previousDigestIds: ['previous'],
  });
  assert.deepEqual(kept.map(item => item.id), ['new']);
});

test('a refresh returns nothing rather than reshuffling the old edition', () => {
  const pool = [{ id: 'a' }, { id: 'b' }];
  const kept = freshCandidates(pool, { previousDigestIds: ['a'], shownIds: ['b'] });
  assert.deepEqual(kept, [], 'no fallback to stories the browser already showed');
});

test('a refresh keeps every unseen story, including ones from another source', () => {
  const pool = [{ id: 'x' }, { id: 'y' }, { id: 'z' }];
  assert.deepEqual(freshCandidates(pool, { previousDigestIds: ['y'] }).map(item => item.id), ['x', 'z']);
});

test('an ordinary build keeps the edition on screen but never an older story', () => {
  const pool = [{ id: 'onScreen' }, { id: 'saved' }, { id: 'shown' }, { id: 'new' }];
  const kept = rebuildCandidates(pool, {
    previousDigestIds: ['onScreen'],
    actionedIds: ['saved', 'onScreen'],
    shownIds: ['shown'],
  });
  assert.deepEqual(kept.map(item => item.id), ['onScreen', 'new']);
});

test('an ordinary build drops a story the reader read in an earlier edition', () => {
  assert.deepEqual(rebuildCandidates([{ id: 'read' }, { id: 'unread' }], { actionedIds: ['read'] }).map(item => item.id), ['unread']);
});

test('an ordinary build returns nothing rather than repeating the last edition', () => {
  const pool = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(rebuildCandidates(pool, { shownIds: ['a'], actionedIds: ['b'] }), []);
});

// ---------------------------------------------------------------------------
// One event, one story: the same news from two outlets
// ---------------------------------------------------------------------------

test('one event from two outlets is one story, with the second outlet as its angle', () => {
  const bbc = {
    id: 'bbc1',
    source: 'BBC News',
    title: 'Trump threatens new tariffs on China over fentanyl',
    folder: 'Politics',
    publishedAtMs: NOW,
  };
  const guardian = {
    id: 'gdn1',
    source: 'The Guardian World',
    title: 'Trump threatens fresh tariffs on China in fentanyl row',
    folder: 'World',
    publishedAtMs: NOW - 60 * 60 * 1000,
  };
  const unrelated = {
    id: 'gdn2',
    source: 'The Guardian World',
    title: 'UK inflation falls as food prices ease',
    folder: 'Business',
    publishedAtMs: NOW,
  };

  const clusters = clusterStories([bbc, guardian, unrelated], { nowMs: NOW });

  assert.equal(clusters.length, 2, 'the two outlets reporting one event make a single story');
  const story = clusters.find(cluster => cluster.angles.length > 0);
  assert.ok(story, 'a cluster must carry the outlet it absorbed');
  assert.equal(story.lead.id, 'bbc1', 'the better-ranked outlet leads the story');
  assert.deepEqual(story.angles.map(item => item.id), ['gdn1']);
  assert.deepEqual(story.angles.map(item => item.source), ['The Guardian World']);
});

test('only a different outlet, close in time, with a headline, joins a story', () => {
  const base = { source: 'BBC News', title: 'Storm brings flooding to northern England', publishedAtMs: NOW };
  const threeDaysLater = { ...base, id: 'late', source: 'The Guardian UK', publishedAtMs: NOW - 3 * 24 * 60 * 60 * 1000 };
  const sameDay = { ...base, id: 'same_day', source: 'The Guardian UK' };
  const sameOutlet = { ...base, id: 'syndicated' };

  assert.equal(
    clusterStories([{ ...base, id: 'a' }, threeDaysLater], { nowMs: NOW }).length,
    2,
    'three days apart is a follow-up, not the same report',
  );
  assert.equal(
    clusterStories([{ ...base, id: 'a' }, sameDay], { nowMs: NOW }).length,
    1,
    'the same event on the same day is one story',
  );
  assert.equal(
    clusterStories([{ ...base, id: 'a' }, sameOutlet], { nowMs: NOW }).length,
    2,
    'one outlet publishing twice is not a second angle',
  );
  assert.equal(
    clusterStories([{ id: 'c', source: 'BBC News' }, { id: 'd', source: 'The Guardian UK' }], { nowMs: NOW }).length,
    2,
    'a story with no headline gives nothing to compare',
  );
});

test('only the stories that can reach the edition are compared for sameness', () => {
  // Every build compared the whole ranked pool report against report, which is seconds of work on
  // a wide fetch for stories the edition can never reach. The clustering pass now looks at the top
  // of the ranking; the rest were never candidates.
  //
  // The depth is written here rather than imported: this is the behaviour a reader gets (a report
  // deep in the ranking is not compared), not the size of a constant.
  const poolDepth = 300;
  // One distinct word per headline, so nothing here is a duplicate of anything else.
  const pool = Array.from({ length: poolDepth + 40 }, (_, index) => ({
    id: `reach-${index}`,
    title: `storyword${index}`,
    source: `Outlet ${index}`,
    folder: 'F',
    publishedAtMs: NOW,
  }));
  const wide = buildDeterministicDigest(pool, {
    itemCount: poolDepth + 40,
    serendipityDial: 0,
    maxPerSource: 5,
    nowMs: NOW,
  });
  assert.ok(wide.length > 0);
  assert.equal(
    wide.some(item => pool.findIndex(entry => entry.id === item.id) >= poolDepth),
    false,
    'a story past the clustered pool is not an edition candidate',
  );

  // A second outlet reporting the lead's story is folded in as an angle only when it is inside the
  // pool that was compared.
  const farTwin = { id: 'far-twin', source: 'Another outlet', title: 'storyword0', publishedAtMs: NOW };
  const stacked = [...pool.slice(0, poolDepth), farTwin, ...pool.slice(poolDepth)];
  const edition = buildDeterministicDigest(stacked, { itemCount: 5, serendipityDial: 0, maxPerSource: 5, nowMs: NOW });
  const lead = edition.find(item => item.id === 'reach-0');
  assert.ok(lead, 'the lead story is still chosen');
  assert.deepEqual(lead.otherAngles || [], [], 'a report past the clustered pool is not compared with the lead');
});

test('an edition gives one event one slot and names the other outlet as its angle', () => {
  const ranked = [
    {
      id: 'bbc_tariffs',
      source: 'BBC News',
      title: 'Trump threatens new tariffs on China over fentanyl',
      folder: 'Politics',
      publishedAtMs: NOW,
    },
    {
      id: 'gdn_tariffs',
      source: 'The Guardian World',
      title: 'Trump threatens fresh tariffs on China in fentanyl row',
      folder: 'World',
      publishedAtMs: NOW - 60 * 60 * 1000,
    },
    {
      id: 'bbc_storm',
      source: 'BBC News',
      title: 'Storm brings flooding to northern England',
      folder: 'UK',
      publishedAtMs: NOW - 30 * 60 * 1000,
    },
  ];

  const digest = buildDeterministicDigest(ranked, {
    itemCount: 4,
    serendipityDial: 0,
    maxPerSource: 4,
    nowMs: NOW,
  });

  assert.deepEqual(digest.map(item => item.id), ['bbc_tariffs', 'bbc_storm'], 'two events, two cards');
  assert.deepEqual(
    digest[0].otherAngles.map((angle: any) => angle.source),
    ['The Guardian World'],
    'the silenced outlet is named on the card that survived',
  );
  assert.equal(digest[0].otherAngles[0].id, 'gdn_tariffs', 'the angle keeps its own identity for opening later');
  assert.equal(digest[1].otherAngles, undefined, 'a story nobody else reported carries no angles');
});

test('buildDeterministicDigest never returns more than the requested edition size', () => {
  const ranked = Array.from({ length: 20 }, (_, index) => ({
    id: `item_${index}`,
    source: `S${index % 4}`,
    folder: index % 2 === 0 ? 'Tech' : 'History',
    publishedAtMs: NOW,
  }));
  const digest = buildDeterministicDigest(ranked, { itemCount: 5, serendipityDial: 100, maxPerSource: 2, nowMs: NOW });
  assert.equal(digest.length, 5);
  assert.equal(new Set(digest.map(item => item.id)).size, 5, 'no duplicate cards');
});

test('a note carries the kind it was built from, so a card can show evidence and skip its masthead', () => {
  const item = { id: 'a', title: 'Async runtimes on a budget', source: 'Systems Weekly', folder: 'Systems', publishedAtMs: NOW };

  assert.equal(whyReason(item, 0, { liked: true, semanticScore: 0 }, NOW).kind, 'liked');
  assert.equal(whyReason(item, 0, { liked: false, interest: 'Rust', semanticScore: 0 }, NOW).kind, 'interest');
  assert.equal(whyReason(item, 0, { liked: false, semanticScore: 0.45, editionBestScore: 0.45 }, NOW).kind, 'close');
  assert.equal(whyReason(item, 0, { liked: false, semanticScore: 0.2, editionBestScore: 0.45 }, NOW).kind, 'shape');

  const unexplained = whyReason(item, 0, { liked: false, semanticScore: 0 }, NOW);
  assert.equal(unexplained.kind, 'new', 'a story nothing yet explains is only new');
  assert.ok(unexplained.text.length > 0);
});

test('a shelf takes only its share of the edition, so one subject cannot crowd another out', () => {
  const ranked = [
    { id: 'p1', source: 'A', folder: 'Policy' },
    { id: 'p2', source: 'B', folder: 'Policy' },
    { id: 'p3', source: 'C', folder: 'Policy' },
    { id: 's1', source: 'D', folder: 'Systems' },
    { id: 'b1', source: 'E', folder: 'Baking' },
  ];

  const chosen = selectDiverse(ranked, 5, 5, [], maxPerFolderFor(5, 3));
  assert.deepEqual(
    chosen.map(item => item.id),
    ['p1', 'p2', 's1', 'b1', 'p3'],
    'the third Policy card waits until the other shelves hold a place',
  );
});

test('a reader who follows one shelf keeps it, and a thin day still fills the edition', () => {
  const policyOnly = [
    { id: 'p1', source: 'A', folder: 'Policy' },
    { id: 'p2', source: 'B', folder: 'Policy' },
    { id: 'p3', source: 'C', folder: 'Policy' },
  ];

  assert.equal(maxPerFolderFor(5, 1), 5, 'one subject is never diluted by its own rule');
  assert.equal(maxPerFolderFor(5, 9), 2, 'more shelves than places still leaves room for a second card');
  assert.deepEqual(
    selectDiverse(policyOnly, 3, 5, [], maxPerFolderFor(3, 1)).map(item => item.id),
    ['p1', 'p2', 'p3'],
  );
  assert.equal(
    selectDiverse(policyOnly, 3, 5, [], 1).length,
    3,
    'a day whose news sits in one shelf fills the edition rather than holding to a cap it cannot meet',
  );
});

// The provider scores a fixed number of stories, and the pool arrives in feed order. Cutting the
// first 80 in that order scored whichever feeds came first, so the stories the edition weighed
// were left with their built-in score while an arbitrary 80 were sharpened.
test('the stories the provider scores are the ones the built-in ranking puts highest', () => {
  const now = 1_760_000_000_000;
  const pool = Array.from({ length: 120 }, (_, index) => ({
    id: `story-${index}`,
    source: `Feed ${index % 6}`,
    title: `Story number ${index}`,
    summary: 'A summary of the story.',
    publishedAtMs: now - 60 * 60 * 1000,
  }));
  // The one the reader liked sits at the end of the pool, in the last feed read.
  const chosen = providerCandidates(pool, { seed: 'eval', moreIds: ['story-119'] }, 80);
  assert.equal(chosen.length, 80);
  assert.ok(chosen.some(item => item.id === 'story-119'), 'the liked story is sent to the provider');
  assert.equal(new Set(chosen.map(item => item.id)).size, 80);
  // A pool that already fits the cap is sent whole, in the order it came.
  assert.equal(providerCandidates(pool.slice(0, 80), { seed: 'eval', moreIds: [] }, 80).length, 80);
  assert.equal(providerCandidates(pool.slice(0, 80), { seed: 'eval', moreIds: [] }, 80)[0].id, 'story-0');
});
