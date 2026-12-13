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
import {
  OnlineSpeechPlayer,
  onlineSpeechBody,
  speechFallbackAfterOnlineFailure,
} from '../lib/onlineSpeech.ts';

// A stand-in audio element and network, so the player's own decisions run outside a browser.
class FakeAudio {
  static last: FakeAudio | null = null;
  src = '';
  preload = '';
  paused = true;
  ended = false;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeAudio.last = this;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  load() {}
  removeAttribute(name: string) {
    if (name === 'src') this.src = '';
  }
}

function stubBrowser(request: () => Promise<unknown>): () => void {
  const scope = globalThis as any;
  const saved = {
    Audio: scope.Audio,
    fetch: scope.fetch,
    create: (URL as any).createObjectURL,
    revoke: (URL as any).revokeObjectURL,
  };
  scope.Audio = FakeAudio;
  scope.fetch = request;
  (URL as any).createObjectURL = () => 'blob:clip';
  (URL as any).revokeObjectURL = () => {};
  return () => {
    scope.Audio = saved.Audio;
    scope.fetch = saved.fetch;
    (URL as any).createObjectURL = saved.create;
    (URL as any).revokeObjectURL = saved.revoke;
    FakeAudio.last = null;
  };
}

const player = () => {
  const instance = new OnlineSpeechPlayer();
  instance.setOptions('en-GB-SoniaNeural', 0.95);
  return instance;
};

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

test('a clip that cannot be made reports a failure, and never an end', async () => {
  const restore = stubBrowser(async () => ({ ok: false, status: 502 }));
  try {
    const events: string[] = [];
    await new Promise<void>(resolve => {
      player().play('A sentence the service refuses.', {
        onStart: () => events.push('start'),
        onEnd: () => {
          events.push('end');
          resolve();
        },
        onError: () => {
          events.push('error');
          resolve();
        },
      });
    });
    // The reading is told once, so it can move to the phone's voice instead of waiting forever
    assert.deepEqual(events, ['error']);
  } finally {
    restore();
  }
});

test('a clip that arrives plays, and its own end moves the reading on', async () => {
  const restore = stubBrowser(async () => ({
    ok: true,
    status: 200,
    blob: async () => new Blob(['audio']),
  }));
  try {
    const events: string[] = [];
    let started = () => {};
    let finished = () => {};
    const startedAt = new Promise<void>(resolve => {
      started = resolve;
    });
    const finishedAt = new Promise<void>(resolve => {
      finished = resolve;
    });

    player().play('A sentence.', {
      onStart: () => {
        events.push('start');
        started();
      },
      onEnd: () => {
        events.push('end');
        finished();
      },
      onError: () => {
        events.push('error');
        finished();
      },
    });

    await startedAt;
    assert.equal(FakeAudio.last?.src, 'blob:clip');
    FakeAudio.last?.onended?.();
    await finishedAt;
    assert.deepEqual(events, ['start', 'end']);
  } finally {
    restore();
  }
});

// The failure is answered by the phone, not by the end of the reading — unless there is no phone
// voice to move to, and then stopping is the only honest answer.
test('a failed online clip falls back to the phone voice when there is one', () => {
  assert.equal(speechFallbackAfterOnlineFailure(true), 'device');
  assert.equal(speechFallbackAfterOnlineFailure(false), 'stop');
});

test('the request carries the passage, the voice and the pace', () => {
  assert.deepEqual(JSON.parse(onlineSpeechBody('A sentence.', 'en-GB-SoniaNeural', 0.95)), {
    text: 'A sentence.',
    voice: 'en-GB-SoniaNeural',
    rate: 0.95,
  });
});
