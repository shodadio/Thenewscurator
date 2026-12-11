// The voices the app's server makes, rather than the phone. What matters here is that a saved
// choice always names a voice the server accepts, and that the pace the reader set reaches it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EDGE_VOICES,
  ONLINE_SPEECH_PREFIX,
  clampEdgeRate,
  edgeVoiceId,
  edgeVoiceLabel,
  isOnlineSpeechVoice,
} from '../lib/edgeVoices.ts';
import { onlineSpeechBody } from '../lib/onlineSpeech.ts';

test('an online voice is told apart from a device voice', () => {
  assert.equal(isOnlineSpeechVoice(`${ONLINE_SPEECH_PREFIX}en-GB-SoniaNeural`), true);
  // The other saved choices are a device URI, a voice name and the two sentinels
  assert.equal(isOnlineSpeechVoice('auto'), false);
  assert.equal(isOnlineSpeechVoice('default-jamie-premium'), false);
  assert.equal(isOnlineSpeechVoice('com.apple.voice.premium.en-US.Jamie'), false);
  assert.equal(isOnlineSpeechVoice(''), false);
});

test('a saved online voice is answered with the voice it named', () => {
  assert.equal(edgeVoiceId(`${ONLINE_SPEECH_PREFIX}en-US-AriaNeural`), 'en-US-AriaNeural');
  assert.equal(edgeVoiceLabel(edgeVoiceId(`${ONLINE_SPEECH_PREFIX}en-US-AriaNeural`)), 'Aria');
});

test('a voice the table no longer knows falls back to the first one', () => {
  assert.equal(edgeVoiceId(`${ONLINE_SPEECH_PREFIX}en-GB-NotAVoice`), EDGE_VOICES[0].id);
  assert.equal(edgeVoiceId('auto'), '');
});

test('the pace is held inside the range the slider offers', () => {
  assert.equal(clampEdgeRate(1.2, 1), 1.2);
  assert.equal(clampEdgeRate(4, 1), 1.5);
  assert.equal(clampEdgeRate(0.1, 1), 0.7);
  assert.equal(clampEdgeRate('x', 0.95), 0.95);
  assert.equal(clampEdgeRate(undefined, 0.95), 0.95);
});

test('the request carries the passage, the voice and the pace', () => {
  assert.deepEqual(JSON.parse(onlineSpeechBody('A sentence.', 'en-GB-SoniaNeural', 0.95)), {
    text: 'A sentence.',
    voice: 'en-GB-SoniaNeural',
    rate: 0.95,
  });
});
