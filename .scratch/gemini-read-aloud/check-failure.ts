import { buildSpeechQueue } from '../../lib/speech';
import { planSpeechBlocks, speechRunFrom } from '../../lib/geminiBlocks';

const paragraphs = (n: number) => Array.from({ length: n }, (_, i) => {
  const p = String(i + 1).padStart(2, '0');
  return `P${p} opens the paragraph. ` + Array.from({ length: 12 }, (_, s) => `P${p} line ${String(s + 1).padStart(2, '0')} carries the story forward.`).join(' ');
});
const article = {
  title: 'Adjacency check, lost voice', source: 'Test Paper', author: 'A. Reporter',
  summary: '', fullText: paragraphs(12).join('\n\n'),
};
const queue = buildSpeechQueue(article);
const plan = planSpeechBlocks(queue);
const run = speechRunFrom(plan, queue, 0);
console.log('queue[0]:', JSON.stringify(queue[0]));
console.log('queue[1]:', JSON.stringify(queue[1]?.text.slice(0, 40)));
console.log('blocks:', plan.blocks.length, 'words:', plan.blocks.map(b => b.text.split(/\s+/).filter(Boolean).length));
console.log('block1 starts:', JSON.stringify(plan.blocks[0].text.slice(0, 60)));
console.log('block2 starts:', JSON.stringify(plan.blocks[1]?.text.slice(0, 60)));
console.log('block1 startIndex:', plan.blocks[0].startIndex, 'block2 startIndex:', plan.blocks[1]?.startIndex);
console.log('handoverIndex:', plan.handoverIndex, 'queue length:', queue.length);
