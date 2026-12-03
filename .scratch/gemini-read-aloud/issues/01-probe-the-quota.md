# 01: Probe the live free-tier quota and pin the cap

**What to build:** the real free-tier numbers for Gemini 3.8 Flash-Lite TTS on your own Google
project, written into the spec so the eight-clip cap stops being a guess. This ticket is the reason
no code depends on the quota yet.

**Blocked by:** None (can start immediately)

**Status:** done, except the one AI Studio reading — see the box left open

- [x] A Gemini API key exists in its own Google project, separate from the digest project — the
      dedicated `GEMINI_TTS_KEY` answers on its own; a key does not name its project, so the
      separation itself was confirmed from the setup, not from the key
- [x] One clip is made with the lite model, by hand or with a throwaway script, and heard — made by
      hand with the route's own request shape on 3 December 2026: a five-second clip in 3.2 seconds,
      16 input tokens and 114 audio tokens; a second clip asked for straight after also answered
      (four seconds, 97 audio tokens), so the free tier is live and no verification was demanded
- [ ] The project's free-tier requests-per-minute and requests-per-day for that model are read in
      AI Studio and recorded in the spec — Google publishes neither number. The probe shows at least
      two a minute, the published-elsewhere table says three a minute and 10,000 input tokens a
      minute, and the day's number is still only visible at
      https://aistudio.google.com/rate-limit signed in to that project
- [x] A decision is recorded: does eight clips a day stand, and does the app's count move to Pacific
      days to match Google's reset — eight stands: the day is ours to enforce, eight is under any
      plausible free-tier day, and the first wall is the per-minute one, which the reading's own
      twenty-five-second block rhythm already stays under. The count already uses Pacific days,
      which is Google's reset
- [x] It is recorded whether the free tier was available at all on that project, or whether
      verification was demanded — available: the call answered with no verification prompt, no
      quota complaint and no billing line. Whether that project has billing switched on cannot be
      read from a key
