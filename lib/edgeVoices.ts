// The Microsoft voices the app can borrow from its own server.
//
// The phone's voice is whatever that phone happens to have: on an iPhone that is often the
// compact one, which reads news in a thin, clipped voice. These voices are made on the server
// instead, so every device hears the same calm reader. They cost nothing to use.
//
// The table lives here rather than in the screen so that the saved choice, the picker and the
// server route all read from one list: a voice the screen offers cannot be one the server refuses.

export interface EdgeVoice {
  id: string;
  name: string;
  note: string;
}

export const EDGE_VOICES: EdgeVoice[] = [
  { id: 'en-GB-SoniaNeural', name: 'Sonia', note: 'British' },
  { id: 'en-US-AriaNeural', name: 'Aria', note: 'American' },
  { id: 'en-GB-RyanNeural', name: 'Ryan', note: 'British man' },
  { id: 'en-US-GuyNeural', name: 'Guy', note: 'American man' },
];

export const EDGE_VOICE_DEFAULT = EDGE_VOICES[0].id;

// The chosen voice is one string in the same store as the device voices, so an online voice is
// told apart by a prefix rather than by a second setting to keep in step.
export const ONLINE_SPEECH_PREFIX = 'online:';

// How fast an online voice reads. The same range the speed slider offers, because the signal is
// the same one: the reader chose a pace and it should not change with the voice.
export const EDGE_RATE_MIN = 0.7;
export const EDGE_RATE_MAX = 1.5;

export function isOnlineSpeechVoice(preference: string): boolean {
  return typeof preference === 'string' && preference.startsWith(ONLINE_SPEECH_PREFIX);
}

// The voice id inside a saved choice. A choice the table no longer knows is answered with the
// default rather than left silent.
export function edgeVoiceId(preference: string): string {
  if (!isOnlineSpeechVoice(preference)) return '';
  const id = preference.slice(ONLINE_SPEECH_PREFIX.length);
  return EDGE_VOICES.some(voice => voice.id === id) ? id : EDGE_VOICE_DEFAULT;
}

export function edgeVoiceLabel(id: string): string {
  return EDGE_VOICES.find(voice => voice.id === id)?.name || EDGE_VOICES[0].name;
}

// A rate from the client, held inside the range the slider offers. Anything outside it is the
// caller's mistake, not something to pass on to the voice.
export function clampEdgeRate(rate: unknown, fallback: number): number {
  const value = Number(rate);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(EDGE_RATE_MAX, Math.max(EDGE_RATE_MIN, value));
}
