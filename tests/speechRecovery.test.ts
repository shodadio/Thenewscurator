// The device voice is the only one left, so a sentence the phone cut has to be picked up by the
// app itself. These are the two decisions that do it: whether a silent engine means a lost
// sentence, and which engine reports are interruptions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEECH_RECOVERY_ATTEMPTS,
  SPEECH_STALL_MS,
  speechInterruption,
  speechStallRecovery,
} from '../lib/readAloud.ts';

const silent = { speaking: false, pending: false };

test('a silent engine gets the sentence again, then the reading gives up', () => {
  assert.equal(speechStallRecovery(silent, 0), 'respeak');
  assert.equal(speechStallRecovery(silent, SPEECH_RECOVERY_ATTEMPTS - 1), 'respeak');
  // Out of attempts: the reading stops and says so rather than looping for ever
  assert.equal(speechStallRecovery(silent, SPEECH_RECOVERY_ATTEMPTS), 'stop');
  assert.equal(speechStallRecovery(silent, SPEECH_RECOVERY_ATTEMPTS + 5), 'stop');
});

test('a sentence the engine still holds is never spoken over', () => {
  assert.equal(speechStallRecovery({ speaking: true, pending: false }, 0), null);
  assert.equal(speechStallRecovery({ speaking: false, pending: true }, 0), null);
  // Not even once the attempts are used up: a sentence mid-flight is left to finish
  assert.equal(speechStallRecovery({ speaking: true, pending: true }, 99), null);
});

test('only an interruption is worth restarting the same sentence for', () => {
  assert.equal(speechInterruption('interrupted'), true);
  assert.equal(speechInterruption('canceled'), true);
  // WebKit spells it with two Ls in some versions
  assert.equal(speechInterruption('cancelled'), true);
  // A refusal is not an interruption: the same sentence would be refused again
  assert.equal(speechInterruption('not-allowed'), false);
  assert.equal(speechInterruption('synthesis-failed'), false);
  assert.equal(speechInterruption(''), false);
});

test('a stall is judged well after any real sentence has spoken', () => {
  // Sentences are capped at 220 characters, so silence this long is a lost sentence, not prose
  assert.ok(SPEECH_STALL_MS >= 3000);
});
