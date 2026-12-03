# 03: Read a whole piece in the Gemini voice

**What to build:** listening to an article end to end in the new voice: split the piece into blocks,
fetch them one at a time, play them back to back, keep the clip for the session, and hand the reading
to the device voice at the exact sentence when a block cannot be made. Past the fourth block the
device voice finishes the piece.

**Blocked by:** 02 — the route has to exist before a reading can use it

**Status:** done — `lib/geminiBlocks.ts`, `src/lib/geminiSpeech.ts`, `src/App.tsx`

- [x] A piece is split at paragraph boundaries into blocks of about 600 words; a paragraph over the budget splits at sentences
- [x] Each block is played in turn with the pause already used between paragraphs, and the next block is asked for while the current one plays
- [x] A second listen of the same piece in the same session makes no new request
- [x] Past the fourth block, the rest is read in the device voice with one sentence saying why
- [x] A block that fails hands over to the device voice at the exact sentence it stopped at, after one quiet retry
- [x] The speed control changes the clip's pace without a new request
- [x] Reopening a piece resumes at the start of the block it stopped in
- [x] Finishing an article does not start the next one
- [x] While the first clip is being made, Listen reads "Making the first clip…"
- [x] Tests cover the split, the four-block decision and the hand-over sentence

**Why 600 words and not the spec's 1,200.** The spec sized a block by the model's output ceiling,
which is not the constraint. Google answered a 397-word block in 18.8 seconds — about 0.04 seconds a
word — so 1,200 words needs about a minute: measured live, a 1,165-word block was cut off by the
route's own 55-second budget, which would have handed every piece to the device voice. At 600 words a
block arrives in 23 seconds, and the route's budget is now 90 seconds. `measure-block.ts` in this
folder is the instrument; re-run it if Google's speed changes.

**The retry lives on the server.** One quiet retry on a dropped connection is in `lib/speechClip.ts`,
next to the count it has to put back, so a refusal is never retried and a retried clip is still
counted once. The client does not retry again, which would spend a second clip.

**Left for 04.** The engine appears in Settings with a one-line note, but its three voices are not
offered yet — the reading uses Kore. The "x of eight clips left today" line is not in the panel
yet, and nothing reads the `X-Speech-Clips-Left` header the route already sends.
