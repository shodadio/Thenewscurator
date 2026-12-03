import { buildSpeechQueue } from '../../lib/speech';
import { planSpeechBlocks, speechRunFrom } from '../../lib/geminiBlocks';

const paragraphs = Array.from({ length: 30 }, (_, i) => {
  const p = String(i + 1).padStart(2, '0');
  return `P${p} opens the paragraph. ` + Array.from({ length: 12 }, (_, s) => `P${p} line ${String(s + 1).padStart(2, '0')} carries the story forward.`).join(' ');
});
const article = {
  title: 'A long piece with unique sentences', source: 'Test Paper', author: 'A. Reporter',
  summary: '', fullText: paragraphs.join('\n\n'),
};
const queue = buildSpeechQueue(article);
const plan = planSpeechBlocks(queue);
const run = speechRunFrom(plan, queue, 0);
console.log('queue chunks:', queue.length, 'plan blocks:', plan.blocks.length, 'run segments:', run.segments.length);
console.log('journalIndexes:', queue.slice(0, 4).map(c => c.paragraphIndex));
console.log('block paragraph spans:', plan.blocks.map(b => [b.startIndex, b.endIndex, queue[b.startIndex].paragraphIndex, queue[b.endIndex].paragraphIndex]));
console.log('block words:', plan.blocks.map(b => b.text.split(/\s+/).filter(Boolean).length));
console.log('block first words:', plan.blocks.map(b => b.text.split(/\s+/).slice(0, 5).join(' ')));
const words = article.fullText.split(/\s+/);
const span = (text: string) => {
  const w = text.split(/\s+/);
  const start = words.indexOf(w[0]);
  return { start, end: start + w.length - 1, words: w.length, first: w[0], last: w[w.length - 1] };
};
console.log('spans:', run.segments.map(s => span(s.text)));
console.log('contiguous:', run.segments.slice(1).map((s, i) => span(s).start === span(run.segments[i].text).end + 1));
console.log('body word 528..534:', words.slice(528, 535).join(' '));
