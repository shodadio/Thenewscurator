# Handoff — News edition on the Curate scaffold

**Date:** 2026-12-01
**Target:** turn the open-source Curate app into a news-focused, self-tuning RSS reader, deployed on FreeMilk.
**State:** no code written. Two plan-mode turns only — repo inspected read-only, nothing cloned, nothing changed.

---

## 1. The job

Take `https://github.com/shodadio/Curate` (public, MIT) and make it a **news** reader rather than a general feed reader:

- Ingest news RSS: BBC, the Guardian and similar outlets.
- Keep the existing semantic engine and fine-tune it for news selection.
- Upvote / downvote stays as the tuning signal.
- UI must be distinctive from "the Curator" — not the same card grid.
- Deploy on **FreeMilk** (`freemilk.ai`), which hosts server apps from a top-level `Dockerfile`.
- The repo's `AGENTS.md` requires routing non-trivial work through `/ask-matt` first.

## 2. Current state of the workspace

- `/workspace/chats/8e8ac857566d279cd98fe041` is **empty**. The repo was never cloned.
- Branch: `freebuff/8e8ac857566d279cd98fe041`.
- No hosting project exists: `sites_list` returned `{"sites":[]}`.
- **Do not deploy to Freebuff Sites.** It runs Cloudflare Workers only; this app is an Express server and cannot go there.
- First action in the next session: seed the workspace from `shodadio/Curate`.

## 3. Verified facts about the repo

Read from source, not assumed.

### Stack and commands
- React 19 + Tailwind 4 + Vite 8; Express 4 served by `tsx server.ts`; TypeScript 7.0.2.
- `bun.lock` exists and is authoritative (the Docker build uses `bun install --frozen-lockfile`), but all scripts are npm-style.
- `npm run dev` / `npm start` → `tsx server.ts` (port 3000)
- `npm run build` → `vite build`
- `npm run lint` → `tsc --noEmit`
- `npm test` → `node --import tsx --test tests/*.test.ts`

### The engine — `lib/ranking.ts` (pure, no network)
- Weights: recency 60 (12 h half-life), semantic 120, jitter 12, substance 18, liked 30, interest 25, less-topic −40, finished 8.
- Exposure penalty: −65 (<18 h), −28 (<72 h), −8 (<336 h).
- Provider/local blend: `PROVIDER_SCORE_WEIGHT` 0.65 / `LOCAL_SCORE_WEIGHT` 0.35.
- Helpers: `sparseCosine`, `feedbackDecay` (60 d sparse / 90 d dense, floor 0.15), `selectDiverse` (per-source cap), `buildDeterministicDigest` (+ `MAX_STRETCH_AGE_MS`).
- This is the only file that needs new selection logic.

### Where the changes land
| Concern | File |
|---|---|
| News seed + newsroom folders | `src/defaultFeeds.ts` (`DefaultFeed[] {id,title,feedUrl,folder}`, shared client/server; ids key behind read state) |
| Cross-source story clustering | `lib/ranking.ts`, ahead of `selectDiverse`; tests in `tests/ranking.test.ts` |
| Vote decay tuning | `lib/ranking.ts` (`SPARSE_FEEDBACK_HALF_LIFE_MS` 60 d → ~14 d) |
| Visual identity | `src/index.css` tokens + masthead/card/dock components |
| Dedup (current limit) | `lib/feedDeduplication.ts` dedupes **within one feed only** — the same story from BBC and the Guardian survives as two items today |

- Upvote/downvote already exists: `SemanticFeedbackItem`, `FeedbackActions.tsx`, votes stored browser-local. No new vote code needed.
- `src/App.tsx` is a ~321 KB monolith — edit only with narrow, targeted changes; never restructure it. `src/index.css` (~28 KB) holds tokens and self-hosted fonts and is the cheap lever for a restyle.
- No database, no auth, no server state: votes, feeds and reading stats are browser-local.

### Server behaviour (`server.ts`) — relevant to hosting
- `const PORT = process.env.PORT || 3000`; ends at `app.listen(Number(PORT), '0.0.0.0', …)` — injected port honoured, all interfaces.
- Production branch: `express.static(distDir)` + SPA fallback to `index.html`.
- Writes `usage-stats.json` into `process.cwd()` on a 4 s debounce — already try/caught, silently no-ops on an ephemeral/read-only FS.
- Caches are in-memory only: feeds 5 min, favicons 7 d, article text 24 h.
- `rateLimit(scope, limit)` per client address (e.g. curate 30/min); `TRUST_PROXY=1` and `TRUST_PROXY_HOPS` exist for proxy topologies.
- Routes that matter: `/api/feed-stream`, `/api/curate`, `/api/check-feed`, `/api/resolve-feed`, `/api/article-text`, `/api/favicon`, `/api/health`, `/api/version`.

## 4. Deployment — settled

FreeMilk hosts a server-based project when it has a **top-level `Dockerfile`**, which Curate already has. No hosting rewrite is needed.

- Build stage `oven/bun:1`, runtime `node:22-slim`, `CMD ["npx","tsx","server.ts"]`, `NODE_ENV=production`, `ENV PORT=8080`, `EXPOSE 8080`.
- `.dockerignore` already excludes `node_modules`, `dist`, `.env*`, `.artifacts`, `usage-stats.json` and `.freemilk`.
- `.freemilk/launch.json` is a **dev preview** config (`npm run dev`, port 3000) — not a deploy manifest.
- No secrets are required: the deterministic engine needs no API key. `GEMINI_API_KEY` is only for provider-based curation.
- Built without build args, the Dockerfile stamps a reproducible source-snapshot id and `check:stamp` passes — designed for this.
- `.github/workflows/publish.yml` also pushes `ghcr.io/shodadio/thenewscurator` on every push to `main` (optional path, not required by FreeMilk).

**First-Run risk — ports.** Preview config says 3000, Dockerfile says 8080. If FreeMilk injects `PORT` the container is fine; if it probes a fixed port you get a 502 on a healthy container. Symptom: log shows `[Curator] Serving Curator…` but the URL 502s. Fix is one Dockerfile line.

**Cosmetic.** The update notice compares against `DEFAULT_REPO` (`shodadio/Curate`); set `GITHUB_REPOSITORY` under a fork name or it keeps checking upstream.

## 5. Tickets, in order

0. **Run on FreeMilk.** Confirm the preview serves `/` and that one feed stream returns articles. Resolve the port question here, before any feature work.
1. **News seed.** Replace `src/defaultFeeds.ts` with news feeds and newsroom folders (World, UK, Business, Politics, Science, Tech). Validate every URL through the app's own `/api/check-feed`.
2. **Cross-source clustering.** Group the same story across outlets before `selectDiverse`, so one event occupies one slot and the second outlet becomes an alternate angle. Tests in `tests/ranking.test.ts`.
3. **Vote decay for news.** `SPARSE_FEEDBACK_HALF_LIFE_MS` 60 d → ~14 d, with a test asserting decay behaviour.
4. **Wire-desk UI.** Restyle from `src/index.css` tokens plus masthead/card/dock: dense front page, hairline rules instead of card chrome, monospace timestamps, one accent, no gradients. Verify with `npm run lint`, `npm test`, `npm run build`, then the dev preview.

## 6. Decisions already made (keep unless the user changes them)

- The edition stays **finite**: 5–8 stories per refresh, not an infinite scroll.
- "Out of the bubble" becomes **"Other angles"** — same mechanism, but the second outlet on the same story rather than a random source.
- A downvote **tunes** topics and sources; it never deletes a story.
- **Local deterministic engine only** — no API keys, no `/wizard`.
- No accounts, no database, no server-side persistence.

## 7. Open questions for the user

- Is the FreeMilk preview public or link-private? That decides whether `TRUST_PROXY_HOPS` matters (otherwise every visitor shares one rate-limit bucket).
- Keep the source-discovery/"add a source" screens for a news product, or pare the app down to the front page?
- Which container host, if they ever leave FreeMilk — or is FreeMilk the only target?

## 8. Reply conventions in force

`AGENTS.md` wants: **Commit** / **What changed** / **Checks** / **Open**, then ranked "Next" chips ending with `run /ask-matt`.

`/ask-matt` route chosen for this work: `/setup-matt-pocock-skills` → `/grill-with-docs` → design detour → `/to-spec` → `/to-tickets` → `/implement` per ticket (`/clear` between, `/tdd` each, closing `/code-review`).

Skills referenced by `AGENTS.md` that are **not** present in the repo: `prototype`, `triage`, `wayfinder`, `pr`, `retro`. Name the gap; do not paraphrase them.

## 9. Suggested skills for the next session

- `brainstorming` — before the clustering and UI tickets, which are genuine design work.
- `executing-plans` — if the ticket list above is adopted as the plan.
- `tdd` — tickets 2 and 3 both land in `lib/ranking.ts`, which already has a test file.
- `verification-before-completion` — before claiming the FreeMilk Run works, and before any "it's deployed" statement.
- `git-commit` — one commit per ticket, Conventional Commits.
- `code-review` / `security-review` — the app proxies arbitrary feed URLs, so the SSRF guard in `server.ts` deserves a look before publishing a public preview.

---

Nothing in this document contains credentials. No keys were used or created in this session.
