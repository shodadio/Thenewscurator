# 03: Read a whole piece in the Gemini voice

**What to build:** listening to an article end to end in the new voice: split the piece into blocks,
fetch them one at a time, play them back to back, keep the clip for the session, and hand the reading
to the device voice at the exact sentence when a block cannot be made. Past the fourth block the
device voice finishes the piece.

**Blocked by:** 02 — the route has to exist before a reading can use it

**Status:** ready-for-agent

- [ ] A piece is split at paragraph boundaries into blocks of about 1,200 words; a paragraph over the budget splits at sentences
- [ ] Each block is played in turn with the pause already used between paragraphs, and the next block is asked for while the current one plays
- [ ] A second listen of the same piece in the same session makes no new request
- [ ] Past the fourth block, the rest is read in the device voice with one sentence saying why
- [ ] A block that fails hands over to the device voice at the exact sentence it stopped at, after one quiet retry
- [ ] The speed control changes the clip's pace without a new request
- [ ] Reopening a piece resumes at the start of the block it stopped in
- [ ] Finishing an article does not start the next one
- [ ] While the first clip is being made, Listen reads "Making the first clip…"
- [ ] Tests cover the split, the four-block decision and the hand-over sentence
