// Read-aloud choices that outlive a session: which engine speaks, which voice, and what to
// say about a downloaded voice. Kept apart from the screen so the wording can be tested.
import type { KokoroDevice, KokoroVoice } from './kokoroVoices';
import { kokoroDownloadMb } from './kokoroVoices';
import type { PiperVoice } from './piperVoices';
import { SPEECH_DEFAULT_VOICE, SPEECH_VOICES, type SpeechVoice } from './speechClip';

// The device's own voice, a neural voice loaded once and kept (Piper's small downloaded model, or
// Kokoro's much better and much larger one), or Gemini, which is made on our server a block at a
// time and needs only a connection.
export type SpeechEngine = 'device' | 'piper' | 'kokoro' | 'gemini';

export type VoiceDownloadStatus = 'idle' | 'checking' | 'downloading' | 'ready' | 'unsupported' | 'error';

export interface VoiceDownloadState {
  status: VoiceDownloadStatus;
  progress: number;
  error?: string;
}

// Just under normal pace, which is what a reader listening for ten minutes prefers
export const SPEECH_RATE_DEFAULT = 0.95;
export const SPEECH_RATE_MIN = 0.7;
export const SPEECH_RATE_MAX = 1.5;

// Where listening stopped in each piece, so reopening it carries on from the same sentence
// instead of the top. Kept by article id, pruned by age rather than by queue membership.
export const SPEECH_POSITION_STORAGE_KEY = 'curator_speech_position';
export const SPEECH_POSITION_LIMIT = 24;

export interface SpeechPosition {
  // The sentence to start from, and how many sentences the queue had when it was saved. A queue
  // of a different length means the text changed under it, and the top is then the honest start.
  index: number;
  total: number;
  // The rendered paragraph it belonged to, for putting the reader back where it was
  paragraph: number;
  at: number;
}

export type SpeechPositions = Record<string, SpeechPosition>;

export const SPEECH_ENGINE_STORAGE_KEY = 'curator_speech_engine';
export const SPEECH_PIPER_VOICE_STORAGE_KEY = 'curator_speech_piper_voice';
export const SPEECH_KOKORO_VOICE_STORAGE_KEY = 'curator_speech_kokoro_voice';
export const SPEECH_GEMINI_VOICE_STORAGE_KEY = 'curator_speech_gemini_voice';

// Whether the next piece starts on the device voice: the run already stepped aside from the
// chosen voice (it refused an earlier piece, and retrying a dead key at every article is the
// stutter that kept breaking the run), or the neural voice was never loaded. A fresh tap on
// Listen always retries the chosen voice, so a failed voice fixed mid-run comes back on the next
// piece the reader starts themselves.
export function carrySpeechFallback(keepFallback: boolean, engine: SpeechEngine, neuralReady: boolean): boolean {
  return keepFallback || (engine !== 'device' && !neuralReady);
}

function validSpeechPosition(value: unknown): SpeechPosition | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as Partial<SpeechPosition>;
  const index = Number(entry.index);
  const total = Number(entry.total);
  const paragraph = Number(entry.paragraph);
  const at = Number(entry.at);
  if (!Number.isInteger(index) || !Number.isInteger(total) || !Number.isInteger(paragraph)) return null;
  if (!Number.isFinite(at)) return null;
  if (index < 0 || total <= 0 || index >= total || paragraph < -1) return null;
  return { index, total, paragraph, at };
}

// A stored map is only ever as trustworthy as the build that wrote it: anything malformed is
// dropped rather than allowed to send the voice to a sentence that no longer exists.
export function readSpeechPositions(raw: string | null): SpeechPositions {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

  const positions: SpeechPositions = {};
  for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
    const entry = validSpeechPosition(value);
    if (id && entry) positions[id] = entry;
  }
  return positions;
}

// Newest first when the map outgrows its limit, so the pieces being listened to now keep their
// place and the ones from a month ago lose it.
export function rememberSpeechPosition(
  positions: SpeechPositions,
  id: string,
  place: { index: number; total: number; paragraph: number; at?: number },
): SpeechPositions {
  if (!id) return positions;
  const entry = validSpeechPosition({ ...place, at: place.at ?? Date.now() });
  if (!entry) return positions;

  const next: SpeechPositions = { ...positions, [id]: entry };
  const ids = Object.keys(next);
  if (ids.length <= SPEECH_POSITION_LIMIT) return next;
  ids.sort((a, b) => next[b].at - next[a].at);
  for (const stale of ids.slice(SPEECH_POSITION_LIMIT)) delete next[stale];
  return next;
}

export function forgetSpeechPosition(positions: SpeechPositions, id: string): SpeechPositions {
  if (!positions[id]) return positions;
  const next = { ...positions };
  delete next[id];
  return next;
}

// The sentence to start from, or the top when there is nothing usable to resume.
export function resumeSpeechIndex(positions: SpeechPositions, id: string, total: number): number {
  const saved = positions[id];
  if (!saved || saved.total !== total) return 0;
  return saved.index > 0 && saved.index < total ? saved.index : 0;
}

// The pieces a listening run may continue into when one ends: the rest of the edition after it,
// then the ones before it, so a run started halfway through still covers the whole edition.
// Finished pieces are skipped and the piece that just ended never comes back.
export function nextUnreadPieces(
  orderedIds: string[],
  currentId: string,
  isFinished: (id: string) => boolean,
): string[] {
  const from = orderedIds.indexOf(currentId);
  if (from === -1) return [];
  return [...orderedIds.slice(from + 1), ...orderedIds.slice(0, from)]
    .filter(id => id !== currentId && !isFinished(id));
}

// Which of Google's three voices Settings last chose. Anything unrecognised — an older build, a
// hand-edited value, a voice Google retires — falls back to Kore rather than to a request that
// would be refused.
export function geminiVoiceFrom(value: unknown): SpeechVoice {
  const wanted = String(value ?? '').trim().toLowerCase();
  return SPEECH_VOICES.find(voice => voice.toLowerCase() === wanted) ?? SPEECH_DEFAULT_VOICE;
}

// What each of those voices sounds like, in the few words the panel has room for.
export function geminiVoiceNote(voice: SpeechVoice): string {
  switch (voice) {
    case 'Puck':
      return 'upbeat and quick';
    case 'Charon':
      return 'calmer and deeper';
    default:
      return 'firm and clear';
  }
}

const NUMBER_WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

// "7 of eight clips left today", and the day Google counts by, so the number is never a surprise.
// A cap beyond the words above is written as its digits rather than guessed at.
export function speechAllowanceLabel(clipsLeft: number, cap: number): string {
  const left = Math.max(0, Math.trunc(Number(clipsLeft) || 0));
  const total = Math.max(1, Math.trunc(Number(cap) || 1));
  const count = NUMBER_WORDS[total] ?? String(total);
  return `${left} of ${count} ${total === 1 ? 'clip' : 'clips'} left today. The count starts again at midnight Pacific.`;
}

// Whether this deployment can speak at all, said before the reader taps Listen. A server without
// the speech key refuses every block, and until now the only place that was written down was the
// server log. `null` means Settings has not heard back yet, so it stays quiet rather than guess.
export function speechKeyNote(hasKey: boolean | null | undefined): string | null {
  if (hasKey === true) return 'This server has its speech key.';
  if (hasKey === false) {
    return 'This server has no speech key, so the Gemini voice cannot read yet. The other voices still work.';
  }
  return null;
}

// What the reader is told about the downloaded voice, in every state it can be in.
export function piperStatusLabel(state: VoiceDownloadState, voice: PiperVoice): string {
  switch (state.status) {
    case 'checking':
      return 'Checking this device…';
    case 'downloading':
      return `Downloading ${Math.round(state.progress * 100)}% — keep this page open.`;
    case 'ready':
      return `Ready on this device: ${voice.sizeMb} MB stored, so reading works with no connection.`;
    case 'unsupported':
      return 'This browser cannot keep a downloaded voice, so the device voice is used.';
    case 'error':
      return state.error || 'The download did not finish.';
    default:
      return 'Not downloaded yet — the device voice reads aloud until it is.';
  }
}

// What the reader is told about Kokoro, in every state it can be in. It keeps itself for the
// session rather than in this origin's files, so "loaded" is the honest word, and the backend it
// landed on decides whether a reading can keep up.
export function kokoroStatusLabel(state: VoiceDownloadState, voice: KokoroVoice, device: KokoroDevice | null): string {
  switch (state.status) {
    case 'checking':
      return 'Checking this device…';
    case 'downloading':
      return `Loading Kokoro — ${Math.round(state.progress * 100)}%. Keep this page open.`;
    case 'ready':
      return device === 'webgpu'
        ? `Ready: ${voice.label} on the graphics card. Fast enough to keep a reading going.`
        : `Ready: ${voice.label} on the processor — slower than a reading, so expect pauses.`;
    case 'error':
      return state.error || 'The Kokoro voice did not load.';
    default:
      return `Not loaded yet — the first reading fetches about ${kokoroDownloadMb(device)} MB and keeps it.`;
  }
}
