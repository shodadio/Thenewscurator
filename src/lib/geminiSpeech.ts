// The page's side of the Gemini voice: one block of text to the server's speech route, and the
// clip kept for the session so listening to the same piece again costs nothing. The key stays on
// the server; nothing here knows it exists.
import { SPEECH_DEFAULT_VOICE } from '../../lib/speechClip';

// The voice this build reads in. Settings offers the other two in ticket 04; until then the
// reading uses the same default the route does.
export const GEMINI_VOICE = SPEECH_DEFAULT_VOICE;

export const GEMINI_VOICE_LABEL = 'Gemini';

// Six blocks is one whole article plus the start of the next: enough that a second listen of a
// piece makes no request, few enough that a phone keeps its memory.
export const GEMINI_CLIP_CACHE_LIMIT = 6;

const clipCache = new Map<string, Blob>();
const clipKey = (voice: string, text: string) => `${voice}|${text}`;

export function cachedSpeechClip(voice: string, text: string): Blob | null {
  return clipCache.get(clipKey(voice, text)) ?? null;
}

export function keepSpeechClip(voice: string, text: string, blob: Blob): void {
  const key = clipKey(voice, text);
  // Re-inserting moves the block to the end, so the oldest clip is the one evicted
  clipCache.delete(key);
  clipCache.set(key, blob);
  while (clipCache.size > GEMINI_CLIP_CACHE_LIMIT) {
    const oldest = clipCache.keys().next().value;
    if (oldest === undefined) break;
    clipCache.delete(oldest);
  }
}

export function clearSpeechClips(): void {
  clipCache.clear();
  previewCache.clear();
}

// One preview clip per voice, kept for the session: the server keeps its own copy, so this only
// saves the round trip when a reader presses "Hear this voice" twice.
const previewCache = new Map<string, Blob>();

// The route answered with its own sentence — the allowance is out, or the block was refused. It
// is fit to show as it stands, so the reading says it rather than a generic hand-over line.
export class SpeechClipRefused extends Error {}

// One block, or the reason there is none in the reader's words: the route answers with the count
// left and, when it refuses, with a sentence already fit to show.
export async function requestSpeechClip(text: string, voice: string = GEMINI_VOICE): Promise<Blob> {
  const response = await fetch('/api/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice }),
  });

  if (!response.ok) {
    let reason = 'The Gemini voice could not make that part.';
    try {
      const answer = await response.json();
      if (answer && typeof answer.error === 'string' && answer.error.trim()) reason = answer.error.trim();
    } catch {
      // A proxy or an outage answers with nothing readable; the plain sentence stands
    }
    throw new SpeechClipRefused(reason);
  }

  const clip = await response.blob();
  if (clip.size === 0) throw new Error('The Gemini voice returned no audio.');
  return clip;
}

// The preview sentence rather than a block of a piece: the route answers with its one short clip,
// so hearing the voice costs the day's allowance once rather than once per press.
export async function requestSpeechPreview(voice: string = GEMINI_VOICE): Promise<Blob> {
  const cached = previewCache.get(voice);
  if (cached) return cached;

  const response = await fetch('/api/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice, preview: true }),
  });

  if (!response.ok) {
    let reason = 'The Gemini voice could not make a preview.';
    try {
      const answer = await response.json();
      if (answer && typeof answer.error === 'string' && answer.error.trim()) reason = answer.error.trim();
    } catch {
      // A proxy or an outage answers with nothing readable; the plain sentence stands
    }
    throw new SpeechClipRefused(reason);
  }

  const clip = await response.blob();
  if (clip.size === 0) throw new Error('The Gemini voice returned no audio.');
  previewCache.set(voice, clip);
  return clip;
}
