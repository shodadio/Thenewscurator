import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SpeechRefusal,
  SpeechUnreachable,
  makeSpeechClip,
  pacificDay,
  speechAudioTokens,
} from '../lib/speechClip.ts';

// A tally in memory, standing in for the server's usage file.
function fakeTally(start: Record<string, { clips?: number; audioTokens?: number }> = {}) {
  const days = new Map<string, { clips: number; audioTokens: number }>();
  Object.entries(start).forEach(([day, counts]) => days.set(day, { clips: counts.clips ?? 0, audioTokens: counts.audioTokens ?? 0 }));
  const read = (day: string) => days.get(day) ?? days.set(day, { clips: 0, audioTokens: 0 }).get(day)!;
  return {
    days,
    clips: (day: string) => read(day).clips,
    add: (day: string, patch: { clips?: number; audioTokens?: number }) => {
      const entry = read(day);
      entry.clips = Math.max(0, entry.clips + (patch.clips ?? 0));
      entry.audioTokens += patch.audioTokens ?? 0;
    },
  };
}

const WINTER_EVENING = Date.parse('2026-12-03T20:00:00Z'); // 12:00 Pacific, 3 December
const clip = { audio: Buffer.from('RIFFaudio'), audioTokens: 440 };

test('an accepted clip counts once and adds its audio tokens', async () => {
  const tally = fakeTally();
  let calls = 0;
  const result = await makeSpeechClip({
    text: 'A paragraph worth reading aloud.',
    voice: 'Kore',
    cap: 8,
    tally,
    now: WINTER_EVENING,
    synthesize: async () => { calls += 1; return clip; },
  });

  assert.equal(result.ok, true);
  assert.equal(calls, 1);
  assert.equal(tally.clips(pacificDay(WINTER_EVENING)), 1);
  assert.equal(tally.days.get(pacificDay(WINTER_EVENING))?.audioTokens, 440);
  assert.equal(result.ok && result.clipsLeft, 7);
});

test('the clip past the allowance is refused without asking Google', async () => {
  const day = pacificDay(WINTER_EVENING);
  const tally = fakeTally({ [day]: { clips: 8 } });
  let calls = 0;
  const result = await makeSpeechClip({
    text: 'A paragraph worth reading aloud.',
    voice: 'Kore',
    cap: 8,
    tally,
    now: WINTER_EVENING,
    synthesize: async () => { calls += 1; return clip; },
  });

  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.reason, 'over-allowance');
  assert.match(!result.ok ? result.message : '', /midnight Pacific/);
  assert.equal(calls, 0, 'over the allowance the provider is never called');
  assert.equal(tally.clips(day), 8, 'a refused caller leaves the count alone');
});

test('a refusal from Google does not count against the allowance', async () => {
  const day = pacificDay(WINTER_EVENING);
  const tally = fakeTally();
  let calls = 0;
  const result = await makeSpeechClip({
    text: 'A paragraph worth reading aloud.',
    voice: 'Kore',
    cap: 8,
    tally,
    now: WINTER_EVENING,
    sleep: async () => {},
    synthesize: async () => { calls += 1; throw new SpeechRefusal('blocked'); },
  });

  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.reason, 'refused');
  assert.equal(calls, 1, 'a refusal is never retried');
  assert.equal(tally.clips(day), 0);
});

test('the sentence for a refusal names the cause the reader can act on', async () => {
  const refused = async (kind: 'no-key' | 'limited' | 'refused') => {
    const result = await makeSpeechClip({
      text: 'A paragraph worth reading aloud.',
      voice: 'Kore',
      cap: 8,
      tally: fakeTally(),
      now: WINTER_EVENING,
      synthesize: async () => { throw new SpeechRefusal('the reason for the log', kind); },
    });
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.reason, 'refused');
    assert.equal(!result.ok && result.detail, 'the reason for the log', 'the log keeps the real reason');
    return !result.ok ? result.message : '';
  };

  assert.match(await refused('no-key'), /not set up on this server/);
  assert.match(await refused('limited'), /limiting how often/);
  assert.equal(
    await refused('refused'),
    'The Gemini voice cannot read this block right now.',
    'an unexplained refusal keeps the plain sentence',
  );
});

test('a dropped connection is retried once, then the count is put back', async () => {
  const day = pacificDay(WINTER_EVENING);
  const tally = fakeTally();
  let calls = 0;
  const result = await makeSpeechClip({
    text: 'A paragraph worth reading aloud.',
    voice: 'Kore',
    cap: 8,
    tally,
    now: WINTER_EVENING,
    sleep: async () => {},
    synthesize: async () => { calls += 1; throw new SpeechUnreachable('socket closed'); },
  });

  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.reason, 'unreachable');
  assert.equal(calls, 2, 'one quiet retry, and only one');
  assert.equal(tally.clips(day), 0);
});

test('a retry that succeeds counts the clip once', async () => {
  const day = pacificDay(WINTER_EVENING);
  const tally = fakeTally();
  let calls = 0;
  const result = await makeSpeechClip({
    text: 'A paragraph worth reading aloud.',
    voice: 'Kore',
    cap: 8,
    tally,
    now: WINTER_EVENING,
    sleep: async () => {},
    synthesize: async () => {
      calls += 1;
      if (calls === 1) throw new SpeechUnreachable('socket closed');
      return clip;
    },
  });

  assert.equal(result.ok, true);
  assert.equal(calls, 2);
  assert.equal(tally.clips(day), 1);
});

// A clock that only moves when a test says so, so a budget can be spent without waiting for it.
function fakeClock(start = 1_000) {
  let now = start;
  return {
    now: () => now,
    spend: (ms: number) => { now += ms; },
  };
}

test('a block is given the time actually left, not a fixed timeout of its own', async () => {
  const clock = fakeClock();
  const asked: Array<number | undefined> = [];
  const result = await makeSpeechClip({
    text: 'A paragraph worth reading aloud.',
    voice: 'Kore',
    cap: 8,
    tally: fakeTally(),
    now: WINTER_EVENING,
    budgetMs: 85_000,
    clock: clock.now,
    synthesize: async (request) => { asked.push(request.timeoutMs); return clip; },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(asked, [85_000], 'the model call is bounded by the route, not by a smaller number');
});

test('a slow attempt that spent the budget is not retried', async () => {
  const day = pacificDay(WINTER_EVENING);
  const tally = fakeTally();
  const clock = fakeClock();
  let calls = 0;
  const result = await makeSpeechClip({
    text: 'A paragraph worth reading aloud.',
    voice: 'Kore',
    cap: 8,
    tally,
    now: WINTER_EVENING,
    budgetMs: 85_000,
    clock: clock.now,
    sleep: async () => {},
    synthesize: async () => {
      calls += 1;
      // The model took nearly the whole budget and then dropped
      clock.spend(84_000);
      throw new SpeechUnreachable('timed out');
    },
  });

  assert.equal(calls, 1, 'there is no room for a second attempt, so none is made');
  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.reason, 'unreachable');
  assert.equal(tally.clips(day), 0, 'a block that was never made does not count');
});

test('a fast drop is retried with what is left of the budget', async () => {
  const day = pacificDay(WINTER_EVENING);
  const tally = fakeTally();
  const clock = fakeClock();
  const asked: Array<number | undefined> = [];
  let calls = 0;
  const result = await makeSpeechClip({
    text: 'A paragraph worth reading aloud.',
    voice: 'Kore',
    cap: 8,
    tally,
    now: WINTER_EVENING,
    budgetMs: 85_000,
    clock: clock.now,
    sleep: async () => { clock.spend(400); },
    synthesize: async (request) => {
      calls += 1;
      asked.push(request.timeoutMs);
      if (calls === 1) throw new SpeechUnreachable('socket closed');
      return clip;
    },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(asked, [85_000, 84_600], 'the retry gets the budget that is left, not a fresh one');
  assert.equal(tally.clips(day), 1);
});

test('the Pacific day turns at midnight Pacific, in both halves of the year', () => {
  // Winter is UTC−8: the day turns over at 08:00 UTC.
  assert.equal(pacificDay(Date.parse('2026-12-03T07:59:00Z')), '2026-12-02');
  assert.equal(pacificDay(Date.parse('2026-12-03T08:00:00Z')), '2026-12-03');
  // Summer is UTC−7: the same midnight is 07:00 UTC.
  assert.equal(pacificDay(Date.parse('2026-07-01T06:59:00Z')), '2026-06-30');
  assert.equal(pacificDay(Date.parse('2026-07-01T07:00:00Z')), '2026-07-01');
});

test('audio tokens come from the modality breakdown when Google sends one', () => {
  assert.equal(speechAudioTokens({ output_tokens_by_modality: [{ modality: 'audio', tokens: 512 }], total_output_tokens: 512 }), 512);
  assert.equal(speechAudioTokens({ total_output_tokens: 300 }), 300);
  assert.equal(speechAudioTokens({}), 0);
});
