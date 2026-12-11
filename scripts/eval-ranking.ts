// The engine's benchmark: one fixed profile, one fixed pool, nine numbers. Run with `npm run eval`.
//
// Precision@5 asks whether the digest the reader actually sees is on-topic; MRR asks how quickly
// the ranked list reaches the first on-topic story; full-over-thin asks whether an article beats
// the bare headline of the same story; stub-heavy precision asks whether a feed where only the
// wrong stories have been fetched collapses onto them; determinism asks whether the same inputs
// give the same edition; runtime asks what a large fetch costs; per-subject coverage asks whether
// one of the reader's subjects loses its last place, which precision cannot see; merge recall asks
// whether one event carried by two outlets becomes one card; merge precision asks whether two
// different events behind near-identical headlines stay two cards. Every engine change should be
// judged against these, not against a feeling about one digest.
import {
  buildDeterministicDigest,
  clusterStories,
  localSemanticScores,
  scoreCandidates,
  type SemanticVoteExample,
} from '../lib/ranking.ts';
import {
  EVAL_NOW,
  EVAL_PAIRS,
  EVAL_POOL,
  EVAL_PROFILE,
  EVAL_SAME_STORY_PAIRS,
  EVAL_SEPARATE_STORY_PAIRS,
  type EvalCandidate,
  type EvalMergePair,
} from '../tests/fixtures/rankingEval.ts';

const ITEM_COUNT = 5;
const SEED = 'eval';
const MAX_PER_SOURCE = 5;
const RUNTIME_CANDIDATES = 5000;
// One event, one card made grouping part of the digest, and grouping is now the expensive half of
// this measurement. On the CI runner a 5000-story build measures 785 ms with the term index in
// place, against the roughly 300 ms scoring alone cost when this was set at 750. The budget keeps
// the same headroom that 750 gave its baseline — about two and a half times the measurement — so
// runner noise cannot fail a green build while a return to comparing every report against every
// cluster, or any other doubling, still trips it. Read the benchmark's own check notice for the
// current measurement before changing this, and widen it only for a deliberate change in what the
// benchmark measures, never to hide a slowdown.
const RUNTIME_BUDGET_MS = 2000;

// Measured baseline on this fixture: precision@5 1.000, MRR 1.000, all three length pairs. The
// engine is at the ceiling here, so the floors are the baseline itself: any drop is a regression
// and fails the run. Lower a floor only with a deliberate fixture change, never to make a red run
// green.
const MIN_PRECISION_AT_5 = 1;
const MIN_MRR = 1;
const MIN_PAIR_RATE = 1;
const MIN_STUB_HEAVY_PRECISION = 1;
const MIN_SUBJECTS_TODAY = 3;
const MIN_SUBJECTS_AT_BUDGET = 3;
const MIN_MERGE_RECALL = 1;
const MIN_MERGE_PRECISION = 1;

const rank = (pool: EvalCandidate[], nowMs: number, profile: SemanticVoteExample[] = EVAL_PROFILE) => {
  const semanticScores = localSemanticScores(profile, pool, nowMs);
  const { scored } = scoreCandidates(pool, { seed: SEED, semanticScores, nowMs });
  const digest = buildDeterministicDigest(scored, {
    itemCount: ITEM_COUNT,
    serendipityDial: 0,
    maxPerSource: MAX_PER_SOURCE,
    likedFeedback: profile,
    nowMs,
  });
  return { scored, digest };
};

const relevantById = new Map(EVAL_POOL.map(item => [item.id, item.relevant]));

const { scored, digest } = rank(EVAL_POOL, EVAL_NOW);

const precisionAt5 = digest.filter(item => relevantById.get(item.id)).length / Math.max(1, digest.length);
const firstRelevant = scored.findIndex(item => relevantById.get(item.id));
const mrr = firstRelevant >= 0 ? 1 / (firstRelevant + 1) : 0;

// Full over thin: does the piece with a body appear above the bare headline of the same story in
// the edition the reader actually sees? This compares the final order, not the engine's score:
// recency and the tie-breaker jitter are part of what the reader gets, so a stub that floats above
// its own story is a defect even when the engine scored it lower.
const rankOf = new Map(scored.map((item, position) => [item.id, position + 1]));
const pairWins = EVAL_PAIRS.filter(([thin, full]) =>
  (rankOf.get(full) ?? Infinity) < (rankOf.get(thin) ?? Infinity)
).length;
const pairRate = pairWins / EVAL_PAIRS.length;

// Stub-heavy feed: most stories arrive as headlines until a fetcher visits, and those visits do not
// land on what the reader wants. Give every off-topic story a body and check the edition still
// leads with the reader's subjects rather than collapsing onto whatever can be read.
const stubHeavyPool: EvalCandidate[] = EVAL_POOL.map(item =>
  item.relevant ? item : { ...item, fullText: Array(6).fill(item.summary).join(' ') },
);
const stubHeavyDigest = rank(stubHeavyPool, EVAL_NOW).digest;
const stubHeavyPrecision =
  stubHeavyDigest.filter(item => relevantById.get(item.id)).length / Math.max(1, stubHeavyDigest.length);

// Per-subject coverage: the reader follows three subjects, and precision cannot see one of them
// disappear — every story from any of the three is labelled relevant, so that number stays at 100%
// while the edition quietly drops a subject. This counts how many of the three hold at least one
// place, first in today's edition, then with the reader at the full 40-vote budget: the case
// a one-off probe measured, where 28 further votes on one broad subject evict nothing yet
// cost the smallest subject its only card. That measured 2 of 3 at the budget until the edition began
// dividing its places between the shelves the reader follows; it now holds all three, so both floors
// are three. A change that costs any subject its place fails the run.
const FOLLOWED_FOLDERS = ['Policy', 'Systems', 'Baking'];
const BUDGET_VOTES = 40;
const BUDGET_HOUR_MS = 60 * 60 * 1000;

// The broad subject's extra votes, worded differently each time the way real votes arrive: repeating
// one text would inflate document frequency and dilute that subject's own terms, which is the very
// effect this line exists to see. The lists and the spacing are the probe's, so the line measures
// the case the probe reported rather than a milder cousin of it.
const CROWD_SUBJECTS = ['Model providers', 'Frontier labs', 'Regulators', 'Brussels officials', 'National watchdogs', 'Providers', 'Agencies'];
const CROWD_ACTIONS = ['face new documentation duties', 'must file risk assessments', 'brace for liability rules', 'publish evaluation results', 'name a compliance officer', 'book audit deadlines'];
const CROWD_OBJECTS = ['under the AI Act', 'before deployment', 'for open-weight releases', 'across Europe', 'in Washington', 'for frontier models'];
const crowdedProfile: SemanticVoteExample[] = [
  ...EVAL_PROFILE,
  ...Array.from({ length: BUDGET_VOTES - EVAL_PROFILE.length }, (_unused, index) => {
    const action = CROWD_ACTIONS[Math.floor(index / CROWD_SUBJECTS.length) % CROWD_ACTIONS.length];
    const object = CROWD_OBJECTS[(index * 5) % CROWD_OBJECTS.length];
    return {
      id: `crowd_${index}`,
      vote: 'like' as const,
      title: `${CROWD_SUBJECTS[index % CROWD_SUBJECTS.length]} ${action} ${object}`,
      text: `${action} ${object} ai model safety compliance enforcement liability licensing audit red teaming`,
      timestamp: EVAL_NOW - (2 + index * 1.6) * BUDGET_HOUR_MS,
      folder: 'Policy',
    };
  }),
];

const subjectsCovered = (items: EvalCandidate[]) =>
  FOLLOWED_FOLDERS.filter(folder => items.some(item => item.folder === folder)).length;

const subjectsToday = subjectsCovered(digest);
const subjectsAtBudget = subjectsCovered(rank(EVAL_POOL, EVAL_NOW, crowdedProfile).digest);

// Story merging: one event, one card. The ranking numbers above score each story alone, so a
// report folded into the wrong event is invisible to them: the second event disappears inside a
// card that claims to be the first. Same-story pairs must fold to one cluster; different-event
// pairs must stay two. Both floors are the fixture set's full count, so any wrong merge fails the
// run rather than hiding behind an average.
const mergedIntoSingleCluster = (pair: EvalMergePair): boolean =>
  clusterStories([pair.left, pair.right], { nowMs: EVAL_NOW }).length === 1;
const mergeWins = EVAL_SAME_STORY_PAIRS.filter(mergedIntoSingleCluster).length;
const separateWins = EVAL_SEPARATE_STORY_PAIRS.filter(pair => !mergedIntoSingleCluster(pair)).length;
const mergeRecall = mergeWins / EVAL_SAME_STORY_PAIRS.length;
const mergePrecision = separateWins / EVAL_SEPARATE_STORY_PAIRS.length;
const missedMerges = EVAL_SAME_STORY_PAIRS.filter(pair => !mergedIntoSingleCluster(pair)).map(pair => pair.id);
const wronglyMerged = EVAL_SEPARATE_STORY_PAIRS.filter(mergedIntoSingleCluster).map(pair => pair.id);

// Determinism: the same profile, pool and clock must produce exactly the same edition.
const again = rank(EVAL_POOL, EVAL_NOW);
const order = (items: Array<{ id: string }>) => items.map(item => item.id).join(',');
const scores = (items: Array<{ id: string; _score: number }>) =>
  items.map(item => `${item.id}:${item._score.toFixed(6)}`).join(',');
const deterministic =
  order(digest) === order(again.digest) && scores(scored) === scores(again.scored);

// Runtime: a wide fetch must not stall the digest.
const widePool: EvalCandidate[] = Array.from({ length: RUNTIME_CANDIDATES }, (_unused, position) => ({
  ...EVAL_POOL[position % EVAL_POOL.length],
  id: `bench_${position}`,
}));
const startedAt = performance.now();
rank(widePool, EVAL_NOW);
const runtimeMs = Math.round(performance.now() - startedAt);

const line = (label: string, value: string, pass: boolean) =>
  console.log(`${pass ? 'pass' : 'FAIL'}  ${label.padEnd(16)} ${value}`);

console.log(`Digest for ${EVAL_PROFILE.length} votes against ${EVAL_POOL.length} labelled stories:\n`);
digest.forEach((item, position) => {
  const label = relevantById.get(item.id) ? 'on-topic ' : 'off-topic';
  console.log(`  ${position + 1}. ${label}  ${String(item.title || item.id).slice(0, 58)}`);
});
console.log('');

line('precision@5', `${(precisionAt5 * 100).toFixed(0)}% of ${digest.length}`, precisionAt5 >= MIN_PRECISION_AT_5);
line('MRR', mrr.toFixed(3), mrr >= MIN_MRR);
line('full over thin', `${pairWins}/${EVAL_PAIRS.length} pairs`, pairRate >= MIN_PAIR_RATE);
line('stub-heavy', `${(stubHeavyPrecision * 100).toFixed(0)}% of ${stubHeavyDigest.length}`, stubHeavyPrecision >= MIN_STUB_HEAVY_PRECISION);
line(
  'per-subject',
  `${subjectsToday}/${FOLLOWED_FOLDERS.length} today, ${subjectsAtBudget}/${FOLLOWED_FOLDERS.length} at ${BUDGET_VOTES} votes`,
  subjectsToday >= MIN_SUBJECTS_TODAY && subjectsAtBudget >= MIN_SUBJECTS_AT_BUDGET,
);
line('merge recall', `${mergeWins}/${EVAL_SAME_STORY_PAIRS.length} pairs folded`, mergeRecall >= MIN_MERGE_RECALL);
line('merge precision', `${separateWins}/${EVAL_SEPARATE_STORY_PAIRS.length} pairs kept apart`, mergePrecision >= MIN_MERGE_PRECISION);
if (missedMerges.length > 0) console.log(`  missed merges: ${missedMerges.join(', ')}`);
if (wronglyMerged.length > 0) console.log(`  wrongly merged: ${wronglyMerged.join(', ')}`);
line('deterministic', deterministic ? 'same edition twice' : 'edition changed between runs', deterministic);
line(`runtime ${RUNTIME_CANDIDATES}`, `${runtimeMs} ms (budget ${RUNTIME_BUDGET_MS})`, runtimeMs <= RUNTIME_BUDGET_MS);

if (!deterministic || precisionAt5 < MIN_PRECISION_AT_5 || mrr < MIN_MRR ||
  pairRate < MIN_PAIR_RATE || stubHeavyPrecision < MIN_STUB_HEAVY_PRECISION ||
  subjectsToday < MIN_SUBJECTS_TODAY || subjectsAtBudget < MIN_SUBJECTS_AT_BUDGET ||
  mergeRecall < MIN_MERGE_RECALL || mergePrecision < MIN_MERGE_PRECISION ||
  runtimeMs > RUNTIME_BUDGET_MS) {
  process.exit(1);
}
