// One live measurement of a whole block through the real route: how long Google takes for the
// biggest block the reader will post, and whether the route's own budget is enough for it.
import { planSpeechBlocks } from '../../lib/geminiBlocks';
import { buildSpeechQueue } from '../../lib/speech';

const paragraph =
  'The city council met on Tuesday to discuss the new transit plan, which would add two bus lanes along the river corridor and shorten the wait at the northern interchange. Officials said the changes would cost about forty million pounds over five years, and that most of the money would come from a grant the region secured last spring. Residents who spoke at the meeting were divided: some said the lanes would finally make the bus a real alternative to driving, while others worried about the loss of parking outside the shops on the high street.';

const paragraphs = Array.from({ length: 12 }, () => paragraph);
const article = {
  title: 'Council debates the river bus lanes',
  source: 'The Test Paper',
  author: 'A. Reporter',
  summary: '',
  fullText: paragraphs.join('\n\n'),
};

const budgetWords = Number(process.argv[2]) || 1200;
const queue = buildSpeechQueue(article);
const plan = planSpeechBlocks(queue, { words: budgetWords });
const block = plan.blocks[0];
const words = block.text.split(/\s+/).filter(Boolean).length;

const started = Date.now();
const response = await fetch('http://127.0.0.1:3199/api/speech', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: block.text, voice: 'Kore' }),
});
const elapsed = Date.now() - started;
const body = await response.arrayBuffer();

console.log(JSON.stringify({
  budgetWords,
  blocks: plan.blocks.length,
  handoverIndex: plan.handoverIndex,
  queueSentences: queue.length,
  blockWords: words,
  blockChars: block.text.length,
  status: response.status,
  contentType: response.headers.get('content-type'),
  clipsLeft: response.headers.get('x-speech-clips-left'),
  audioBytes: body.byteLength,
  audioSeconds: Math.round((body.byteLength / 48000) * 10) / 10,
  seconds: Math.round(elapsed / 100) / 10,
}, null, 2));
