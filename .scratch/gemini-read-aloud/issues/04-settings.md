# 04: Choose the Gemini voice in Settings

**What to build:** the fourth engine in Settings, with its three voices, its honest note and how much
of the day is left — and the engine staying put when it cannot speak.

**Blocked by:** 03 — the engine has to read before it can be chosen

**Status:** done

- [x] Settings lists a fourth engine, "Gemini", beside This device, Downloaded and Kokoro
- [x] Three voices are offered — Kore, Puck, Charon — with Kore first, and the choice is remembered
- [x] One always-visible line says: needs a connection, the text goes to Google, the free tier keeps what it is sent
- [x] The panel shows "x of eight clips left today" and names the midnight-Pacific reset — read from
      `GET /api/speech`, so opening the panel never spends a clip
- [x] When the key is missing or Google refuses, the engine stays and explains, and the reading falls back to the device voice
- [~] No preview button exists, and nothing in the panel spends a clip to look at it — **superseded on
      3 December 2026**: the preview shipped instead of being cut. It asks for one fixed sentence per
      voice, the server keeps that clip for the life of the process and the tab keeps its copy, so it
      costs one clip per voice rather than one per press.
