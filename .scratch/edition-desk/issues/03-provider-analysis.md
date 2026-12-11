# 03: Provider analysis for voice, framing, and translation

**What to build:** Add provider-backed analysis for the desk: summaries, actual voice extraction where opinion/leader text is available, clearly labelled inference from coverage where it is not, and translation of non-English items with original links. Keep actual voice and inference separate, and never present a headline-only item as an editorial.

**Blocked by:** 02: Real desk build request.

**Status:** done

- [x] Provider configuration works through the app's existing OpenAI-compatible provider settings.
- [x] Actual voice is shown only with usable text and a source/date; otherwise the card says no voice is available.
- [x] Framing is always labelled as an inference, not an editorial.
- [x] Translation is marked, and the original title/link is available.
- [x] Partial provider failure falls back to explicit no-voice/no-translation states rather than silent guesses.
- [x] Tests cover the analysis response mapping and the voice/inference rules; typecheck, lint, and the existing suite pass.

## Comments

- The desk now sends the same provider settings as the digest (`provider`, `apiKey`, `baseUrl`, `model`) and uses them for “why it matters”, framing, and contrasts. If the provider fails or returns no usable update, the edition stays coverage-only with a warning; it never presents a guess as analysis.
- Actual voice is still limited to opinion/leader text present in the supplied feed text. A provider reply now needs both text and a date; an undated voice is dropped rather than shown as an editorial.
- Translation is enabled through the digest provider. A non-English lead carries an English headline and summary, while the published headline stays on the card and the link opens the original. Without a provider, or when the provider skips a lead, the card keeps the original and says the translation needs the digest provider. A missing translation is reported as a warning, never filled with an English guess.