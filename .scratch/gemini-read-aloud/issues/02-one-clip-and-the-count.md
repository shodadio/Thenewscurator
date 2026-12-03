# 02: Make one clip on the server, and count it

**What to build:** a route on our server that turns a block of text into a clip of speech and
returns it, counting against a daily allowance that nobody can spend past — including by opening
the page in ten tabs. The second half of this ticket is the allowance itself: the count, the refusal
and the tally.

**Blocked by:** 01 — the cap value waits on the real free-tier numbers

**Status:** ready-for-agent

- [ ] Posting text and a voice name returns playable audio for the Gemini 3.8 Flash-Lite TTS model
- [ ] The key is read on the server only; no response, log line or page ever carries it
- [ ] The day's clip count is kept in the server's existing usage tally and never in the browser
- [ ] The count turns over at midnight Pacific, not UTC, and the old bucket is pruned with the rest of the tally
- [ ] The ninth clip of the day is refused with 429, a plain message, and no call to Google
- [ ] A refusal from Google does not count against the allowance; an accepted clip counts once
- [ ] A dropped connection is retried once, then the caller is told plainly that the voice cannot speak this block
- [ ] The route carries the same per-minute call limit as the server's other routes
- [ ] Accepted clips add audio tokens to the tally with no money added
- [ ] Tests cover: one accepted clip counting once, the over-cap refusal, a provider refusal not counting, and the single retry
