// Digest ranking: the provider-free semantic engine, the freshness/exposure penalties and
// the deterministic selector. No Express and no network calls, so every weight below is
// directly testable.

import { sourceLabel } from './sourceLabels';
import { WHY_RESEMBLANCE_SCORE } from './whyDetail';

export interface SemanticVoteExample {
  id: string;
  vote: 'like' | 'dislike';
  title: string;
  text: string;
  timestamp: number;
  source?: string;
  folder?: string;
}

export interface SemanticDocument {
  title?: string;
  folder?: string;
  categories?: string[];
  summary?: string;
  fullText?: string;
}

// A candidate is a document with an identity; the composer only needs the document part.
export interface SemanticCandidate extends SemanticDocument {
  id: string;
  source?: string;
}

const SEMANTIC_STOPWORDS = new Set(
  (`a about above after again against all also although am an and any are as at be because been before being below
   between both but by can could did do does doing down during each either few first for from further had has have
   having he her here hers herself him himself his how i if in into is it its itself just like made make many may me
   might more most much must my myself new no nor not now of off often on once one only or other our ours ourselves
   out over own same she should since so some such than that the their theirs them themselves then there these they
   this those through thus to too under until up upon very was we were what when where whether which while who whom
   why will with within without would you your yours yourself yourselves`).split(/\s+/)
);

// Tokens keep two-letter terms (AI, ML, US, VC), technical forms (C++, C#, .NET, GPT-4, 3.5)
// and every Unicode script: a reader whose interests never became tokens was never being
// learned from at all. Scripts written without spaces emit character bigrams, the smallest
// unit that still carries meaning.
const TOKEN_PATTERN = /(?<![\p{L}\p{N}])\.?[\p{L}\p{N}](?:[\p{L}\p{N}+#'’.-]*[\p{L}\p{N}+#])?/gu;
const SPACELESS_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

// "business", "analysis", "chaos" and "status" are not plurals, and technical forms keep
// their shape.
const trimPlural = (token: string): string => {
  if (token.length <= 4 || !token.endsWith('s')) return token;
  if (/(?:ss|us|is|os)$/.test(token) || /[#'’+.-]/.test(token)) return token;
  return token.slice(0, -1);
};

export const semanticTokens = (text: string): string[] => {
  const stripped = (text || '').replace(/<[^>]*>/g, ' ');
  const raw = stripped.match(TOKEN_PATTERN) || [];
  const tokens: string[] = [];
  for (const rawToken of raw) {
    const token = rawToken.toLowerCase().replace(/’/g, "'");
    const characters = [...token];
    if (characters.length < 2) continue;
    if (SPACELESS_SCRIPT.test(token)) {
      for (let index = 0; index < characters.length - 1; index += 1) {
        tokens.push(`${characters[index]}${characters[index + 1]}`);
      }
      continue;
    }
    if (SEMANTIC_STOPWORDS.has(token)) continue;
    const stemmed = trimPlural(token);
    // A stem that collapses into a stopword ("news" -> "new") is refused.
    tokens.push(SEMANTIC_STOPWORDS.has(stemmed) ? token : stemmed);
  }
  return tokens;
};

export const semanticTermCounts = (text: string): Map<string, number> => {
  const tokens = semanticTokens(text);
  const counts = new Map<string, number>();
  const bump = (term: string, amount: number) => {
    if (!term) return;
    counts.set(term, (counts.get(term) || 0) + amount);
  };
  tokens.forEach((token, index) => {
    bump(token, 1);
    const next = tokens[index + 1];
    if (next) bump(`${token}_${next}`, 0.5);
  });
  return counts;
};

const SEMANTIC_BODY_CHARS = 1800;

// A headline carries more meaning per word than a body paragraph, so its terms are counted
// deliberately more. It is still one composed text: emphasis is an argument to the composer,
// never a second version of the document.
export const SEMANTIC_TITLE_WEIGHT = 3;

export interface ComposeSemanticOptions {
  titleEmphasis?: number;
}

// One canonical description of an article, used by the local engine, the vote recorder and the
// provider embeddings alike. Repetition is how term counts are weighted, so it lives here and
// nowhere else.
export const composeSemanticText = (
  document: SemanticDocument,
  options: ComposeSemanticOptions = {},
): string => {
  const emphasis = Math.max(1, Math.min(4, Math.round(options.titleEmphasis ?? 1)));
  const fields = [
    // Normalised once, with every other field, by the map below.
    Array.from({ length: emphasis }, () => String(document.title || '')).join(' '),
    document.folder,
    Array.isArray(document.categories) ? document.categories.join('. ') : '',
    document.summary,
    String(document.fullText || '').slice(0, SEMANTIC_BODY_CHARS),
  ];
  return fields
    .map(field => String(field || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
};

// A vote stores the article body beside the title, so both describe the same document.
export const composeVoteText = (
  example: SemanticVoteExample,
  options: ComposeSemanticOptions = {},
): string => composeSemanticText(
  { title: example.title, folder: example.folder, fullText: example.text },
  options,
);

// Vectors are built from term counts, so one pass over the text serves every candidate and vote.
const vectorsFromCounts = (counts: Array<Map<string, number>>): Array<Map<string, number>> => {
  const documentFrequency = new Map<string, number>();
  counts.forEach(terms => {
    terms.forEach((_value, term) => {
      documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
    });
  });
  const total = Math.max(1, counts.length);

  return counts.map(terms => {
    const vector = new Map<string, number>();
    let magnitude = 0;
    terms.forEach((value, term) => {
      const frequency = documentFrequency.get(term) || 1;
      const weight = value * Math.log(1 + total / frequency);
      if (weight <= 0) return;
      vector.set(term, weight);
      magnitude += weight * weight;
    });
    const norm = Math.sqrt(magnitude);
    if (norm > 0) {
      vector.forEach((value, term) => vector.set(term, value / norm));
    }
    return vector;
  });
};

export const buildSemanticVectors = (documents: string[]): Array<Map<string, number>> =>
  vectorsFromCounts(documents.map(semanticTermCounts));

export const sparseCosine = (left: Map<string, number>, right: Map<string, number>): number => {
  if (left.size === 0 || right.size === 0) return 0;
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];
  let dot = 0;
  small.forEach((value, term) => {
    const other = large.get(term);
    if (other) dot += value * other;
  });
  return dot;
};

export const SPARSE_FEEDBACK_HALF_LIFE_MS = 60 * 24 * 60 * 60 * 1000;
export const DENSE_FEEDBACK_HALF_LIFE_MS = 90 * 24 * 60 * 60 * 1000;

// Decay runs from the clock, not from the newest vote in a class, so a profile that stops
// growing slowly loses its pull. The floor keeps a dormant reader's taste from vanishing.
export const SEMANTIC_DECAY_FLOOR = 0.15;
export const feedbackDecay = (ageMs: number, halfLifeMs: number): number =>
  Math.max(SEMANTIC_DECAY_FLOOR, Math.pow(0.5, Math.max(0, ageMs) / halfLifeMs));

// One continuous scale for both engines: -1 (all dislike) to 1 (all like).
const clampSemanticScore = (value: number): number =>
  Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));

// A headline is a promise; the body is the article. Cosine similarity divides length out, so a
// bare headline can outscore the very same story once its body is attached — the body dilutes
// the vector and the headline does not. Discount each match by how much article stands behind it:
// a stub keeps the floor of its score, a headline plus a paragraph keeps all of it.
//
// Measured against the pairs, a bare headline has 0 words behind it and each full twin 44-49, so
// the factor runs from the floor to full. Any floor up to 0.75 orders all three pairs correctly at
// this pivot, and 0.8 does not; 0.75 is the top of that range, and 50 words is a paragraph.
//
// The floor also decides whether a perfect match on a bare headline can lose to a weaker match
// with a body. At 0.6 it did: 72 points for the perfect headline against 78 for a half match plus
// the readability bonus. At 0.75 the same pair is 90 against 78, and the weak match only wins from
// above 0.6 similarity, where it is no longer weak.
export const SEMANTIC_SUBSTANCE_FLOOR = 0.75;
export const SUBSTANCE_PARAGRAPH_WORDS = 50;

// How much article stands behind the headline, from 0 for a bare headline to 1 for a paragraph or
// more. One measure in one unit, used both to discount a match the evidence cannot support and to
// weigh what the reader can actually read.
export const substanceShare = (item: { summary?: string; fullText?: string }): number => {
  const words = `${item?.summary || ''} ${item?.fullText || ''}`.match(/\S+/g)?.length || 0;
  return Math.min(1, words / SUBSTANCE_PARAGRAPH_WORDS);
};

export const substanceFactor = (share: number): number =>
  SEMANTIC_SUBSTANCE_FLOOR + (1 - SEMANTIC_SUBSTANCE_FLOOR) * Math.max(0, Math.min(1, share));

// The example behind one side of a score, kept so the reader can be shown the evidence and not
// only the sentence it produced: which piece matched, how close the two documents actually are,
// and how much the vote's age had already taken off that closeness.
export interface SemanticMatch {
  id: string;
  title: string;
  source?: string;
  // Raw cosine between the two documents, before the vote's age is applied.
  similarity: number;
  // Similarity after decay: the number the score was built from.
  weight: number;
  ageMs: number;
}

export interface SemanticMatchDetail {
  positive: number;
  negative: number;
  matched?: SemanticMatch;
  avoided?: SemanticMatch;
}

// The same comparison localSemanticScores makes, keeping the example that won on each side. The
// table is keyed by candidate id, so a caller that wants both the score and its evidence builds
// this once and hands it to localSemanticScores instead of measuring the corpus twice.
//
// An example with no term in common says nothing about a candidate, so it is not kept as a
// match: a named piece behind a zero-similarity pick would be a false confession.
export const localSemanticMatches = (
  feedback: SemanticVoteExample[],
  candidates: SemanticCandidate[],
  nowMs: number = Date.now(),
): Map<string, SemanticMatchDetail> => {
  const details = new Map<string, SemanticMatchDetail>();
  if (feedback.length === 0 || candidates.length === 0) return details;

  const candidateTexts = candidates.map(item =>
    composeSemanticText(item, { titleEmphasis: SEMANTIC_TITLE_WEIGHT })
  );
  const feedbackTexts = feedback.map(entry =>
    composeVoteText(entry, { titleEmphasis: SEMANTIC_TITLE_WEIGHT })
  );
  const counts = [...candidateTexts, ...feedbackTexts].map(semanticTermCounts);
  const vectors = vectorsFromCounts(counts);
  const feedbackVectors = vectors.slice(candidates.length);
  const usableFeedback = feedback
    .map((example, index) => ({ example, vector: feedbackVectors[index] }))
    .filter((entry): entry is { example: SemanticVoteExample; vector: Map<string, number> } => Boolean(entry.vector?.size));
  const positiveExamples = usableFeedback.filter(entry => entry.example.vote === 'like');
  const negativeExamples = usableFeedback.filter(entry => entry.example.vote === 'dislike');
  if (positiveExamples.length === 0 && negativeExamples.length === 0) return details;

  const bestMatch = (
    candidateVector: Map<string, number>,
    examples: typeof usableFeedback,
  ): SemanticMatch | undefined => {
    let best: SemanticMatch | undefined;
    examples.forEach(({ example, vector }) => {
      const similarity = sparseCosine(candidateVector, vector);
      if (similarity <= 0) return;
      const timestamp = Number.isFinite(example.timestamp) ? example.timestamp : nowMs;
      const ageMs = Math.max(0, nowMs - timestamp);
      const weight = similarity * feedbackDecay(ageMs, SPARSE_FEEDBACK_HALF_LIFE_MS);
      // Ties keep the earlier example, as the maximum the old reduce took did.
      if (best && weight <= best.weight) return;
      best = {
        id: String(example.id || ''),
        title: String(example.title || '').slice(0, 160),
        source: example.source ? String(example.source).slice(0, 120) : undefined,
        similarity,
        weight,
        ageMs,
      };
    });
    return best;
  };

  vectors.slice(0, candidates.length).forEach((vector, index) => {
    const candidate = candidates[index];
    if (!candidate || !candidate.id) return;
    const matched = bestMatch(vector, positiveExamples);
    const avoided = bestMatch(vector, negativeExamples);
    details.set(candidate.id, {
      positive: matched?.weight || 0,
      negative: avoided?.weight || 0,
      matched,
      avoided,
    });
  });

  return details;
};

export const localSemanticScores = (
  feedback: SemanticVoteExample[],
  candidates: SemanticCandidate[],
  nowMs: number = Date.now(),
  details?: Map<string, SemanticMatchDetail>,
): Map<string, number> => {
  const scores = new Map<string, number>();
  const table = details ?? localSemanticMatches(feedback, candidates, nowMs);
  // No conditional halving: an unrelated dislike must not rescale every liked topic. How much
  // article stands behind the match is applied once, when the weights are added up.
  table.forEach((detail, id) => {
    const score = clampSemanticScore(detail.positive - detail.negative);
    if (Number.isFinite(score)) scores.set(id, score);
  });
  return scores;
};

export interface FinishedReadingEntry {
  finished?: boolean;
  lastRead?: number;
}

// A finished article is the strongest vote there is: reading to the end says more than a thumb
// ever could, so finished reads become implicit likes and the engine learns their shape even when
// the reader never voted. `knownIds` keeps an explicit vote from doubling up, the likes share the
// same example budget as everything else, and each one counts from when it was read, so an old
// favourite fades like any other vote.
export const finishedLikeVotes = (
  readingStats: Record<string, FinishedReadingEntry> | null | undefined,
  poolById: Map<string, { id?: string; title?: unknown; summary?: unknown; fullText?: unknown; source?: unknown; folder?: unknown }>,
  knownIds: Set<string>,
  cap: number,
  nowMs: number = Date.now(),
): SemanticVoteExample[] => {
  if (!readingStats || cap <= 0) return [];
  const votes: SemanticVoteExample[] = [];
  const finished = Object.entries(readingStats)
    .filter(([, stats]) => stats !== null && typeof stats === 'object' && stats.finished === true)
    .sort(([, a], [, b]) => Number(b.lastRead || 0) - Number(a.lastRead || 0));
  for (const [id, stats] of finished) {
    if (votes.length >= cap || knownIds.has(id)) continue;
    const item = poolById.get(id);
    const title = typeof item?.title === 'string' ? item.title : '';
    if (!title) continue;
    const summary = typeof item?.summary === 'string' ? item.summary : '';
    const fullText = typeof item?.fullText === 'string' ? item.fullText : '';
    const lastRead = Number(stats.lastRead);
    votes.push({
      id,
      vote: 'like',
      title: title.slice(0, 300),
      text: `${summary}\n${fullText}`.trim().slice(0, 3000),
      timestamp: lastRead > 0 ? lastRead : nowMs,
      source: typeof item?.source === 'string' ? item.source.slice(0, 120) : undefined,
      folder: typeof item?.folder === 'string' ? item.folder.slice(0, 120) : undefined,
    });
  }
  return votes;
};

// Recency from the feed's own publication date, falling back to a neutral value.
//
// The edition only draws on the last day of publishing, so its clock is hours, not days. A
// five-day constant made every candidate in that day look equally new: a piece published at
// midnight and one published an hour ago differed by a couple of points, which a topic match or
// the tie-breaker could erase. Twelve hours keeps this morning's stories ahead of last night's.
const RECENCY_HALF_LIFE_HOURS = 12;

// A date ahead of the clock is not evidence of freshness. Minutes of clock drift are ordinary, and
// a feed in a timezone a couple of hours ahead can legitimately name a story published "now"; past
// that it is a broken date, and a broken date is no date at all. Clamping it to zero used to make
// a story dated 700 days ahead the freshest thing in every edition, where nothing could ever age
// it out.
const FUTURE_CLOCK_TOLERANCE_MS = 2 * 60 * 60 * 1000;

export const recencyWeight = (item: { publishedAtMs?: number }, nowMs: number = Date.now()): number => {
  const published = Number(item?.publishedAtMs);
  if (!Number.isFinite(published) || published <= 0) return 0.45;
  if (published - nowMs > FUTURE_CLOCK_TOLERANCE_MS) return 0.45;
  const ageHours = Math.max(0, (nowMs - published) / (60 * 60 * 1000));
  return Math.pow(0.5, ageHours / RECENCY_HALF_LIFE_HOURS);
};

// How fresh an article is, in words, for the editorial "why" line.
export const recencyPhrase = (item: { publishedAtMs?: number }, nowMs: number = Date.now()): string => {
  const published = Number(item?.publishedAtMs);
  if (!Number.isFinite(published) || published <= 0) return '';
  if (published - nowMs > FUTURE_CLOCK_TOLERANCE_MS) return '';
  const ageHours = Math.max(0, (nowMs - published) / (60 * 60 * 1000));
  if (ageHours <= 24) return 'today';
  if (ageHours <= 96) return 'this week';
  if (ageHours <= 24 * 21) return 'this month';
  return '';
};

// The bands are cut in thirds from the edition's own best match, not from fixed numbers on the
// engine's -1..1 scale. A weak digest still deserves to hear that its best card is its closest
// match, and a strong one should stop calling its middle third one; a single fixed line got both
// wrong, because what counts as close depends on what that edition found. Nothing under the
// resemblance floor is called a match at all, which is the same floor the reader's sheet uses.
const TOP_THIRD_SHARE = 2 / 3;
const MIDDLE_THIRD_SHARE = 1 / 3;

export type WhyBand = 'close' | 'shape' | '';

export const whyBand = (semanticScore: number, editionBestScore: number): WhyBand => {
  const score = Number(semanticScore);
  const best = Number(editionBestScore);
  if (!Number.isFinite(score) || score <= WHY_RESEMBLANCE_SCORE) return '';
  if (!Number.isFinite(best) || best <= 0) return '';
  const share = score / best;
  if (share >= TOP_THIRD_SHARE) return 'close';
  if (share >= MIDDLE_THIRD_SHARE) return 'shape';
  return '';
};

// What a note is made of. A large card shows its note only when the note says something the card
// does not already print: `new` names the source and the shelf, which the card says above its own
// headline, so that one stays in the reader rather than repeating itself on the front page.
export type WhyKind = 'liked' | 'interest' | 'close' | 'shape' | 'new' | 'model';

export interface WhyReason {
  kind: WhyKind;
  text: string;
}

// A distinct, specific "why" per card: reason first, then a rotating phrasing so a digest
// drawn from one dominant feed does not repeat the same sentence on every card.
export const whyReason = (
  item: any,
  index: number,
  context: {
    liked: boolean;
    interest?: string;
    semanticScore: number;
    // The strongest similarity in the edition this card belongs to. Without it a card is measured
    // against itself, which is what a lone card or a direct test call wants.
    editionBestScore?: number;
  },
  nowMs: number = Date.now(),
): WhyReason => {
  const source = String(item.source || 'your feeds').trim();
  // The card names the source the way the reader's own list does: by the category they filed it
  // under, and by its folder only when it carries none. A feed with no folder at all keeps the
  // phrasing that does not mention one.
  const label = String(item.folder || '').trim() ? sourceLabel(item.folder, item.categories) : '';
  const ageLabel = recencyPhrase(item, nowMs);

  if (context.liked) {
    return { kind: 'liked', text: `Selected for your reading interest in ${label || source}.` };
  }
  if (context.interest) {
    return { kind: 'interest', text: `Selected because you asked for more of ${context.interest}.` };
  }
  const band = whyBand(context.semanticScore, context.editionBestScore ?? context.semanticScore);
  if (band === 'close') {
    return { kind: 'close', text: 'A close match to the pieces you have been upvoting.' };
  }
  if (band === 'shape') {
    return { kind: 'shape', text: 'Shares the shape of articles you liked lately.' };
  }

  const variants = label
    ? [
        `New ${ageLabel || 'recently'} from ${source} · ${label}.`,
        `${label} from ${source}, not yet on your shelf.`,
        `From ${source}, filed under ${label} — new to you.`,
        `${source} on ${label} — a fresh corner of your library.`,
      ]
    : [
        `New ${ageLabel || 'recently'} from ${source}.`,
        `From ${source}, not yet on your shelf.`,
        `Fresh from ${source}, outside your last edition.`,
        `${source} — new to this edition.`,
      ];

  return { kind: 'new', text: variants[index % variants.length] };
};

// Stable per-seed tie-breaker so a refresh reshuffles ties without shuffling mid-read.
export const stableJitter = (seed: string, id: string): number => {
  let hash = 2166136261;
  const input = `${seed}|${id}`;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 1000) / 1000;
};

// One event, one story. Four newsrooms report the same event within hours of each other, and
// without this the reader sees it four times and the edition spends four of its eight slots on
// one thing. The headline-weighted vectors the semantic engine already builds are reused here,
// so a report reworded by another outlet still lands close to its twin.
//
// Threshold calibrated on worked pairs of real headlines rather than guessed. An event the two
// outlets word almost the same scores 0.66; unrelated stories land between 0.00 and 0.07. A
// heavy rewrite of one event — "Nvidia chief tells Congress he did not share secrets" against
// "Nvidia boss denies passing sensitive information" — scores only 0.12 to 0.30 and therefore
// stays below the line. That is the conservative side on purpose: one event merged wrongly hides
// a real second story, while one duplicate left standing is only a repeated card.
export const STORY_MATCH_THRESHOLD = 0.5;

// Hours, not days: a story the outlets are both covering now, not a follow-up next week.
export const STORY_ANGLE_MAX_AGE_MS = 36 * 60 * 60 * 1000;

// Words a headline opens with that name nobody: grammar ("The"), a newsroom's label ("Breaking",
// "Analysis", "Exclusive:"), a date, or a question. They are skipped when looking for the subject,
// because the name is what comes after them.
const HEADLINE_LABEL_WORDS = new Set([
  'the', 'a', 'an', 'and', 'but', 'or', 'nor', 'so', 'yet', 'for', 'as', 'after', 'before', 'over',
  'under', 'with', 'without', 'from', 'by', 'in', 'on', 'at', 'to', 'of', 'about', 'into', 'is',
  'are', 'was', 'were', 'has', 'have', 'had', 'will', 'would', 'can', 'could', 'should', 'may',
  'might', 'must', 'not', 'no', 'it', 'its', 'this', 'that', 'these', 'those', 'he', 'she', 'they',
  'we', 'you', 'who', 'what', 'when', 'where', 'why', 'how', 'here', 'there', 'now', 'then',
  'today', 'yesterday', 'tomorrow', 'breaking', 'exclusive', 'update', 'updated', 'live',
  'analysis', 'opinion', 'video', 'watch', 'listen', 'explainer', 'factbox', 'interview', 'report',
  'reports', 'review', 'recap', 'photos', 'news', 'latest', 'new', 'top', 'first', 'inside',
]);

// Who a headline is about, as the first name it leads with: "Nvidia beats…" is Nvidia's quarter,
// and "Breaking: Nvidia beats…" is the same quarter behind a label. A headline that opens on a
// bare word ("Shares slip after…") names nobody, and says so with an empty answer rather than a
// guess, so the words alone still decide whether it belongs to another report.
const headlineSubject = (title: string): string => {
  const words = String(title || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’.&-]*/gu) || [];
  for (const word of words) {
    const bare = word.replace(/[.'’&-]+$/, '');
    if (!bare || HEADLINE_LABEL_WORDS.has(bare.toLowerCase())) continue;
    return /^\p{Lu}/u.test(bare) ? bare.toLowerCase() : '';
  }
  return '';
};

// Two reports of two different companies are two stories however alike the sentences are. "Nvidia
// beats earnings expectations as AI chip demand surges" and the same sentence with AMD at the
// front share every word but the subject, and score well above the match line; the reader who
// wants Nvidia's numbers does not want AMD's report as a footnote under that card. A shared
// subject, or no subject on one side, leaves the decision to the words and the threshold, so a
// wire story reworded by a second outlet still folds away.
export const sameHeadlineSubject = (left: string, right: string): boolean => {
  const leftSubject = headlineSubject(left);
  const rightSubject = headlineSubject(right);
  return !leftSubject || !rightSubject || leftSubject === rightSubject;
};

export interface StoryCluster {
  lead: any;
  angles: any[];
}

const outletKey = (item: any): string => String(item?.source || '').trim().toLowerCase();

// Two reports are the same story when they carry the same event from different outlets inside
// the window. An article without a headline gives nothing to compare, so it stays its own story
// rather than being folded into an unrelated one; the same goes for an unnamed outlet.
export const clusterStories = (
  items: any[],
  options: { nowMs?: number; threshold?: number; maxAgeMs?: number } = {},
): StoryCluster[] => {
  const threshold = options.threshold ?? STORY_MATCH_THRESHOLD;
  const maxAgeMs = options.maxAgeMs ?? STORY_ANGLE_MAX_AGE_MS;
  const candidates = (items || []).filter(item => item && item.id);
  const texts = candidates.map(item =>
    composeSemanticText(item, { titleEmphasis: SEMANTIC_TITLE_WEIGHT })
  );
  const vectors = buildSemanticVectors(texts);

  // A cluster is its lead plus the reports already folded into it. Each one also remembers the
  // highest weight it has seen for each term, and those terms are indexed back to the clusters
  // that hold them. Two reports can only reach the match threshold through a term they share, so
  // a candidate is measured against a short list instead of every cluster built so far — which,
  // on a wide fetch, is the difference between a digest and several seconds of comparison.
  interface Cluster {
    lead: any;
    outlet: string;
    leadTime: number;
    memberVectors: Array<Map<string, number>>;
    angles: any[];
    termMax: Map<string, number>;
  }
  const clusters: Cluster[] = [];
  const termIndex = new Map<string, number[]>();
  // Scratch for one candidate at a time: the clusters it shares a term with, and the best score
  // each of them could still reach.
  const touchedAt = new Int32Array(candidates.length).fill(-1);
  const ceiling = new Float64Array(candidates.length);
  const touched: number[] = [];

  // One index entry per term and cluster: the first member to bring a term in lists the cluster
  // once, and any later member raises that term's best weight without listing it again.
  const indexTerms = (owner: number, vector: Map<string, number>) => {
    const cluster = clusters[owner];
    for (const [term, weight] of vector) {
      const seen = cluster.termMax.get(term);
      if (seen !== undefined) {
        if (weight > seen) cluster.termMax.set(term, weight);
        continue;
      }
      cluster.termMax.set(term, weight);
      let owners = termIndex.get(term);
      if (!owners) {
        owners = [];
        termIndex.set(term, owners);
      }
      owners.push(owner);
    }
  };

  candidates.forEach((item, position) => {
    const vector = vectors[position];
    const headline = String(item.title || '').trim();
    const outlet = outletKey(item);
    const itemTime = Number(item.publishedAtMs);
    if (headline && outlet) {
      touched.length = 0;
      // Every weight is non-negative, so the best a cluster can score against this report is the
      // sum over shared terms of this report's weight times the cluster's best weight for that
      // term. Accumulating it while gathering costs one lookup per shared term and rules out most
      // clusters without ever comparing a member.
      for (const [term, weight] of vector) {
        const owners = termIndex.get(term);
        if (!owners) continue;
        for (const owner of owners) {
          if (touchedAt[owner] !== position) {
            touchedAt[owner] = position;
            ceiling[owner] = 0;
            touched.push(owner);
          }
          ceiling[owner] += weight * (clusters[owner].termMax.get(term) || 0);
        }
      }
      // Creation order decides who claims a report, so the narrowed set is walked in that order.
      touched.sort((left, right) => left - right);
      for (const owner of touched) {
        if (ceiling[owner] < threshold) continue;
        const cluster = clusters[owner];
        if (!cluster.outlet || cluster.outlet === outlet) continue;
        if (Number.isFinite(cluster.leadTime) && Number.isFinite(itemTime) && Math.abs(cluster.leadTime - itemTime) > maxAgeMs) continue;
        // A different subject is a different story, whatever the rest of the sentence says.
        if (!sameHeadlineSubject(headline, String(cluster.lead.title || ''))) continue;
        // One member over the line settles the match; the rest cannot raise the answer or change
        // which cluster the report joins.
        let similarity = 0;
        for (const member of cluster.memberVectors) {
          similarity = Math.max(similarity, sparseCosine(vector, member));
          if (similarity >= threshold) break;
        }
        if (similarity < threshold) continue;
        cluster.angles.push(item);
        cluster.memberVectors.push(vector);
        indexTerms(owner, vector);
        return;
      }
    }
    clusters.push({
      lead: item,
      outlet,
      leadTime: itemTime,
      memberVectors: [vector],
      angles: [],
      termMax: new Map(),
    });
    indexTerms(clusters.length - 1, vector);
  });

  return clusters.map(cluster => ({ lead: cluster.lead, angles: cluster.angles }));
};

// How many of an edition's places one shelf may take. The edition is divided between the shelves the
// reader follows, so a reader who votes heavily on one subject does not lose another subject's last
// card. A reader with one subject gets a cap as wide as the edition — the rule exists to stop one
// subject crowding the others out, never to dilute a reader who reads one thing. Two is the floor,
// the same one the per-feed cap uses, so a reader who follows more shelves than the edition has
// places still has room for a second card from a favourite.
export const maxPerFolderFor = (itemCount: number, followedFolders: number): number => {
  const share = Math.ceil(Math.max(1, itemCount) / Math.max(1, followedFolders));
  return Math.max(2, share);
};

// Greedy selection that avoids one prolific feed, or one shelf, taking over the whole digest.
export const selectDiverse = (
  ranked: any[],
  count: number,
  maxPerSource: number,
  priority: any[] = [],
  maxPerFolder?: number,
): any[] => {
  if (count <= 0) return [];
  const chosen: any[] = [];
  const usedIds = new Set<string>();
  const perSource = new Map<string, number>();
  const perFolder = new Map<string, number>();

  const add = (item: any, enforceCap: boolean) => {
    if (chosen.length >= count || !item || !item.id || usedIds.has(item.id)) return;
    const key = item.source || 'Unknown';
    if (enforceCap && (perSource.get(key) || 0) >= maxPerSource) return;
    const folder = String(item.folder || '');
    if (enforceCap && maxPerFolder !== undefined && folder && (perFolder.get(folder) || 0) >= maxPerFolder) return;
    usedIds.add(item.id);
    perSource.set(key, (perSource.get(key) || 0) + 1);
    if (folder) perFolder.set(folder, (perFolder.get(folder) || 0) + 1);
    chosen.push(item);
  };

  priority.forEach(item => add(item, true));
  ranked.forEach(item => add(item, true));
  if (chosen.length < count) ranked.forEach(item => add(item, false));
  return chosen.slice(0, count);
};

// Letters and digits of any script survive; punctuation becomes a space. Keeping only Latin ones
// turned a chip written in Chinese, Arabic or Cyrillic into an empty needle, so it looked active
// in Settings and matched nothing at all.
export const normalizeInterestLabel = (value: string): string =>
  String(value || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}&+]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Chinese, Japanese and Thai write without spaces between words, so a word boundary means
// nothing there: the chip matches where its characters run together in the text. Every script
// that does use spaces keeps the whole-word rule.
const UNSPACED_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

// Declared interests match whole-word and case-insensitively; category labels are checked
// exactly first, so a chip named "Art" never fires on "artificial".
export const matchesInterest = (item: any, label: string): boolean => {
  const needle = normalizeInterestLabel(label);
  if (!needle) return false;
  if (Array.isArray(item.categories) && item.categories.some((category: unknown) => normalizeInterestLabel(String(category || '')) === needle)) return true;
  const haystack = normalizeInterestLabel(`${item.title || ''} ${item.summary || ''}`);
  if (UNSPACED_SCRIPT.test(needle)) return haystack.includes(needle);
  return ` ${haystack} `.includes(` ${needle} `);
};

// Freshness: a piece the browser already showed is pushed down, hardest right after it ran.
export const EXPOSURE_TIERS: Array<{ underHours: number; penalty: number }> = [
  { underHours: 18, penalty: 65 },
  { underHours: 72, penalty: 28 },
  { underHours: 336, penalty: 8 },
];

// The ladder is read from the table above, so moving a step is one edit rather than two that can
// drift apart: the function used to carry its own copy of these hours and weights.
const exposurePenaltyFor = (ageHours: number): number => {
  const tier = EXPOSURE_TIERS.find(step => ageHours < step.underHours);
  return tier ? tier.penalty : 0;
};

export const buildExposurePenalty = (
  recentlyShown: Array<{ id: string; shownAt: number }>,
  nowMs: number = Date.now(),
): Map<string, number> => {
  const exposurePenalty = new Map<string, number>();
  recentlyShown.forEach(entry => {
    const ageHours = Math.max(0, (nowMs - entry.shownAt) / (60 * 60 * 1000));
    const penalty = exposurePenaltyFor(ageHours);
    if (penalty > 0) {
      exposurePenalty.set(entry.id, Math.max(exposurePenalty.get(entry.id) || 0, penalty));
    }
  });
  return exposurePenalty;
};

// Provider embeddings are blended on top of the built-in engine, never replacing it.
export const PROVIDER_SCORE_WEIGHT = 0.65;
export const LOCAL_SCORE_WEIGHT = 0.35;

export const blendSemanticScores = (providerScore: number, localScore: number): number =>
  providerScore * PROVIDER_SCORE_WEIGHT + localScore * LOCAL_SCORE_WEIGHT;

export const cosineSimilarity = (left: number[], right: number[]): number => {
  if (left.length !== right.length || left.length === 0) return 0;
  return left.reduce((sum, value, index) => sum + value * right[index], 0);
};

// Score against individual feedback examples rather than averaging every interest into one
// vector. This preserves distinct topics while letting newer votes outweigh older ones.
export const denseFeedbackScores = (
  feedback: SemanticVoteExample[],
  feedbackEmbeddings: Array<number[] | null>,
  candidateEmbeddings: Array<number[] | null>,
  nowMs: number = Date.now(),
): number[] => {
  const scoreFor = (candidate: number[] | null): number => {
    if (!candidate) return 0;
    const bestByVote: Record<'like' | 'dislike', number> = { like: 0, dislike: 0 };
    feedback.forEach((example, index) => {
      const vector = feedbackEmbeddings[index];
      if (!vector) return;
      const timestamp = Number.isFinite(example.timestamp) ? example.timestamp : nowMs;
      const recency = feedbackDecay(nowMs - timestamp, DENSE_FEEDBACK_HALF_LIFE_MS);
      const similarity = cosineSimilarity(candidate, vector) * recency;
      bestByVote[example.vote] = Math.max(bestByVote[example.vote], similarity);
    });
    return clampSemanticScore(bestByVote.like - bestByVote.dislike);
  };

  return candidateEmbeddings.map(scoreFor);
};

// The weights that turn ranking inputs into one comparable score. Exported so the tests can
// name them instead of hard-coding magic numbers.
export const SCORE_WEIGHTS = {
  // Worth more than a stated interest (25) and any tie-break, so a story that just landed leads
  // the day it belongs to; semantic fit still outweighs it for an older piece.
  recency: 60,
  semantic: 120,
  jitter: 12,
  // Bigger than the tie-breaker's swing (12), so luck cannot float a stub above its own story, and
  // smaller than a stated interest (25), so it never outranks what the reader asked for.
  substance: 18,
  liked: 30,
  interest: 25,
  lessTopic: -40,
  finished: 8,
};

export interface ScoreOptions {
  seed: string;
  semanticScores?: Map<string, number>;
  moreIds?: string[];
  moreTopics?: string[];
  lessTopics?: string[];
  readingStats?: Record<string, { finished?: boolean }> | null;
  exposurePenalty?: Map<string, number>;
  nowMs?: number;
}

export function scoreCandidates(
  pool: any[],
  options: ScoreOptions,
): { scored: any[]; deprioritizedIds: Set<string> } {
  const semanticScores = options.semanticScores || new Map<string, number>();
  const moreIds = options.moreIds || [];
  const moreTopics = options.moreTopics || [];
  const lessTopics = options.lessTopics || [];
  const exposurePenalty = options.exposurePenalty || new Map<string, number>();
  const nowMs = options.nowMs ?? Date.now();
  const deprioritizedIds = new Set<string>();

  const scored = pool
    .map((item: any) => {
      // Both engines report pure similarity; how much article stands behind the match is applied
      // here, once, so a stub counts the same whichever engine scored it.
      const semanticScore =
        (semanticScores.get(item.id) || 0) * substanceFactor(substanceShare(item));
      const liked = moreIds.includes(item.id);
      const interestLabel = moreTopics.find((label: string) => matchesInterest(item, label)) || '';
      const lessLabel = lessTopics.find((label: string) => matchesInterest(item, label)) || '';
      const penalty = exposurePenalty.get(item.id) || 0;
      if (penalty > 0) deprioritizedIds.add(item.id);

      let score = recencyWeight(item, nowMs) * SCORE_WEIGHTS.recency
        + semanticScore * SCORE_WEIGHTS.semantic
        + substanceShare(item) * SCORE_WEIGHTS.substance
        + stableJitter(options.seed, item.id) * SCORE_WEIGHTS.jitter
        - penalty;
      if (liked) score += SCORE_WEIGHTS.liked;
      if (interestLabel) score += SCORE_WEIGHTS.interest;
      if (lessLabel) score += SCORE_WEIGHTS.lessTopic;
      if (options.readingStats && options.readingStats[item.id]?.finished) score += SCORE_WEIGHTS.finished;

      return {
        ...item,
        isOutOfBubble: false,
        _score: score,
        _semantic: semanticScore,
        _interest: interestLabel,
        _less: lessLabel,
      };
    })
    .sort((a, b) => b._score - a._score);

  return { scored, deprioritizedIds };
}

// The stories the provider embeds. It scores a fixed number of them and the pool arrives in feed
// order, so the first 80 were whichever feeds came first — not the stories the edition weighs.
// The 80 are cut from the built-in ranking's own order, so the stories it scores are the ones it
// would pick; the rest keep their built-in score.
export function providerCandidates(
  pool: any[],
  options: ScoreOptions,
  limit = 80,
): any[] {
  if (pool.length <= limit) return pool;
  return scoreCandidates(pool, options).scored.slice(0, limit);
}

// Spread the digest across sources: at least 2 per source, but never so many that one feed
// fills the edition.
export const maxPerSourceFor = (itemCount: number, distinctSources: number): number =>
  Math.max(2, Math.min(itemCount, Math.ceil(itemCount / Math.max(1, distinctSources))));

export const stretchTargetFor = (serendipityDial: number, itemCount: number): number =>
  serendipityDial >= 50
    ? Math.min(2, itemCount)
    : serendipityDial >= 20
      ? Math.min(1, itemCount)
      : 0;

export const MAX_STRETCH_AGE_MS = 45 * 24 * 60 * 60 * 1000;

// The digest is a daily edition: only pieces published in the last day are candidates. Older
// pieces stay readable in the Feeds stream, but they never crowd today's finite list.
export const DIGEST_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Undated feeds and slightly future-dated posts (timezone drift) still count; only a piece
// proven older than the window is dropped.
export const withinDigestWindow = (
  item: { publishedAtMs?: number },
  nowMs: number = Date.now(),
  maxAgeMs: number = DIGEST_MAX_AGE_MS,
): boolean => {
  const published = Number(item?.publishedAtMs);
  if (!Number.isFinite(published) || published <= 0) return true;
  return nowMs - published <= maxAgeMs;
};

export interface FreshPoolExclusions {
  previousDigestIds?: string[];
  shownIds?: string[];
  actionedIds?: string[];
}

// A refresh builds the edition from what is left after the reader's own history: saved, opened,
// voted and hidden pieces, plus anything this browser already showed. There is deliberately no
// fallback to the previous edition — an empty result means "nothing new", never "reshuffle the
// same cards into a fresh-looking list".
export function freshCandidates<T extends { id: string }>(pool: T[], exclusions: FreshPoolExclusions): T[] {
  const previousDigestIds = new Set(exclusions.previousDigestIds || []);
  const shownIds = new Set(exclusions.shownIds || []);
  const actionedIds = new Set(exclusions.actionedIds || []);
  return pool.filter(item =>
    !actionedIds.has(item.id) && !previousDigestIds.has(item.id) && !shownIds.has(item.id)
  );
}

// An ordinary build replaces the edition on screen. The cards in that edition may stay, but
// nothing the reader already dealt with, or saw in an earlier edition, may come back.
export function rebuildCandidates<T extends { id: string }>(pool: T[], exclusions: FreshPoolExclusions): T[] {
  const keepIds = new Set(exclusions.previousDigestIds || []);
  const shownIds = new Set(exclusions.shownIds || []);
  const actionedIds = new Set(exclusions.actionedIds || []);
  return pool.filter(item =>
    keepIds.has(item.id) || (!shownIds.has(item.id) && !actionedIds.has(item.id))
  );
}

export interface DigestSelectionOptions {
  itemCount: number;
  serendipityDial: number;
  maxPerSource: number;
  likedFeedback?: SemanticVoteExample[];
  nowMs?: number;
}

// How deep into the ranking the sameness pass looks. An edition takes a handful of cards from the
// top, so a report past this point could not take a slot however it was grouped; comparing the
// whole pool turned a wide fetch into seconds of work for nothing. Three hundred covers any
// edition this app builds, with room for the stretch pick to roam.
const CLUSTER_POOL_LIMIT = 300;

// The deterministic edition: familiar sources are learned from your likes, a serendipity-sized
// slice is drawn from outside them, and the rest is filled with the diverse selector.
export function buildDeterministicDigest(rankedItems: any[], options: DigestSelectionOptions): any[] {
  const nowMs = options.nowMs ?? Date.now();

  // One event takes one slot. The outlets that also carried it become angles on the card that
  // survives, so the edition spends its handful of slots on distinct things rather than on the
  // same event reported four times. Grouping happens before the stretch pick, so a second
  // report can never be chosen as a "story the edition would otherwise leave out". Only the top
  // of the ranking is compared: see CLUSTER_POOL_LIMIT.
  const storyItems = clusterStories(rankedItems.slice(0, CLUSTER_POOL_LIMIT), { nowMs }).map(cluster =>
    cluster.angles.length === 0
      ? cluster.lead
      : {
          ...cluster.lead,
          otherAngles: cluster.angles.map(angle => ({
            id: angle.id,
            title: angle.title,
            source: angle.source,
            url: angle.url,
            publishedAtMs: angle.publishedAtMs,
          })),
        }
  );
  const likedExamples = (options.likedFeedback || []).filter(entry => entry.vote === 'like');
  const familiarSources = new Set(
    likedExamples.map(entry => entry.source).filter((value): value is string => Boolean(value))
  );
  const familiarFolders = new Set(
    likedExamples.map(entry => entry.folder).filter((value): value is string => Boolean(value))
  );
  if (familiarFolders.size === 0 && storyItems.length > 0) {
    const folderCounts = new Map<string, number>();
    storyItems.slice(0, 10).forEach(item => {
      const key = item.folder || '';
      if (!key) return;
      folderCounts.set(key, (folderCounts.get(key) || 0) + 1);
    });
    const leadingFolder = [...folderCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (leadingFolder) familiarFolders.add(leadingFolder);
  }

  // The candidates carry both the folder and the categories, so the stretch line can name a
  // reading habit the way every screen names a source, rather than by the shelf it is filed on.
  const labelForFolder = new Map<string, string>();
  storyItems.forEach(item => {
    const key = String(item.folder || '');
    if (key && !labelForFolder.has(key)) labelForFolder.set(key, sourceLabel(item.folder, item.categories));
  });
  const usualTopic = familiarFolders.size > 0
    ? labelForFolder.get([...familiarFolders][0]) || [...familiarFolders][0]
    : '';

  const stretchTarget = stretchTargetFor(options.serendipityDial, options.itemCount);
  const stretchItems: any[] = [];
  if (stretchTarget > 0) {
    // A stretch slot is for a story the edition would otherwise leave out. A card the selector
    // takes anyway is not a stretch, and labelling it one pushed the freshest story into a sidenote
    // it never earned: the edition held every candidate, so nothing was being widened at all.
    const otherwiseChosen = new Set(
      storyItems.slice(0, Math.max(0, options.itemCount - stretchTarget)).map(item => item.id),
    );
    for (const item of storyItems) {
      if (stretchItems.length >= stretchTarget) break;
      if (otherwiseChosen.has(item.id)) continue;
      const source = item.source || '';
      const folder = item.folder || '';
      if (familiarSources.has(source) || familiarFolders.has(folder)) continue;
      const publishedMs = Number(item.publishedAtMs);
      if (Number.isFinite(publishedMs) && nowMs - publishedMs > MAX_STRETCH_AGE_MS) continue;
      stretchItems.push({
        ...item,
        isOutOfBubble: true,
        why: `Deliberate stretch: outside your usual ${usualTopic || folder || 'reading'} routine.`
      });
    }
  }

  const stretchIds = new Set(stretchItems.map(item => item.id));
  const regularCount = Math.max(0, options.itemCount - stretchItems.length);
  // The edition divides its places between the shelves the reader follows. This is the fix for the
  // crowding the vote-cap probe measured, where 28 extra votes on one broad subject left the smallest
  // subject with no card at all — the scores were right and the edition still lost a subject, because
  // nothing was counting places per shelf. It changes what is selected, never what a card scores, so
  // the ranking numbers stay where they were; a shelf that published nothing today simply gives its
  // share back, through the fill that ignores both caps when the edition would otherwise be short.
  const regular = selectDiverse(
    storyItems.filter(item => !stretchIds.has(item.id)),
    regularCount,
    options.maxPerSource,
    [],
    maxPerFolderFor(regularCount, familiarFolders.size),
  );
  return [...regular, ...stretchItems].slice(0, options.itemCount);
}
