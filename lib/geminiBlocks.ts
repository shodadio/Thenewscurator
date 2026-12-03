// Gemini speaks one clip at a time, so a whole piece has to be cut into blocks before the reading
// starts: where each block begins and ends, and where the four-block allowance runs out and the
// device voice takes over. All of it is plain arithmetic on the queue the reader already builds,
// which is what lets the four-block decision and the hand-over sentence be tested without audio.

// Sized by what one request can deliver, not by the model's ceiling. Measured on 3 December 2026:
// Google answered a 397-word block in 18.8 seconds — about 0.04 seconds a word — so a 1,200-word
// block needs around a minute and hit the route's own budget when it was 55 seconds. Six hundred
// words arrives in roughly 25 seconds, which leaves room for a slow day and keeps the wait before
// the first clip short. The output ceiling (16,384 audio tokens, about eleven minutes) is far
// above this either way.
export const SPEECH_BLOCK_WORDS = 600;

// Four blocks an article — about 2,400 words, so most pieces are read to the end in this voice.
// Past here one more click of Listen is cheaper than a longer wait, and the day's allowance belongs
// to the pieces still to come.
export const SPEECH_BLOCK_LIMIT = 4;

export interface SpeechBlockSentence {
  text: string;
  paragraphIndex: number;
}

export interface SpeechBlock {
  // What is posted to the speech route: the sentences of the block, in order
  text: string;
  // The queue position of the block's first and last sentence, which is how the reading, the
  // progress line and the saved place all count
  startIndex: number;
  endIndex: number;
}

export interface SpeechBlockPlan {
  // At most four, in reading order
  blocks: SpeechBlock[];
  // The first sentence no block covers: where the device voice picks up, or the queue's length
  // when the blocks already cover the whole piece
  handoverIndex: number;
}

interface Piece {
  start: number;
  end: number;
  words: number;
}

const countWords = (text: string): number =>
  text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

const blockText = (queue: SpeechBlockSentence[], start: number, end: number): string =>
  queue.slice(start, end + 1).map(sentence => sentence.text).join(' ');

// A paragraph stays together when it can, so a break lands where the prose already pauses. Only a
// paragraph that would fill a block on its own is cut, and then only between sentences.
function paragraphPieces(queue: SpeechBlockSentence[], budget: number): Piece[] {
  const pieces: Piece[] = [];

  let at = 0;
  while (at < queue.length) {
    const paragraph = queue[at].paragraphIndex;
    let paragraphEnd = at;
    while (paragraphEnd + 1 < queue.length && queue[paragraphEnd + 1].paragraphIndex === paragraph) {
      paragraphEnd += 1;
    }

    let pieceStart = at;
    let words = 0;
    for (let index = at; index <= paragraphEnd; index += 1) {
      const sentenceWords = countWords(queue[index].text);
      // A sentence longer than a whole block still gets one of its own: there is nowhere else to cut
      if (words > 0 && words + sentenceWords > budget) {
        pieces.push({ start: pieceStart, end: index - 1, words });
        pieceStart = index;
        words = 0;
      }
      words += sentenceWords;
    }
    pieces.push({ start: pieceStart, end: paragraphEnd, words });
    at = paragraphEnd + 1;
  }

  return pieces;
}

// The blocks of one piece: whole paragraphs packed up to the budget, then the four-block limit.
// Everything past the limit is left for the device voice rather than dropped.
export function planSpeechBlocks(
  queue: SpeechBlockSentence[],
  options: { words?: number; limit?: number } = {},
): SpeechBlockPlan {
  const budget = Math.max(1, Math.trunc(options.words ?? SPEECH_BLOCK_WORDS));
  const limit = Math.max(1, Math.trunc(options.limit ?? SPEECH_BLOCK_LIMIT));

  const packed: Piece[] = [];
  let open: Piece | null = null;
  for (const piece of paragraphPieces(queue, budget)) {
    if (open && open.words + piece.words <= budget) {
      open.end = piece.end;
      open.words += piece.words;
      continue;
    }
    if (packed.length >= limit) {
      return {
        blocks: packed.map(entry => ({
          text: blockText(queue, entry.start, entry.end),
          startIndex: entry.start,
          endIndex: entry.end,
        })),
        handoverIndex: piece.start,
      };
    }
    open = { ...piece };
    packed.push(open);
  }

  return {
    blocks: packed.map(entry => ({
      text: blockText(queue, entry.start, entry.end),
      startIndex: entry.start,
      endIndex: entry.end,
    })),
    handoverIndex: queue.length,
  };
}

// The blocks a reading still has to hear. A reader coming back to a piece starts at the beginning
// of the block they stopped in, which is what they already heard the start of; a reader who tapped
// a paragraph means that paragraph, so the first block is cut to start there.
export function speechRunFrom(
  plan: SpeechBlockPlan,
  queue: SpeechBlockSentence[],
  fromIndex: number,
  snapToBlock = true,
): { segments: SpeechBlock[]; handoverIndex: number } {
  if (queue.length === 0) return { segments: [], handoverIndex: 0 };
  const from = Math.max(0, Math.min(Math.trunc(fromIndex), queue.length - 1));
  const containing = plan.blocks.find(block => from >= block.startIndex && from <= block.endIndex);
  const start = containing && snapToBlock ? containing.startIndex : from;

  // Only the block the reading starts inside is cut: every later block is already whole, and
  // re-slicing it from the first sentence would read the piece over again in every block.
  const segments = plan.blocks
    .filter(block => block.endIndex >= start)
    .map(block => (block.startIndex >= start
      ? block
      : { text: blockText(queue, start, block.endIndex), startIndex: start, endIndex: block.endIndex }));

  return {
    segments,
    // Starting past the last block means the device voice reads from there: there is no block to
    // have run out of
    handoverIndex: segments.length > 0 ? plan.handoverIndex : start,
  };
}

// Why the voice changed, in one sentence, in the words the reader hears rather than the reason the
// code has. Both hand-overs name the device voice because that is the voice that continues.
export function speechHandoverNote(reason: 'limit' | 'failed', voiceName = 'Gemini'): string {
  return reason === 'failed'
    ? `The ${voiceName} voice could not make that part, so the rest of this piece is in your device voice.`
    : `The ${voiceName} voice reads four blocks of a piece, so the rest of this one is in your device voice.`;
}
