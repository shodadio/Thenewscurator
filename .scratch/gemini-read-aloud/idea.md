# Gemini as a fourth read-aloud voice

Status: grilled, then specced. The agreed plan is `spec.md`, split into `issues/`. No code has been
written against it yet.

## Problem

The reader has three voices: the device's own, a downloaded Piper voice, and Kokoro. All three run
on the phone. None of them sounds like a broadcast reader, and the device voice — the instant one —
is the one people hear on a new phone. Google's speech models sound markedly better and are free to
use on AI Studio.

## Shape

- A fourth engine called **Gemini**, beside This device, Downloaded and Kokoro.
- The reading is made when the reader taps Listen: one request per block of text, sent from our
  server, never from the browser.
- Clip kept for the session, so a second listen of the same piece costs nothing.
- Playback speed stays ours: it is applied to the clip, so no re-request.
- The words sent are the same speech script the device voice reads, so switching voices never
  changes what you hear.
- Listening never carries into the next piece: a new article always starts with a tap.
- No voice previews: a preview is a clip against the allowance.

## The voice

- Model: **Gemini 3.8 Flash-Lite TTS only** — Google names it for read-aloud work.
- Three voices: **Kore** (firm) by default, **Puck** (upbeat) and **Charon** (informative).
  All three confirmed against Google's 30 prebuilt voices on 3 December 2026.

## How a long article is split

Google's ceilings per request are 8,192 input tokens and 16,384 output tokens. The output ceiling
binds first: 16,384 audio tokens is about eleven minutes of speech, roughly 1,600 words.

- Split at paragraph boundaries, packing paragraphs into blocks of about **1,200 words** — headroom
  under the eleven minutes, because a slow voice reads fewer words a minute.
- A paragraph over the budget on its own is split at sentence boundaries; never mid-sentence.
- One block, one request, one clip. Clips play back to back with the pause already used between
  paragraphs.
- At most **four blocks per article**. Past the fourth, the reading carries on in the device voice
  to the end, with a plain sentence saying why, so one piece cannot drain the allowance.
- 1,200 words is about 1,600 tokens, well under the input ceiling, so the input side needs no work.

## The daily allowance, counted on the server

The cap must not live in the browser: the route is public, and a browser-side counter can be reset
or skipped by anyone who opens the page.

- **Eight clips a day**, about an hour of listening. With no paid backstop, the app's cap has to be
  the one that holds first, before Google's own quota can refuse.
- Reuse the server's existing daily tally (the file it already writes for spend): add a clip count
  to today's entry.
- The route checks the count, then increments it on Google's success. Over the cap it answers 429
  with a plain message and never calls Google, so the key cannot be spent past the cap by any number
  of tabs, browsers or people.
- A Google refusal does not increment: no audio was made and nothing was charged.
- One retry on a dropped connection, then the device voice takes over. A refusal is never retried.
- Reset at **UTC midnight**, matching the tally the server already keeps; the panel says so.
- The route keeps the same per-minute call limit the server already applies to its other routes.
- Free-tier clips add tokens to the tally with **no money line**: honest while it is free, and the
  number appears if Google ever starts charging.

## The key

- Its own key, falling back to the digest key when unset, so a spent speech quota cannot take out
  digests and vice versa.
- The key never reaches the browser.

## When it cannot speak

- The engine stays in the panel and explains; a setting that vanishes looks like a bug.
- A failed clip hands the reading to the device voice at **the exact sentence it stopped at**.
- The first clip of a piece shows the Listen button busy with "Making the first clip…"; later clips
  are made while the one before plays.

## What the reader is told

One always-visible line under the engine: it needs a connection, the text goes to Google, and the
free tier keeps what it is sent. Beside it, "five of eight clips left today". UTC reset named.

## Out of scope

Streaming audio, per-sentence gaps (a clip is one piece), voice previews, custom or designed voices,
a paid tier, carrying on into the next article, and any change to the three existing engines.

## Notes

- The exact free-tier quota is per project and only visible in AI Studio; no document states it. The
  server cap is what the app can promise; Google's refusal is what the hand-over covers.
- Source of the ceilings and voices: Gemini speech-generation docs, read 3 December 2026.
