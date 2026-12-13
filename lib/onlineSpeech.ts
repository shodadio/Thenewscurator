// Playing a voice the server makes.
//
// The phone's voice arrives as an utterance and reports when it starts and ends. An online voice
// arrives as a short MP3, so it is played by an <audio> element instead. To the reading the two
// look the same: a sentence starts, it ends, the next one follows. The queue, the beat between
// sentences and the progress bar stay exactly where they were.

export const ONLINE_SPEECH_TIMEOUT_MS = 20_000;
// How many sentences are fetched while the current one plays, so the beat between two sentences
// is the reading's own pause and not a wait on the network.
export const ONLINE_SPEECH_PREFETCH = 3;
// Fetched clips are kept for the session: a paused reading, or a reader who goes back a paragraph,
// costs nothing the second time. The cap keeps a long queue from growing without bound.
export const ONLINE_SPEECH_CACHE_LIMIT = 200;

// A silent WAV. Playing it inside the tap unlocks the element, so a clip that arrives a moment
// later may start without another gesture — iOS refuses a clip on an element no tap has touched.
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=';

// What the reading does when a clip cannot be made. The free service has no promise behind it,
// so one failure is treated as the answer for this reading: the phone speaks the rest rather
// than waiting on a service that has just refused. Only a browser with no voice of its own has
// nothing to fall back to.
export type OnlineSpeechFallback = 'device' | 'stop';

export function speechFallbackAfterOnlineFailure(deviceVoiceAvailable: boolean): OnlineSpeechFallback {
  return deviceVoiceAvailable ? 'device' : 'stop';
}

export interface OnlineSpeechHandlers {
  onStart: () => void;
  onEnd: () => void;
  onError: () => void;
}

// The request the server reads. Kept here so the two sides cannot drift apart.
export function onlineSpeechBody(text: string, voice: string, rate: number): string {
  return JSON.stringify({ text, voice, rate });
}

export class OnlineSpeechPlayer {
  private cache = new Map<string, string>();
  private element: HTMLAudioElement | null = null;
  // The fetch behind the sentence being played, so a stop can drop it on its own.
  private current: AbortController | null = null;
  // Fetches for sentences not being played yet: harmless, and worth finishing.
  private prefetches = new Set<AbortController>();
  private generation = 0;
  private voice = '';
  private rate = 1;
  private unlocked = false;

  // One element for the whole session, made on first use: an element is only allowed to start a
  // clip later if a tap has already played it, and a new one per sentence would lose that.
  private audio(): HTMLAudioElement | null {
    // An element is all this needs; asking for the document as well would only tie the player to
    // a real page, and keep its failure path out of reach of a test.
    if (typeof Audio === 'undefined') return null;
    if (!this.element) {
      this.element = new Audio();
      this.element.preload = 'auto';
    }
    return this.element;
  }

  // Called inside the reader's tap, before the first sentence is asked for.
  unlock(): void {
    const audio = this.audio();
    if (!audio || this.unlocked) return;
    this.unlocked = true;
    audio.src = SILENT_WAV;
    const played = audio.play();
    if (played && typeof played.catch === 'function') played.catch(() => {});
  }

  // A different voice or pace makes every fetched clip wrong, so they go — including the ones
  // still being fetched, which would otherwise land in a cache that no longer applies.
  setOptions(voice: string, rate: number): void {
    if (voice === this.voice && rate === this.rate) return;
    this.halt();
    this.dropPrefetches();
    this.voice = voice;
    this.rate = rate;
    for (const url of this.cache.values()) URL.revokeObjectURL(url);
    this.cache.clear();
  }

  private key(text: string): string {
    return `${this.voice}|${this.rate}|${text}`;
  }

  private fetchClip(text: string, signal?: AbortSignal): Promise<string> {
    // The key is taken now, not when the clip arrives: a voice chosen while it was in flight must
    // not have the old voice's clip stored under the new one.
    const key = this.key(text);
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);

    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', cancel, { once: true });
    }
    this.prefetches.add(controller);
    const timer = setTimeout(cancel, ONLINE_SPEECH_TIMEOUT_MS);
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      this.prefetches.delete(controller);
    };

    return fetch('/api/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: onlineSpeechBody(text, this.voice, this.rate),
      signal: controller.signal,
    })
      .then(response => {
        if (!response.ok) throw new Error(`speech ${response.status}`);
        return response.blob();
      })
      .then(blob => {
        const url = URL.createObjectURL(blob);
        this.remember(key, url);
        return url;
      })
      .finally(done);
  }

  private remember(key: string, url: string): void {
    this.cache.set(key, url);
    while (this.cache.size > ONLINE_SPEECH_CACHE_LIMIT) {
      const oldest = this.cache.keys().next();
      if (oldest.done) break;
      const stale = this.cache.get(oldest.value);
      this.cache.delete(oldest.value);
      if (stale) URL.revokeObjectURL(stale);
    }
  }

  // The sentences that follow, fetched while the current one plays.
  prefetch(texts: string[]): void {
    for (const text of texts) {
      if (!text || this.cache.has(this.key(text))) continue;
      this.fetchClip(text).catch(() => {});
    }
  }

  play(text: string, handlers: OnlineSpeechHandlers): void {
    this.halt();
    const audio = this.audio();
    if (!audio) {
      handlers.onError();
      return;
    }

    const generation = this.generation;
    const controller = new AbortController();
    this.current = controller;
    const live = () => generation === this.generation;

    this.fetchClip(text, controller.signal)
      .then(url => {
        if (!live()) return null;
        audio.onended = () => {
          if (live()) handlers.onEnd();
        };
        audio.onerror = () => {
          if (live()) handlers.onError();
        };
        audio.src = url;
        return audio.play().then(() => {
          if (live()) handlers.onStart();
        });
      })
      .catch(() => {
        if (live()) handlers.onError();
      });
  }

  pause(): void {
    this.element?.pause();
  }

  // True when a clip was paused and can carry on. False when the pause fell in the beat between
  // two sentences, where nothing is loaded and the queue must open the next sentence instead.
  resume(): boolean {
    const audio = this.element;
    if (!audio || !audio.src || audio.ended || audio.src.startsWith('data:')) return false;
    const played = audio.play();
    if (played && typeof played.catch === 'function') played.catch(() => {});
    return true;
  }

  // Stops the sentence being played, and keeps everything else: the clips already fetched and the
  // sentences still being fetched for what comes next. Aborting those would make the prefetch
  // pointless, because every new sentence starts by stopping the old one.
  halt(): void {
    const audio = this.element;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    this.generation += 1;
    this.current?.abort();
    this.current = null;
  }

  private dropPrefetches(): void {
    for (const controller of this.prefetches) controller.abort();
    this.prefetches.clear();
  }

  stop(): void {
    this.halt();
    this.dropPrefetches();
    for (const url of this.cache.values()) URL.revokeObjectURL(url);
    this.cache.clear();
  }
}
