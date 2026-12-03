# 01: Probe the live free-tier quota and pin the cap

**What to build:** the real free-tier numbers for Gemini 3.8 Flash-Lite TTS on your own Google
project, written into the spec so the eight-clip cap stops being a guess. This ticket is the reason
no code depends on the quota yet.

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

- [ ] A Gemini API key exists in its own Google project, separate from the digest project
- [ ] One clip is made with the lite model, by hand or with a throwaway script, and heard
- [ ] The project's free-tier requests-per-minute and requests-per-day for that model are read in AI Studio and recorded in the spec
- [ ] A decision is recorded: does eight clips a day stand, and does the app's count move to Pacific days to match Google's reset
- [ ] It is recorded whether the free tier was available at all on that project, or whether verification was demanded
