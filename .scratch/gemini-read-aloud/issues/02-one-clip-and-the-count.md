# 02: Make one clip on the server, and count it

**What to build:** a route on our server that turns a block of text into a clip of speech and
returns it, counting against a daily allowance that nobody can spend past — including by opening
the page in ten tabs. The second half of this ticket is the allowance itself: the count, the refusal
and the tally.

**Blocked by:** 01 — the cap value waits on the real free-tier numbers (the default is 8 until they arrive)

**Status:** done

- [x] Posting text and a voice name returns playable audio for the Gemini 3.8 Flash-Lite TTS model
- [x] The key is read on the server only; no response, log line or page ever carries it
- [x] The day's clip count is kept in the server's existing usage tally and never in the browser
- [x] The count turns over at midnight Pacific, not UTC, and the old bucket is pruned with the rest of the tally
- [x] The ninth clip of the day is refused with 429, a plain message, and no call to Google
- [x] A refusal from Google does not count against the allowance; an accepted clip counts once
- [x] A dropped connection is retried once, then the caller is told plainly that the voice cannot speak this block
- [x] The route carries the same per-minute call limit as the server's other routes
- [x] Accepted clips add audio tokens to the tally with no money added
- [x] Tests cover: one accepted clip counting once, the over-cap refusal, a provider refusal not counting, and the single retry

## Notes

- The cap is the `SPEECH_DAILY_CLIPS` setting, defaulting to 8, so ticket 01's number can replace it
  without a code change. `0` turns the voice off.
- The route answers `X-Speech-Clips-Left` on every reply, so ticket 04 can show the count without a
  second request.
- One live clip was made on 3 December 2026: 48 words, 4.3 seconds to make, 17.6 seconds of speech,
  about 163 words a minute. Google reported no token counts in that reply, so the token half of the
  tally records 0 until it reports them.
