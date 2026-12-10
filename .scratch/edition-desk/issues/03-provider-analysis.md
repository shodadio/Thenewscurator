# 03: Provider analysis for voice, framing, and translation

**What to build:** Add provider-backed analysis for the desk: summaries, actual voice extraction where opinion/leader text is available, clearly labelled inference from coverage where it is not, and translation of non-English items with original links. Keep actual voice and inference separate, and never present a headline-only item as an editorial.

**Blocked by:** 02: Real desk build request.

**Status:** ready-for-agent

- [ ] Provider configuration works through the app's existing OpenAI-compatible provider settings.
- [ ] Actual voice is shown only with usable text and a source/date; otherwise the card says no voice is available.
- [ ] Framing is always labelled as an inference, not an editorial.
- [ ] Translation is marked, and the original title/link is available.
- [ ] Partial provider failure falls back to explicit no-voice/no-translation states rather than silent guesses.
- [ ] Tests cover the analysis response mapping and the voice/inference rules; typecheck, lint, and the existing suite pass.