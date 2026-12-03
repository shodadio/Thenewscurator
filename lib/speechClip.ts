// One clip of Gemini speech, and the day's allowance that keeps a public route from spending the
// key. Counting lives here rather than in the route so a refusal, a dropped connection and the
// retry can all be watched in a test, with no network and no key.

export const SPEECH_MODEL = 'gemini-3.8-flash-lite-tts';

// The three voices chosen from Google's thirty prebuilt ones: a firm female reader, an upbeat
// male reader, and a calmer male one.
export const SPEECH_VOICES = ['Kore', 'Puck', 'Charon'] as const;
export type SpeechVoice = (typeof SPEECH_VOICES)[number];
export const SPEECH_DEFAULT_VOICE: SpeechVoice = 'Kore';

// One request per block, and a block is about 600 words; this ceiling only stops a caller posting
// something that is not a block.
export const SPEECH_MAX_CHARS = 9_000;

export const SPEECH_DEFAULT_DAILY_CLIPS = 8;

// "Hear this voice" reads this and nothing else. One short sentence means a preview spends a clip
// once rather than once per press: the route keeps the clip it made for each voice.
export const SPEECH_PREVIEW_TEXT = 'The News Curator. Your reading, read aloud, in a voice made for listening.';

export function asSpeechVoice(value: unknown): SpeechVoice {
  const wanted = String(value ?? '').trim().toLowerCase();
  return SPEECH_VOICES.find(voice => voice.toLowerCase() === wanted) ?? SPEECH_DEFAULT_VOICE;
}

// Google's free speech quota turns over at midnight Pacific, so "today" is read from the clock
// that moves: 08:00 UTC in winter, 07:00 in summer. Read through the zone name rather than a fixed
// offset, because the offset itself changes twice a year.
export function pacificDay(at: number = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(at));
  const read = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return `${read('year')}-${read('month')}-${read('day')}`;
}

// The tally, as the route keeps it: how many clips a Pacific day has already made, and a way to
// put one back when Google refused to make it.
export interface SpeechTally {
  clips: (day: string) => number;
  add: (day: string, patch: { clips?: number; audioTokens?: number }) => void;
}

// Google said no. Never retried: a refusal is the same answer the second time. `kind` splits the
// answers a reader can act on from the one they cannot — no key on this server, and a limit on how
// often Google will make a clip — so the sentence shown names the cause instead of all of them.
export type SpeechRefusalKind = 'no-key' | 'limited' | 'refused';

export class SpeechRefusal extends Error {
  kind: SpeechRefusalKind;

  constructor(message: string, kind: SpeechRefusalKind = 'refused') {
    super(message);
    this.kind = kind;
  }
}

// The connection dropped, timed out, or answered without audio. Retried once.
export class SpeechUnreachable extends Error {}

export interface SpeechClip {
  audio: Buffer;
  audioTokens?: number;
}

export type SpeechResult =
  | { ok: true; audio: Buffer; audioTokens: number; clipsLeft: number }
  | {
      ok: false;
      reason: 'empty' | 'too-long' | 'over-allowance' | 'refused' | 'unreachable';
      message: string;
      // What actually went wrong, for the server log. The reader only ever sees `message`.
      detail?: string;
      clipsLeft: number;
    };

const allowanceMessage = (cap: number) =>
  `The Gemini voice has used its ${cap} clip${cap === 1 ? '' : 's'} for today. It starts again at midnight Pacific.`;

// How many of a clip's tokens were audio. The speech model answers in one modality, so the total
// output is the audio when Google gives no breakdown.
export function speechAudioTokens(usage: any): number {
  const byModality = usage?.output_tokens_by_modality ?? usage?.outputTokensByModality;
  if (Array.isArray(byModality)) {
    const audio = byModality.find((entry: any) => /audio/i.test(String(entry?.modality ?? entry?.type ?? '')));
    const tokens = Number(audio?.tokens ?? audio?.token_count);
    if (Number.isFinite(tokens) && tokens > 0) return tokens;
  }
  const total = Number(usage?.total_output_tokens ?? usage?.totalOutputTokens);
  return Number.isFinite(total) && total > 0 ? total : 0;
}

// How little of the budget has to be left before another attempt is worth making. A dropped socket
// fails in milliseconds, so the retry usually has nearly the whole budget to itself; an attempt that
// burned the budget by being slow has nothing left to try again with.
export const SPEECH_RETRY_FLOOR_MS = 5_000;

export interface SpeechRequest {
  text: string;
  voice: string;
  cap: number;
  tally: SpeechTally;
  // Each attempt is told how long it may take, so the model call and the route's own deadline
  // cannot disagree: a slow block is cut only when the budget is spent, never at a fixed number.
  synthesize: (request: { text: string; voice: SpeechVoice; timeoutMs?: number }) => Promise<SpeechClip>;
  now?: number;
  retryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  // The whole request, retry and the pause between attempts included.
  budgetMs?: number;
  // Injected so a test can spend the budget without waiting for it.
  clock?: () => number;
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// One clip, or the plain reason there is none. The clip is counted before Google is called, so ten
// tabs cannot overspend together; a clip Google refused is put back, so the count only ever
// carries clips that were actually made.
export async function makeSpeechClip(options: SpeechRequest): Promise<SpeechResult> {
  const text = options.text.trim();
  const day = pacificDay(options.now);
  const cap = Math.max(0, Math.trunc(options.cap));
  const used = Math.max(0, options.tally.clips(day));
  const clipsLeft = Math.max(0, cap - used);

  if (!text) return { ok: false, reason: 'empty', message: 'There is no text to read.', clipsLeft };
  if (text.length > SPEECH_MAX_CHARS) {
    return { ok: false, reason: 'too-long', message: 'That block is too long to read as one clip.', clipsLeft };
  }
  if (used >= cap) return { ok: false, reason: 'over-allowance', message: allowanceMessage(cap), clipsLeft };

  const voice = asSpeechVoice(options.voice);
  const sleep = options.sleep ?? wait;
  const clock = options.clock ?? Date.now;
  const budgetMs = Math.max(0, Math.trunc(options.budgetMs ?? 0));
  const startedAt = clock();
  // No budget means no deadline: the caller has already bounded the work some other way.
  const remainingMs = () => (budgetMs > 0 ? Math.max(0, budgetMs - (clock() - startedAt)) : Number.POSITIVE_INFINITY);

  options.tally.add(day, { clips: 1 });

  let retried = false;
  for (;;) {
    const leftMs = remainingMs();
    if (leftMs <= 0) {
      options.tally.add(day, { clips: -1 });
      return {
        ok: false,
        reason: 'unreachable',
        message: 'The Gemini voice ran out of time making that block.',
        detail: `budget of ${budgetMs} ms spent`,
        clipsLeft,
      };
    }

    try {
      const clip = await options.synthesize({
        text,
        voice,
        timeoutMs: Number.isFinite(leftMs) ? leftMs : undefined,
      });
      const audioTokens = Math.max(0, Number(clip.audioTokens) || 0);
      if (audioTokens > 0) options.tally.add(day, { audioTokens });
      return { ok: true, audio: clip.audio, audioTokens, clipsLeft: Math.max(0, cap - used - 1) };
    } catch (error) {
      const refusal = error instanceof SpeechRefusal;
      // A second attempt is only worth making if there is time for it to finish
      if (!refusal && !retried && remainingMs() > SPEECH_RETRY_FLOOR_MS) {
        retried = true;
        await sleep(options.retryDelayMs ?? 400);
        continue;
      }

      options.tally.add(day, { clips: -1 });
      const detail = error instanceof Error ? error.message : String(error ?? 'no error given');
      if (!refusal) {
        return { ok: false, reason: 'unreachable', message: 'The Gemini voice could not be reached.', detail, clipsLeft };
      }
      // The reader sees one sentence, so it has to be the true one: a key the server never got is
      // not the same trouble as Google asking us to wait, and neither is worth the same advice.
      const kind = (error as SpeechRefusal).kind ?? 'refused';
      return {
        ok: false,
        reason: 'refused',
        message: kind === 'no-key'
          ? 'The Gemini voice is not set up on this server yet.'
          : kind === 'limited'
            ? 'Google is limiting how often it will make the Gemini voice right now.'
            : 'The Gemini voice cannot read this block right now.',
        detail,
        clipsLeft,
      };
    }
  }
}
