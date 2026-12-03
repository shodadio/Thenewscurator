# Gemini as a fourth read-aloud voice

Status: idea. Feeds `/grill-with-docs` → `/to-spec` → `/to-tickets`. No code until the spec is agreed.

## Problem

The reader has three voices: the device's own, a downloaded Piper voice, and Kokoro. All three run
on the phone. None of them sounds like a broadcast reader, and the device voice — the instant one —
is the one people hear on a new phone. Google's speech models are free to try on AI Studio and
sound markedly better.

## Shape

- A fourth engine, "Gemini", beside This device, Downloaded and Kokoro, in Settings.
- The reading is made when the reader taps Listen: one request per block of text, sent from our
  server, never from the browser.
- Clip kept for the session, so a second listen of the same piece costs nothing.
- Any refusal — daily cap reached, Google's quota spent, network gone, no key — hands the reading
  to the device voice from where it is, with a plain sentence saying why. That hand-over already
  exists for the other two neural voices.
- Playback speed stays ours: it is applied to the clip, so no re-request.

## How a long article is split

Google's ceilings per request are 8,192 input tokens and 16,384 output tokens. The output ceiling
binds first: 16,384 audio tokens is about eleven minutes of speech, roughly 1,600 words.

- Split at paragraph boundaries, packing paragraphs into blocks of about **1,200 words** — headroom
  under the eleven minutes, because a slow voice reads fewer words a minute.
- A paragraph over the budget on its own is split at sentence boundaries; never mid-sentence.
- One block, one request, one clip. Clips play back to back with the pause already used between
  paragraphs.
- At most **four blocks per article**. A piece longer than that stops after the fourth with a plain
  message rather than a silent cut, so the daily allowance cannot be drained by one piece.
- 1,200 words is about 1,600 tokens, well under the input ceiling, so the input side needs no work.

## The daily cap, counted on the server

The cap must not live in the browser: the route is public, and a browser-side counter can be reset
or skipped by anyone who opens the page.

- Reuse the server's existing daily tally (the file it already writes for spend): add a clip count
  to today's entry.
- The route checks the count, then increments it on Google's success. Over the cap, it answers 429
  with a plain message and never calls Google, so the key cannot be spent past the cap by any
  number of tabs, browsers or people.
- A Google refusal does not increment: no audio was made and nothing was charged.
- Cap value from the server's own environment (`TTS_DAILY_CLIPS`), default twelve clips — about two
  hours of speech a day, roughly a commute's worth of reading. Changing it is a restart, not a
  release.
- Day boundary: the existing tally uses UTC days, so the cap resets at UTC midnight. Google's own
  daily quota resets at midnight Pacific, so keep the app's cap below Google's — the app cap is the
  one that has to hold first.
- The route keeps the same per-minute call limit the server already applies to its other routes, so
  a burst cannot slip past the daily check.

## What the reader is told

Settings, under the engine: that this voice needs a connection, that the article's text is sent to
Google, that the free tier keeps what it is sent, and how many clips are left today.

## Out of scope

Streaming audio, per-sentence gaps (a clip is one piece), voice previews, custom or designed voices,
and any change to the three existing engines.

## Decisions still open (yours)

1. Twelve clips a day, or another number.
2. Free tier, with its training on article text, or paid only.
3. Whether the key is the server's existing Gemini key or a separate one.

## Notes

- The exact free-tier quota is per project and only visible in AI Studio; no document states it. The
  server cap is what the app can promise; Google's refusal is what the device-voice hand-over covers.
- Source of the ceilings: Gemini speech-generation docs, read 3 December 2026.
