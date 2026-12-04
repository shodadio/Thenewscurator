// Does the 40-example budget let a broad interest crowd out a niche one?
//
// The probe reuses the benchmark's own profile, pool and clock (tests/fixtures/rankingEval.ts) and
// changes one thing at a time: how many votes the reader has spent on one broad subject. It
// mirrors the two places the budget is enforced — the browser keeps the newest 40 entries
// (`slice(-40)` in recordSemanticFeedback) and the server fills any remainder with implicit
// finished-read likes — then reports what each favourite subject still scores, and what the
// edition the reader actually sees looks like. Read it as a measurement, not a benchmark: it has
// no thresholds and never fails a run.
import {
  buildDeterministicDigest,
  finishedLikeVotes,
  localSemanticScores,
  scoreCandidates,
  type SemanticVoteExample,
} from '../lib/ranking.ts';
import { EVAL_NOW, EVAL_POOL, EVAL_PROFILE, type EvalCandidate } from '../tests/fixtures/rankingEval.ts';

const DAY = 24 * 60 * 60 * 1000;
const CAP = 40;
const ITEM_COUNT = 5;
const SEED = 'eval';
const MAX_PER_SOURCE = 5;

type Topic = 'policy' | 'rust' | 'baking';

const VOTE_TOPIC: Record<string, Topic> = {
  l1: 'policy', l2: 'policy', l3: 'policy',
  l4: 'rust', l5: 'rust', l6: 'rust',
  l7: 'baking', l8: 'baking', l9: 'baking',
};

const topicForFolder = (folder: unknown): Topic | 'other' => {
  if (folder === 'Policy') return 'policy';
  if (folder === 'Systems') return 'rust';
  if (folder === 'Baking') return 'baking';
  return 'other';
};

const candidateTopic = (item: EvalCandidate): Topic | 'other' => topicForFolder(item.folder);
const voteTopic = (entry: SemanticVoteExample): Topic | 'other' => VOTE_TOPIC[entry.id] || topicForFolder(entry.folder);

const TOPICS: Topic[] = ['policy', 'rust', 'baking'];

// The broad subject gets a stream of distinct votes, the way a high-volume subject really arrives:
// fresh stories, varied wording, all on the reader's AI-policy interest. Repeating one text would
// inflate document frequency and quietly depress that subject's own term weights, which would hide
// the thing being measured.
const SUBJECTS = [
  'Model providers', 'Frontier labs', 'Regulators', 'Brussels officials',
  'National watchdogs', 'Providers', 'Agencies',
];
const ACTIONS = [
  'face new documentation duties',
  'must file risk assessments',
  'brace for liability rules',
  'publish evaluation results',
  'name a compliance officer',
  'book audit deadlines',
];
const OBJECTS = [
  'under the AI Act',
  'before deployment',
  'for open-weight releases',
  'across Europe',
  'in Washington',
  'for frontier models',
];

const broadVote = (index: number, ageHours: number): SemanticVoteExample => {
  const subject = SUBJECTS[index % SUBJECTS.length];
  const action = ACTIONS[Math.floor(index / SUBJECTS.length) % ACTIONS.length];
  const object = OBJECTS[(index * 5) % OBJECTS.length];
  return {
    id: `broad_${index}`,
    vote: 'like',
    title: `${subject} ${action} ${object}`,
    text: `${action} ${object} ai model safety compliance enforcement liability licensing audit red teaming`,
    timestamp: EVAL_NOW - ageHours * 60 * 60 * 1000,
    folder: 'Policy',
  };
};

const broadStream = (count: number, firstAgeHours = 2, stepHours = 1.6): SemanticVoteExample[] =>
  Array.from({ length: count }, (_unused, index) => broadVote(index, firstAgeHours + index * stepHours));

// The real budget rule: the newest 40 entries survive, in the order they were recorded.
const applyCap = (votes: SemanticVoteExample[]): SemanticVoteExample[] =>
  [...votes]
    .sort((left, right) => left.timestamp - right.timestamp)
    .slice(-CAP);

const ageProfile = (overrides: Record<string, number>): SemanticVoteExample[] =>
  EVAL_PROFILE.map(entry => (
    overrides[entry.id] === undefined ? entry : { ...entry, timestamp: EVAL_NOW - overrides[entry.id] * DAY }
  ));

const measure = (label: string, votes: SemanticVoteExample[], capped = true, pool: EvalCandidate[] = EVAL_POOL) => {
  const kept = capped ? applyCap(votes) : votes;
  const scores = localSemanticScores(kept, pool, EVAL_NOW);
  const { scored } = scoreCandidates(pool, { seed: SEED, semanticScores: scores, nowMs: EVAL_NOW });
  const digest = buildDeterministicDigest(scored, {
    itemCount: ITEM_COUNT,
    serendipityDial: 0,
    maxPerSource: MAX_PER_SOURCE,
    likedFeedback: kept,
    nowMs: EVAL_NOW,
  });
  const rankOf = new Map(scored.map((item, position) => [item.id, position + 1]));
  const relevantById = new Map(pool.map(item => [item.id, item.relevant]));
  const precision = digest.filter(item => relevantById.get(item.id)).length / Math.max(1, digest.length);
  const firstRelevant = scored.findIndex(item => relevantById.get(item.id));

  const subjects = TOPICS.map(topic => {
    const members = pool.filter(item => candidateTopic(item) === topic);
    const values = members.map(item => scores.get(item.id) || 0);
    return {
      topic,
      votes: kept.filter(entry => voteTopic(entry) === topic).length,
      fixtureLikes: kept.filter(entry => VOTE_TOPIC[entry.id] === topic).length,
      mean: values.reduce((sum, value) => sum + value, 0) / members.length,
      best: Math.max(...values),
      cards: digest.filter(item => candidateTopic(item) === topic).length,
      bestRank: Math.min(...members.map(item => rankOf.get(item.id) ?? Infinity)),
    };
  });
  console.log(label);
  console.log(
    `  ${kept.length} examples kept · precision@5 ${(precision * 100).toFixed(0)}% · ` +
    `MRR ${(firstRelevant >= 0 ? 1 / (firstRelevant + 1) : 0).toFixed(2)} · ` +
    `edition [${digest.map(item => candidateTopic(item)).join(', ')}]`,
  );
  // A subject whose stories were all actioned has nothing left in this pool to score; say so
  // rather than printing NaN.
  const fixed = (value: number) => (Number.isFinite(value) ? value.toFixed(2).padStart(4) : '  --');
  console.log('  subject   votes  of-fixture  mean   best   cards  best-rank');
  for (const subject of subjects) {
    console.log(
      `  ${subject.topic.padEnd(9)} ${String(subject.votes).padStart(5)}  ` +
      `${String(subject.fixtureLikes).padStart(10)}  ${fixed(subject.mean)}   ` +
      `${fixed(subject.best)}   ${String(subject.cards).padStart(5)}  ` +
      `${String(Number.isFinite(subject.bestRank) ? subject.bestRank : '-').padStart(9)}`,
    );
  }
  console.log('');
  return { subjects, digest };
};

console.log('Broad subject: AI policy. Niche subjects: Rust/systems and baking.\n');

measure('1. fixture as-is (12 votes)', EVAL_PROFILE);

// A broad subject with real volume, still inside the budget: nothing is evicted, so this isolates
// what volume alone does to a smaller interest.
measure('2. + 28 recent AI-policy likes: exactly 40, nothing evicted', [...EVAL_PROFILE, ...broadStream(28)]);

// Control for the step above: 28 recent likes that are varied but on no subject the reader is
// scored on. If policy's own pull rises here too, the change was corpus noise, not volume.
const CRAFT_SUBJECTS = ['Letterpress', 'Type scale', 'Measure', 'Kerning', 'Baseline grid', 'Night train', 'Sleeper car'];
const CRAFT_ACTIONS = ['returns to the workshop', 'sets the page rhythm', 'tightens the column', 'pairs two faces', 'reopens a timetable', 'crosses the Alps'];
const craftStream: SemanticVoteExample[] = Array.from({ length: 28 }, (_unused, index) => ({
  id: `craft_${index}`,
  vote: 'like',
  title: `${CRAFT_SUBJECTS[index % CRAFT_SUBJECTS.length]} ${CRAFT_ACTIONS[index % CRAFT_ACTIONS.length]}`,
  text: `${CRAFT_ACTIONS[index % CRAFT_ACTIONS.length]} ${CRAFT_SUBJECTS[index % CRAFT_SUBJECTS.length]} typography layout printing timetable carriage`,
  timestamp: EVAL_NOW - (2 + index * 1.6) * 60 * 60 * 1000,
  folder: 'Design',
}));
measure('2b. control: + 28 recent off-topic likes, nothing evicted', [...EVAL_PROFILE, ...craftStream]);

// Past the budget: the oldest niche votes fall off the back of the window.
measure('3. + 30 recent AI-policy likes: 42 before the cap, oldest 2 dropped', [...EVAL_PROFILE, ...broadStream(30)]);

// The same 42 votes without a cap, to attribute any change to the budget rather than to volume.
measure('3b. same 42 votes, no cap (counterfactual)', [...EVAL_PROFILE, ...broadStream(30)], false);

// 31 broad votes is 43 entries before the cap, so the three oldest votes — all of them the baking
// subject's — fall out at once. The oldest subject disappears whole, not gradually.
measure('3c. + 31 recent AI-policy likes: the oldest subject loses its last vote', [...EVAL_PROFILE, ...broadStream(31)]);

// A long-running reader: the broad subject is today's news, the niche subjects are months old.
const agedProfile = ageProfile({
  l1: 5, l2: 12, l3: 30,        // policy, still recent
  l4: 130, l5: 145, l6: 160,    // rust, a season ago
  l7: 210, l8: 235, l9: 260,    // baking, last winter
  d1: 2, d2: 6, d3: 11,         // the dislikes stay recent
});
measure('4. long-running reader: niche votes months old, 40 recent AI-policy likes', [...agedProfile, ...broadStream(40)]);
measure('4b. same reader, no cap (counterfactual)', [...agedProfile, ...broadStream(40)], false);

// The symmetric case: spend the whole budget on the small subjects instead, with the same varied
// wording the broad stream uses — a stream of identical texts is not a fair comparison, because
// repetition inflates document frequency and dilutes the subject's own term weights.
const RUST_SUBJECTS = ['Borrow checker', 'Ownership model', 'Lifetime elision', 'Trait bounds', 'Async executor', 'Compiler team'];
const RUST_ACTIONS = ['catch aliasing bugs', 'force explicit borrows', 'removes unsafe blocks', 'clarifies lifetimes', 'splits mutable borrows', 'tightens trait bounds'];
const RUST_OBJECTS = ['in production Rust', 'during a rewrite', 'for parser code', 'across a large codebase', 'in the memory model', 'under the new edition'];
const BAKE_SUBJECTS = ['Starter', 'Levain', 'Dough', 'Crumb', 'Loaf', 'Oven'];
const BAKE_ACTIONS = ['holds its rise', 'ferments faster', 'sours slowly', 'develops gluten', 'traps steam', 'bakes hotter'];
const BAKE_OBJECTS = ['in a hot oven', 'at high hydration', 'with wholemeal flour', 'after a long proof', 'on a stone', 'through the fold'];

const nicheStream: SemanticVoteExample[] = Array.from({ length: 40 }, (_unused, index) => {
  const rust = index % 2 === 0;
  const subjects = rust ? RUST_SUBJECTS : BAKE_SUBJECTS;
  const actions = rust ? RUST_ACTIONS : BAKE_ACTIONS;
  const objects = rust ? RUST_OBJECTS : BAKE_OBJECTS;
  const title = `${subjects[index % subjects.length]} ${actions[Math.floor(index / 2) % actions.length]}`;
  return {
    id: `niche_${index}`,
    vote: 'like',
    title,
    text: `${title} ${objects[index % objects.length]} ${rust ? 'rust ownership memory safety compiler' : 'sourdough hydration flour fermentation'}`,
    timestamp: EVAL_NOW - (2 + index * 1.6) * 60 * 60 * 1000,
    folder: rust ? 'Systems' : 'Baking',
  };
});
measure('5. the mirror image: 40 recent likes split between rust and baking', [...EVAL_PROFILE, ...nicheStream]);

// The other half of the budget rule: the server fills only what explicit votes leave with implicit
// finished-read likes, so they cannot evict a vote — but they do decide who wins the leftover
// slots. Assemble the set the server would actually use rather than trusting the ordering.
// A reader who finishes what they are served from the broad subject, as a heavy reader of one
// subject does: every AI-policy story in today's pool was read to the end.
const readingStats: Record<string, { finished: boolean; lastRead: number }> = {};
EVAL_POOL.filter(item => candidateTopic(item) === 'policy')
  .forEach((item, index) => {
    readingStats[item.id] = { finished: true, lastRead: EVAL_NOW - index * 60 * 1000 };
  });
const poolById = new Map(EVAL_POOL.map(item => [item.id, item]));

const serverExamples = (explicit: SemanticVoteExample[]): SemanticVoteExample[] => {
  const examples = [...explicit];
  if (examples.length < CAP) {
    const knownIds = new Set(examples.map(entry => entry.id));
    examples.push(...finishedLikeVotes(readingStats, poolById, knownIds, CAP - examples.length, EVAL_NOW));
  }
  return examples;
};

const sparseReader = serverExamples(EVAL_PROFILE);
const byTopic = (entries: SemanticVoteExample[]) => TOPICS
  .map(topic => `${topic} ${entries.filter(entry => voteTopic(entry) === topic).length}`)
  .join(', ');
console.log('6. the server assembles the same 40-slot budget: explicit votes first, finished reads fill the rest');
console.log(`  fixture reader: ${sparseReader.length} examples (${byTopic(sparseReader)})`);
const satiated = serverExamples([...EVAL_PROFILE, ...broadStream(28)]);
console.log(`  reader already at 40 explicit votes: ${satiated.length} examples (${byTopic(satiated)})\n`);

// The server drops actioned pieces before scoring, so the stories the reader finished are not in
// the pool the implicit likes are matched against — otherwise every finished piece matches itself
// at 1.0 and the measurement is meaningless. That also means the broad subject has nothing left to
// score in this pool (its stories were read), which is why its row reads '--' below.
const actionedPool = EVAL_POOL.filter(item => !readingStats[item.id]);
measure(
  '6b. same reader plus finished AI-policy reads: implicit likes use spare slots, not votes',
  sparseReader,
  false,
  actionedPool,
);
