// Reading a whole piece in the Gemini voice: how it is cut into blocks, where the four-block
// allowance runs out, and what the reader is told when the device voice has to finish.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEECH_BLOCK_LIMIT,
  SPEECH_BLOCK_WORDS,
  planSpeechBlocks,
  speechHandoverNote,
  speechRunFrom,
  type SpeechBlockSentence,
} from '../lib/geminiBlocks.ts';

const words = (text: string) => text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

// A paragraph of `count` words in sentences of ten words apiece, so a block's size is countable.
const paragraph = (paragraphIndex: number, count: number): SpeechBlockSentence[] =>
  Array.from({ length: Math.ceil(count / 10) }, () => ({
    text: 'word word word word word word word word word word',
    paragraphIndex,
  }));

const piece = (paragraphSizes: number[]): SpeechBlockSentence[] =>
  paragraphSizes.flatMap((count, index) => paragraph(index, count));

test('a piece is cut into blocks at paragraph boundaries, about 1,200 words each', () => {
  const queue = piece([400, 400, 400, 400, 400, 400]);
  const plan = planSpeechBlocks(queue, { words: 1_200 });

  assert.equal(plan.blocks.length, 2);
  // Three 400-word paragraphs fill a block: the fourth would overrun it
  assert.deepEqual(
    plan.blocks.map(block => [block.startIndex, block.endIndex]),
    [[0, 119], [120, 239]],
  );
  // The second block opens on a paragraph boundary rather than mid-paragraph
  assert.equal(queue[plan.blocks[1].startIndex].paragraphIndex, 3);
  // Every sentence is spoken when the piece fits
  assert.equal(plan.handoverIndex, queue.length);
});

test('a paragraph longer than a block is split between sentences, never inside one', () => {
  const queue = piece([2_000, 200]);
  const plan = planSpeechBlocks(queue, { words: 1_200 });

  assert.equal(plan.blocks.length, 2);
  for (const block of plan.blocks) {
    assert.ok(words(block.text) <= 1_200, 'a block never exceeds the word budget');
    assert.ok(block.text.startsWith('word') && block.text.endsWith('word'), 'blocks are whole sentences');
  }
  assert.equal(plan.handoverIndex, queue.length);
});

test('past the fourth block the rest is left for the device voice', () => {
  const queue = piece(Array.from({ length: 15 }, () => 400));
  const plan = planSpeechBlocks(queue, { words: 1_200 });

  assert.equal(plan.blocks.length, SPEECH_BLOCK_LIMIT);
  assert.equal(plan.blocks.length, 4);
  // The hand-over sentence is the first one no block covers
  assert.equal(plan.handoverIndex, plan.blocks[3].endIndex + 1);
  assert.equal(queue[plan.handoverIndex].paragraphIndex, 12);
  assert.ok(plan.handoverIndex < queue.length);
});

test('a piece that fits makes no hand-over at all', () => {
  const queue = piece([300, 300]);
  const plan = planSpeechBlocks(queue, { words: 1_200 });

  assert.equal(plan.blocks.length, 1);
  assert.equal(plan.handoverIndex, queue.length);
});

test('reopening a piece resumes at the start of the block it stopped in', () => {
  const queue = piece(Array.from({ length: 8 }, () => 400));
  const plan = planSpeechBlocks(queue, { words: 1_200 });
  assert.equal(plan.blocks.length, 3);

  const resumed = speechRunFrom(plan, queue, plan.blocks[1].startIndex + 7);

  assert.equal(resumed.segments.length, 2);
  assert.equal(resumed.segments[0].startIndex, plan.blocks[1].startIndex);
  assert.equal(resumed.segments[0].text, plan.blocks[1].text);
  // Resuming does not extend the allowance: block four is still the last one
  assert.equal(resumed.handoverIndex, plan.handoverIndex);
});

test('a reading from the top asks for each block once, never the piece again', () => {
  const queue = piece(Array.from({ length: 12 }, () => 400));
  const plan = planSpeechBlocks(queue, { words: 1_200 });
  assert.equal(plan.blocks.length, 4);

  const run = speechRunFrom(plan, queue, 0);

  assert.deepEqual(run.segments.map(segment => segment.text), plan.blocks.map(block => block.text));
  assert.deepEqual(run.segments.map(segment => segment.startIndex), plan.blocks.map(block => block.startIndex));
  // Nothing is asked for twice: the blocks together say each sentence exactly once
  assert.equal(run.segments.reduce((total, segment) => total + segment.endIndex - segment.startIndex + 1, 0), plan.blocks[3].endIndex + 1);
});

test('a tap on a paragraph starts that paragraph, not the top of its block', () => {
  const queue = piece(Array.from({ length: 4 }, () => 400));
  const plan = planSpeechBlocks(queue, { words: 1_200 });
  const tapped = speechRunFrom(plan, queue, plan.blocks[1].startIndex + 5, false);

  assert.equal(tapped.segments[0].startIndex, plan.blocks[1].startIndex + 5);
  assert.equal(tapped.segments[0].endIndex, plan.blocks[1].endIndex);
  assert.equal(
    tapped.segments[0].text,
    queue.slice(plan.blocks[1].startIndex + 5, plan.blocks[1].endIndex + 1).map(sentence => sentence.text).join(' '),
  );
});

test('the block size the reader gets keeps four blocks inside the route’s one request', () => {
  // The shipped number, not the tests' own: it is a timing decision, so a piece of 3,200 words is
  // six blocks of it and the fourth ends the voice for this piece
  const queue = piece(Array.from({ length: 8 }, () => 400));
  const plan = planSpeechBlocks(queue);

  assert.equal(SPEECH_BLOCK_WORDS, 600);
  assert.equal(plan.blocks.length, SPEECH_BLOCK_LIMIT);
  for (const block of plan.blocks) {
    assert.ok(words(block.text) <= SPEECH_BLOCK_WORDS, 'a block stays inside one request’s worth of text');
  }
  // Two 400-word paragraphs cannot share a 600-word block, so the fifth one is where the device
  // voice takes over
  assert.equal(queue[plan.handoverIndex].paragraphIndex, 4);
});

test('the hand-over sentence says which voice finishes the piece and why', () => {
  const overLimit = speechHandoverNote('limit');
  assert.match(overLimit, /four blocks/);
  assert.match(overLimit, /device voice/);

  const failed = speechHandoverNote('failed');
  assert.match(failed, /could not make that part/);
  assert.match(failed, /device voice/);
  // One sentence, and the same sentence every time it is said
  assert.equal(failed, speechHandoverNote('failed'));
  assert.ok(!overLimit.includes('. '));
  assert.ok(!failed.includes('. '));
});
