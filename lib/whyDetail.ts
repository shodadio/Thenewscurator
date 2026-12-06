// What the ranking engine can say about one pick, in words: the numbers it scored with and the
// pieces those numbers came from. The reader shows these under the Curator's note, so a card can
// be argued with instead of taken on trust. Pure, so a test can pin every sentence.

// The piece behind one side of a score. `atMs` is when the vote was cast (or the read finished),
// not how old it was when the edition was built: an edition read two days later should not claim
// a vote is two days younger than it is.
export interface WhyMatch {
  title: string;
  source?: string;
  similarity: number;
  atMs: number;
  // An explicit thumb, or a piece the reader finished: both count as likes, and the evidence
  // says which one this was.
  via?: 'vote' | 'finished';
}

export interface WhyDetail {
  // The blended similarity the engine measured, -1..1, before the substance discount.
  similarity: number;
  // The same number after the discount: what the ranking actually added.
  score: number;
  // The two engines behind `similarity`, when a matching service was configured.
  local?: number;
  provider?: number;
  matched?: WhyMatch;
  avoided?: WhyMatch;
  // 0 for a bare headline, 1 for a paragraph or more, and the share the discount removed.
  substance: number;
  discount: number;
  interest?: string;
  liked?: boolean;
  publishedAtMs?: number;
}

export interface WhyDetailRow {
  label: string;
  value: string;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// The line where a pick stops resembling anything the reader voted on. It lives here, in a module
// with no dependencies of its own, and the ranking engine reads it for the floor under its note,
// so the sheet never drags the engine into the browser bundle and the two cannot drift apart.
// Below it the blended score rounds to 0.00 and the nearest vote merely shares a few words, so the
// sheet says there is nothing to compare rather than quoting the coincidence as evidence.
export const WHY_RESEMBLANCE_SCORE = 0.18;

const NOTHING_RESEMBLES = 'Nothing you have upvoted or downvoted reads like this yet.';

// Age as a reader would say it. A future stamp (timezone drift in a feed) reads as "just now"
// rather than as a negative age.
export function relativeAge(ageMs: number): string {
  const age = Number(ageMs);
  if (!Number.isFinite(age) || age < 45 * 1000) return 'just now';
  const minutes = Math.round(age / MINUTE);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(age / HOUR);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(age / DAY);
  if (days < 14) return `${days} day${days === 1 ? '' : 's'} ago`;
  if (days < 60) {
    const weeks = Math.round(days / 7);
    return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
  }
  if (days < 730) {
    const months = Math.round(days / 30);
    return `${months} month${months === 1 ? '' : 's'} ago`;
  }
  const years = Math.round(days / 365);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}

const scoreLabel = (value: number): string => (Number.isFinite(value) ? value.toFixed(2) : '0.00');

function matchLine(match: WhyMatch, nowMs: number, vote: 'like' | 'dislike'): string {
  const title = String(match.title || '').trim();
  const named = title ? `“${title}”` : 'a piece you read';
  const source = match.source ? ` — ${match.source}` : '';
  const action = vote === 'like'
    ? (match.via === 'finished' ? 'read to the end' : 'upvoted')
    : 'voted down';
  const age = relativeAge(Math.max(0, nowMs - Number(match.atMs)));
  return `${named}${source}, ${action} ${age} · similarity ${scoreLabel(Number(match.similarity))}.`;
}

// The rows under the note, in the order a reader would question a pick: how close the match was,
// what cut it down, which piece it came from, what they asked for, and how fresh the story is.
// Nothing to say produces no rows at all, so the reader never opens an empty sheet.
export function whyDetailRows(detail: WhyDetail | undefined, nowMs: number = Date.now()): WhyDetailRow[] {
  const rows: WhyDetailRow[] = [];
  if (!detail) return rows;

  const similarity = Number(detail.similarity);
  const score = Number(detail.score);
  const hasSimilarity = Number.isFinite(similarity) && similarity > 0;
  // Above this line the number is evidence and the named pieces are worth quoting. At or below it
  // there is no resemblance to show, so the row carries a sentence instead of a score that reads
  // as 0.00, and neither the cut nor the closest votes are offered as if they explained anything.
  const resembles = hasSimilarity && similarity > WHY_RESEMBLANCE_SCORE;
  const provider = Number(detail.provider);
  const local = Number(detail.local);

  if (hasSimilarity) {
    const value = !resembles
      ? NOTHING_RESEMBLES
      : Number.isFinite(provider) && Number.isFinite(local)
        ? `${scoreLabel(similarity)} of 1 — ${scoreLabel(provider)} from the matching service and ${scoreLabel(local)} from the built-in engine, blended.`
        : `${scoreLabel(similarity)} of 1 — how closely this reads like the pieces you liked.`;
    rows.push({ label: 'Semantic match', value });
  }

  const discount = Number(detail.discount);
  if (resembles && Number.isFinite(discount) && discount >= 0.02) {
    rows.push({
      label: 'Match cut',
      value: `${Math.round(discount * 100)}% — the feed carried only part of the piece, so the match was cut to ${scoreLabel(score)}.`,
    });
  }

  if (resembles && detail.matched && Number(detail.matched.similarity) > 0) {
    rows.push({ label: 'Closest like', value: matchLine(detail.matched, nowMs, 'like') });
  }
  if (resembles && detail.avoided && Number(detail.avoided.similarity) > 0.02) {
    rows.push({ label: 'Closest dislike', value: matchLine(detail.avoided, nowMs, 'dislike') });
  }

  if (detail.interest) {
    rows.push({ label: 'Topic', value: `You asked for more of ${detail.interest}.` });
  }
  if (detail.liked) {
    rows.push({ label: 'Your vote', value: 'You upvoted this piece, so it starts the day ahead.' });
  }

  const publishedAtMs = Number(detail.publishedAtMs);
  if (Number.isFinite(publishedAtMs) && publishedAtMs > 0 && publishedAtMs <= nowMs) {
    rows.push({ label: 'Published', value: `${relativeAge(nowMs - publishedAtMs)}.` });
  }

  return rows;
}
