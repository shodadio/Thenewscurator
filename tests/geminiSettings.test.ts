// Settings › Read aloud › Gemini: which voice was chosen, what each one sounds like, and the line
// that says how much of the day's allowance is left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { geminiVoiceFrom, geminiVoiceNote, speechAllowanceLabel, speechKeyNote } from '../lib/readAloud.ts';

test('the remembered Gemini voice accepts the three voices and nothing else', () => {
  assert.equal(geminiVoiceFrom('Kore'), 'Kore');
  assert.equal(geminiVoiceFrom('puck'), 'Puck');
  assert.equal(geminiVoiceFrom('Charon'), 'Charon');
  // A voice Google retires, an older build's value or an empty slot falls back to the default
  assert.equal(geminiVoiceFrom('Bella'), 'Kore');
  assert.equal(geminiVoiceFrom(null), 'Kore');
  assert.equal(geminiVoiceFrom('  '), 'Kore');
});

test('each voice says what it sounds like, and no two say the same', () => {
  const notes = ['Kore', 'Puck', 'Charon'].map(voice => geminiVoiceNote(voice as 'Kore'));
  assert.equal(new Set(notes).size, 3);
  assert.equal(geminiVoiceNote('Kore'), 'firm and clear');
});

test('the allowance line names the count, the cap in words, and the reset', () => {
  assert.equal(
    speechAllowanceLabel(7, 8),
    '7 of eight clips left today. The count starts again at midnight Pacific.',
  );
  assert.equal(
    speechAllowanceLabel(0, 8),
    '0 of eight clips left today. The count starts again at midnight Pacific.',
  );
  assert.match(speechAllowanceLabel(1, 1), /^1 of one clip left today/);
  // A cap somebody set beyond the words at hand is written as its digits, not guessed at
  assert.match(speechAllowanceLabel(12, 20), /^12 of 20 clips left today/);
});

test('the panel says whether this server can speak at all', () => {
  // Before the count arrives there is nothing honest to say, so it says nothing
  assert.equal(speechKeyNote(null), null);
  assert.equal(speechKeyNote(undefined), null);
  assert.match(speechKeyNote(true) ?? '', /has its speech key/);
  // A deployment without the secret refuses every block, so the panel names that cause and the way out
  assert.match(speechKeyNote(false) ?? '', /no speech key/);
  assert.match(speechKeyNote(false) ?? '', /other voices still work/);
});

test('a nonsense count cannot become a negative or fractional number', () => {
  assert.match(speechAllowanceLabel(-3, 8), /^0 of eight clips/);
  assert.match(speechAllowanceLabel(Number.NaN, 8), /^0 of eight clips/);
  assert.match(speechAllowanceLabel(2.7, 8), /^2 of eight clips/);
});
