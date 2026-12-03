# Gemini as a fourth read-aloud voice — spec

Written from the grilled decisions in `idea.md`. No code has been written against it yet; ticket 01
exists to settle the one number the spec cannot state.

## Problem Statement

The reader offers three voices: this device's own, a downloaded Piper voice, and Kokoro. The two
good ones cost a download of tens or hundreds of megabytes, and on a new phone the voice you hear
first is the robotic one the device ships. Google's speech models sound markedly better, are free
to use on AI Studio, and need no download — only a connection.

## Solution

A fourth read-aloud engine, **Gemini**, which makes the speech on our server one block of text at a
time and hands the reading to the device voice the moment it cannot. A server-side daily allowance
of eight clips keeps a public route from spending the key, and Settings says plainly what the voice
needs, what it sends away, and how much is left today.

## User Stories

1. As a reader on a new phone, I want a voice that sounds like a broadcast reader, so that listening does not sound like a machine reading a list.
2. As a reader, I want to choose that voice in Settings beside the ones I already have, so that nothing I know moves.
3. As a reader, I want the reading to start when I tap Listen, so that I do not have to wait for a download first.
4. As a reader, I want the first clip's arrival acknowledged, so that a few seconds of silence does not look like a broken button.
5. As a reader of a long piece, I want the whole piece read, so that the length of an article never decides whether I hear the end.
6. As a reader of a piece longer than four blocks, I want the rest read in the device voice, so that listening continues rather than stopping.
7. As a reader whose connection drops, I want one quiet retry, so that a moment of bad signal does not cost the rest of the article its voice.
8. As a reader whose clip fails, I want the reading to pick up at the exact sentence it stopped at, so that I lose the voice and not the place.
9. As a reader, I want a sentence saying why the voice changed, so that I am not left guessing.
10. As a reader coming back to a piece, I want to resume at the block I stopped in, so that returning is cheap.
11. As a reader, I want the reading to stop at the end of the article, so that nothing is sent to Google without my asking.
12. As a reader, I want the speed control to work as it does on the other voices, so that the reading still suits me.
13. As the owner of the key, I want the count kept on the server, so that no number of tabs or visitors can spend past the allowance.
14. As the owner of the key, I want the speech on its own key, so that a spent speech quota cannot take out digests.
15. As the owner of the key, I want the usage tally to count clips and tokens without inventing a bill, so that the numbers stay honest.
16. As a reader, I want to know the text goes to Google and that the free tier keeps it, so that I can choose knowingly.
17. As a reader, I want to see how many clips are left today, so that the allowance is never a surprise.
18. As a reader, I want the engine to stay in the panel and explain when it cannot speak, so that a setting never vanishes like a bug.

## Implementation Decisions

**The engine.** A fourth value beside the device, downloaded and Kokoro voices, labelled "Gemini".
The choice is remembered like the others. It is never chosen for anyone.

**One request per block, from the server.** The browser posts the block's text and a voice name to
a new server route; the route calls Google with the server's key and returns the audio. The key
never reaches the browser and never appears in a response.

**Model and voices.** Gemini 3.8 Flash-Lite TTS only. Voices: Kore (default), Puck, Charon — all
three confirmed against Google's 30 prebuilt voices.

**What is sent.** The same speech script the device voice reads, so switching voices never changes
the words.

**Splitting.** Paragraphs are packed into blocks of about 600 words. The figure is a timing
decision, not a model one: measured on 3 December 2026, Google answered a 397-word block in 18.8
seconds (about 0.04 seconds a word), so 1,200 words needs roughly a minute and overran the route's
budget, while 600 words arrives in 23 seconds. The output ceiling (16,384 audio tokens ≈ eleven
minutes ≈ 1,600 words) sits far above either. A paragraph over the budget is split at sentence
boundaries, never mid-sentence. Four blocks an article at most — about 2,400 words — and past the
fourth the device voice reads to the end, with one sentence saying why.

**The allowance.** Eight clips a day, counted on the server in the tally it already keeps, one clip
per accepted request. Over the allowance the route answers 429 without calling Google; a Google
refusal does not count. One retry on a dropped connection; a refusal is never retried. Reset at **midnight Pacific**,
matching Google's own daily reset, stated in the panel: the speech count keeps its own
Pacific-dated bucket in the tally, while the feed and AI counters keep their UTC days. The route
takes the same per-minute call limit as the server's other routes.

**What the probe found.** Measured on 3 December 2026 with the dedicated key: two short clips asked
for back to back were both accepted — 5 seconds of audio in 3.2 seconds (16 input tokens, 114 audio
tokens) and 4 seconds in 2.8 seconds (97 audio tokens), about 23 audio tokens a second, matching
Google's 25-per-second pricing note. Google publishes no free-tier requests-per-minute,
tokens-per-minute or requests-per-day figures, for speech or anything else; the table read against
those limits puts the lite speech model at **three requests a minute and 10,000 input tokens a
minute**, and the day's number is visible only in AI Studio. So the wall the app reaches first is
the per-minute one, not the day: three voice previews inside a minute plus one Listen is four
requests. Eight a day still stands, because the day's count is ours to enforce and eight is under
any plausible free-tier day, and the reading's own rhythm — a block every twenty-five seconds —
stays under three a minute when nobody is pressing previews.

**The key.** Its own environment setting, falling back to the digest key when unset. Note for
whoever sets it: Google applies limits **per project, not per key**, so a key from the same project
shares the speech quota. A separate project is what makes the isolation real.

**Playback.** Clips play back to back through the existing audio player with the existing pause
between paragraphs. Playback speed is applied to the clip, so no re-request. A clip is kept for the
session, so a second listen of the same piece makes no new request.

**Position.** Resume at the start of the block that stopped. A failed clip hands over at the exact
sentence. Listening never carries into the next article.

**Settings copy.** One always-visible line: needs a connection; the text goes to Google; the free
tier keeps what it is sent. Beside it, "x of eight clips left today", with the midnight-Pacific reset named, read from
`GET /api/speech` so opening the panel spends nothing. The same answer says whether this server
has its speech key at all, because a phone cannot read the server's log and a deploy without the
secret is the likeliest refusal. The three voices are chosen here and remembered.
A preview does exist, against the rule below: it asks for one fixed sentence, the server keeps that clip per
voice for the life of the process and the tab keeps its copy, so hearing a voice costs one clip per voice
the first time and nothing after. That is what makes the key's health visible without sitting through a piece.

**Usage tally.** Clips and audio tokens are recorded; the money line is untouched, because free-tier
speech costs nothing. If Google ever charges, the number appears without a rewrite. The usage screen
reports speech on its own line — today's clips and the audio tokens they made — and says in words
that the free tier added nothing to the money above, rather than leaving a zero to be read as a
bill. Only the current Pacific bucket is read, so yesterday's clips fall away at midnight Pacific
while the feed and AI counters keep their UTC days.

## Testing Decisions

Test external behaviour, not internals: what the reader hears, what the route answers, what the tally
counts.

- The pure logic — splitting a long piece into blocks, the over-four-blocks decision, the hand-over
  sentence, the "clips left" wording — is tested beside the existing read-aloud tests.
- The route is tested against a stubbed Google reply: one accepted clip increments once; the ninth is
  refused with 429 and never reaches the provider; a provider refusal does not increment; one network
  retry then the 429 path.
- No live Google call runs in CI; the key is absent there by design.
- The Pacific day the count turns over on is tested either side of midnight Pacific, in both halves
  of the year, because the offset moves with daylight saving.
- Prior art: the existing speech suites, which test the queue and the voice choice without audio
  hardware.

## Known risks: the quota we cannot read

1. **The per-minute wall, not the day.** Google's free tier allows about three speech requests a
   minute (third-party table; Google publishes no figures) and the probe confirmed at least two, so
   a burst — three previews and then Listen — can be refused while the day's count is untouched.
   The route says Google is rate-limiting, the tally is not charged, and the device voice finishes
   the piece; the gap to close later is the pace of previews, not the size of the cap. Eight a day
   leaves room on any plausible free day, so the cap stops being the guess this risk started as.
2. **Per-project, not per-key.** Two keys in one Google project share the speech quota, so the
   "own key" isolation is only real across projects. If the key is made in the digest project, heavy
   listening can make digests refuse too.
3. **Reset, now aligned.** The count follows Google's midnight-Pacific day rather than UTC, so the
   panel and Google agree on when "today" starts. The rest of the tally keeps its UTC days; only the
   speech bucket is Pacific-dated, which means one tally file holds two kinds of day.
4. **Truncation at the output ceiling.** A block that produces more than 16,384 audio tokens is cut
   mid-sentence. At 600 words a block is about four minutes of speech against the ceiling's eleven,
   so the headroom is now large; a slow voice could still reach it, and a clip that ends without its
   final punctuation should be treated as a failure and the block re-split smaller.
5. **The free tier may not exist for every project.** Some projects need verification; some regions
   may not be served. The engine then always hands over. It must still explain rather than disappear.

## Out of Scope

Streaming audio, per-sentence gaps (a clip is one piece), voice previews beyond the one fixed sentence
per voice described above, custom or designed voices, a paid tier, carrying into the next article, and any
change to the three existing engines.

## Further Notes

- The free-tier numbers are per project and only visible in AI Studio; no public document states
  them. That is why ticket 01 came first and why the cap is a setting, not a constant in the code.
- Probed live on 3 December 2026 rather than in AI Studio: the key answers on the free tier, two
  clips in a row succeed, and a 4–5 second clip costs 97–114 audio tokens. The one number left for
  a human is the project's requests a day at `aistudio.google.com/rate-limit`.
- Ceilings and voice names were read from Google's speech-generation docs on 3 December 2026.
