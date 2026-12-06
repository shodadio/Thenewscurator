import test from 'node:test';
import assert from 'node:assert/strict';

import { MODEL_NOTE_MAX, readModelNote } from '../lib/modelNote.ts';

// A card's note is one sentence the model writes. It was taken from the reply as-is and kept with
// the edition, so one verbose answer could write a paragraph into every stored copy.

test('a verbose note is cut at a word, not mid-word', () => {
  const words = Array.from({ length: 120 }, (_, index) => `word${index}`);
  const note = readModelNote(words.join(' '));
  assert.ok(note.length <= MODEL_NOTE_MAX + 1);
  assert.ok(note.endsWith('…'));
  const lastWord = note.slice(0, -1).split(' ').pop() || '';
  assert.ok(words.includes(lastWord), `cut inside "${lastWord}"`);
});

test('a short note is kept as written, with stray spacing collapsed', () => {
  assert.equal(
    readModelNote('  Selected for your interest\n\tin Economics.  '),
    'Selected for your interest in Economics.',
  );
});

test('anything that is not text writes no note', () => {
  assert.equal(readModelNote(undefined), '');
  assert.equal(readModelNote(null), '');
  assert.equal(readModelNote(42), '');
  assert.equal(readModelNote('   '), '');
});
