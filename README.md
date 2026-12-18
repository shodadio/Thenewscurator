# The News Curator

[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Express-5.3.0-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Google GenAI SDK](https://img.shields.io/badge/@google/genai-3.6.1-4284f4?logo=google&logoColor=white)](https://ai.google.dev/)
[![PWA Ready](https://img.shields.io/badge/PWA-Ready-5A0FC8?logo=pwa&logoColor=white)](https://web.dev/progressive-web-apps/)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)](LICENSE)

> **The News Curator** is a news-focused, self-tuning RSS reader. It reads the day's newsroom feeds, folds the same event from several outlets into one story, and sets a finite front page — five, eight or fifteen stories — that you upvote and downvote until it knows what you actually read. When the page ends, you are done.

It grew out of a general-interest reading digest called Curate. The engine, the sources it ships with and the page you land on are now tuned for news: a dated edition rather than an endless stream.

---

## Screenshots

![The Today edition: the masthead, the date, the edition's reading time and the lead story](docs/screenshots/today.png)

*The Today edition — a dated front page that ends. Each story carries its publication, its newsroom folder, a reading time and the two thumbs that tune what comes next.*

![The reader: a headline, a byline, reading progress and the article's own text](docs/screenshots/reader.png)

*The reader — the article's text in Literata, with its writer credited, the reading position saved on the device, and nothing from the publication's page around it.*

---

## Contents

- [Screenshots](#screenshots)
- [Why a news curator](#why-a-news-curator)
- [What it does](#what-it-does)
  - [A finite front page](#a-finite-front-page)
  - [One story, several outlets](#one-story-several-outlets)
  - [Voting that tunes the desk](#voting-that-tunes-the-desk)
  - [Teaching it in three steps](#teaching-it-in-three-steps)
  - [Sources](#sources)
  - [The reader](#the-reader)
  - [Your library](#your-library)
- [Which newsrooms it starts with](#which-newsrooms-it-starts-with)
- [How an edition is chosen](#how-an-edition-is-chosen)
- [Architecture](#architecture)
- [API reference](#api-reference)
- [Getting started](#getting-started)
- [Production](#production)
- [Available scripts](#available-scripts)
- [Privacy and local persistence](#privacy-and-local-persistence)
- [License](#license)

---

## Why a news curator

News readers usually fail in one of two ways: an infinite feed that never ends, or an unread count that turns reading into a chore. Neither is an editorial decision.

The News Curator makes one instead:

- **The edition is finite.** Five, eight or fifteen stories. Read them and the day's page is finished, not scrolled.
- **One event gets one slot.** If the BBC, the Guardian and Al Jazeera all carry the same story, that is one card with the other outlets noted on it — not three near-identical cards.
- **Your votes are the editor.** A thumbs-up means *more like this* and a thumbs-down means *fewer like this*. Both adjust weights; neither deletes a story you can still read.
- **It says what it chose.** Every card names its publication, and the page carries a dateline, so you always know which day's news you are looking at.

---

## What it does

### A finite front page

**Today** is a dated edition with a masthead, a dateline and a folio that pins as you scroll. Each card carries a headline, a short standfirst, the publication, a category, a reading time and the thumbs controls.

Three doses are offered, named for what they cost rather than for a bare number:

| Dose | Stories | Reading time |
| :--- | :--- | :--- |
| Brief | 5 | 10–20 min |
| Standard | 8 | 30–45 min |
| Deep | 15 | 45–85 min |

Standard is the default. Editions are built from stories published in the **last 24 hours**; anything older stays readable in the Feeds stream rather than being dragged back onto the page. Nothing you have already saved, opened, voted on or hidden is served again, and an ordinary refresh will not reshuffle what you are already looking at — a manual refresh re-reads every feed and either brings genuinely new stories or says plainly that nothing new arrived.

An edition is stored in the browser when it is built, so the last six days of editions remain readable from the archive even if you did not open the app that day.

### One story, several outlets

Before the edition is assembled, reports of the same event are clustered. Two reports join the same story when they come from different outlets, cover the same event, and were published close together in time.

The cluster takes one slot, and the card says so: **"Also reported by The Guardian"**, or **"Also reported by Al Jazeera +2"** when more outlets carried it. This is what keeps a breaking story from consuming the whole page, and it is also where a second angle comes from — instead of a random source thrown in as "something different", the alternative reading of the story you are already looking at is one tap away.

### Voting that tunes the desk

Every card has two thumb controls:

- **More like this** boosts the topics, folder and source of that story.
- **Fewer like this** deprioritises them.

Both are reversible, on purpose. A downvote morphs the card into an inline placeholder with **Undo**, raises a toast with the same Undo, and leaves the piece readable from Feeds — a signal never destroys content. The vote itself is a weight, so a change of mind decays rather than sticking forever.

Votes are stored in the browser and matched against each candidate as individual examples, not averaged into one profile, so several different interests can coexist. Newer votes count for more than old ones: feedback decays on a **60-day** half-life for sparse feedback and **90 days** for a dense history.

The **Serendipity** dial in the edition settings sets what share of the edition comes from outside your usual interests. Those picks are gathered into a single inset panel labelled **Deliberate stretch**, set at the turn from the page's run into its index rather than appended as a second stack at the end. At 0% the edition is all familiar ground.

### Teaching it in three steps

A brand-new profile has nothing to rank against, so the first run (and **Settings → Teach the News Curator with articles** at any time) offers a short calibration:

1. **Sources** — shows what you follow and scans it.
2. **Calibration** — up to twelve recent stories from across your library, at most two per source, each with *More like this* / *Not for me*. Every tap is recorded exactly like a digest vote.
3. **Engine** — confirms the built-in engine is ready and builds the first edition.

### Sources

**Sources** is where the library lives: add a feed, import a subscription list, or search for a publication.

- **Add by address.** Paste either a site's address or its feed address. The server works out which feed belongs to that page — the links the page advertises first, then the conventional feed paths, including those below a section address like `/blog` — and reads it once before adding, so an empty or broken feed is reported instead of silently appearing in your library.
- **Search for publications.** A grounded Google Search (with your own Gemini key), or Apify's Google Search actor on a deployment that sets a token, or the built-in publication directory when neither reaches the web. Each result is checked for a real feed before it is offered.
- **Import and export.** OPML in and out, with folders preserved. Every feed in an imported file is read before it is added; the ones that do not answer come back with a reason instead of being dropped silently.
- **Feed health.** A source that fails five reads in a row is paused rather than deleted, so one dead address costs one run instead of every run. Resume it from the Sources list; its folders and tags are intact.
- **Folder and category are separate.** A folder files a source; a category says what the story is about. Neither hides anything.

Any RSS or Atom feed works — a Substack, a blog, a podcast feed. The starter library and the ranking simply assume news.

### The reader

Opening a story gives a single-column reader set in Literata, with the interface in Inter (both self-hosted, no Google Fonts request):

- **Clean text**, extracted server-side and cached for 24 hours, with inline links preserved and feed debris (URLs, footnote marks, "Read more" furniture, bracket asides) stripped before it is spoken or displayed.
- **Read aloud**, in this device's own voice — instant and free, a sentence at a time so long articles are never cut off. It has a *Hear this voice* preview, a shared queue, progress bar and paragraph highlight, and tap-any-paragraph to listen from there.
- **Video in place.** A piece that carries a video plays it above the prose. A YouTube or Vimeo piece is a still with a play button until you tap it, and the video host is contacted through its no-tracking address when you do.
- **Reading progress.** Scrolling past 85% marks a piece finished, which feeds the ranking.
- **The original is one tap away** — every card and every reader has a link out to the publication.

### Your library

**Saved** holds what you kept, with search across title, writer, publication, folder and summary. Every word of a search has to appear somewhere, so a second word narrows rather than widens.

- **Earlier editions** — the last six days are kept, newest first.
- **Backup and restore** — Settings exports everything the app stores (sources, saved pieces, votes, reading history, preferences) as one JSON file, and restores it on another device. A file from a newer version is refused rather than partly read. On Chrome and Edge it can also keep a file on disk up to date by itself.
- **Storage health** — what the browser is holding, by category, with *Free up space* to drop the stored full text of older saves while keeping their headline, summary and link. The newest five keep their bodies for offline reading.
- **Factory reset** — wipes everything the app keeps in the browser and restores the starter feeds.

The chrome follows the same discipline as the page: ink on paper (`#1c1a17` on `#f6f1e7`), one amber accent (`#8a5a24`) for the editor's flag and focus rings, and no gradients. Every other state — saved, read, voted, failed — is a weight, a mark or a word.

---

## Which newsrooms it starts with

A first run seeds ten feeds across five newsroom folders, chosen so at least two outlets carry each big story:

| Folder | Sources |
| :--- | :--- |
| World | BBC News, BBC World, The Guardian World, Al Jazeera, NPR News |
| UK | The Guardian UK |
| Politics | The Guardian Politics |
| Business | BBC Business, The Guardian Business |
| Science | BBC Science |

They are ordinary sources once added: rename them, refile them, remove them, or replace the lot with your own OPML.

---

## How an edition is chosen

Ranking runs in three layers, and **all of them work with no API key**:

1. **The built-in semantic engine.** TF-IDF vectors built from each story's title, folder, summary and excerpt are compared with individual liked and disliked examples, so distinct interests are preserved instead of averaged into a single profile. The strongest matching example is recency-weighted, so recent votes win when your interests move.
2. **News signals.** Recency carries a 12-hour half-life; substance and source diversity add their own weight; a story you have already been shown is penalised more the more recently you saw it, so the page moves on. Stories are then clustered, the per-source cap is applied, and a finite edition is cut.
3. **Optional provider embeddings.** If an OpenAI-compatible or Gemini embeddings endpoint is configured, candidates are compared with feedback embeddings and the result is blended **65/35** with the built-in score. A provider failure falls back to the built-in engine rather than quietly disabling semantic ranking.

Curation can also be handed to a chat provider (OpenAI-compatible, Anthropic, or Gemini, configured in Settings with your own key). The deterministic engine remains the default and the fallback, and there is no key on the server unless you set one.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                       Client (React 19)                         │
│  - Masthead, dateline and pinned folio; Today / Feeds / Saved /  │
│    Sources tabs                                                 │
│  - Inter (interface) + Literata (headlines, article bodies)     │
│  - Voting with inline undo; Serendipity dial; edition doses      │
│  - Build-your-own library in localStorage (feeds, votes, stats)  │
└────────────────────────────────┬────────────────────────────────┘
                                 │ HTTP / JSON
┌────────────────────────────────▼────────────────────────────────┐
│                   Server (Express + Vite)                       │
│  - server.ts entry point; Vite middleware in development        │
│  - Feed reading, article extraction, favicon proxy              │
│  - Outbound SSRF protection (DNS lookup guard + IP filtering)   │
├─────────────────────────────────────────────────────────────────┤
│                     Core API endpoints                          │
│  • /api/curate            • /api/feed-stream                    │
│  • /api/calibrate         • /api/resolve-feed                   │
│  • /api/discover-sources  • /api/parse-opml                     │
├────────────────────────────────┬────────────────────────────────┤
│      Provider adapters         │    Built-in semantic engine    │
│  - OpenAI-compatible APIs      │       (always on, no key)      │
│  - Optional Anthropic/Gemini   │  - TF-IDF story similarity     │
│  - Separate embedding API      │  - Cross-source clustering     │
│                                │  - Recency + exposure decay    │
└────────────────────────────────┴────────────────────────────────┘
```

There is no database and no accounts. The server is stateless apart from in-memory caches (feeds and the GitHub `main` check 5 minutes, article text 24 hours, source blurbs 12 hours, bylines and favicons 7 days) and an optional `usage-stats.json` spend tally.

---

## API reference

Every route lives on the same Express server, so there is no separate API host and no CORS setup. Routes that fetch feeds or reach a provider are rate-limited in memory per client; over the limit they answer `429` with `Retry-After`. "Per client" means the requesting address, which is the real visitor only when `TRUST_PROXY=1` is set behind your own proxy — see [Environment variables](#environment-variables).

| Route | What it does | Limit |
| :--- | :--- | :--- |
| `POST /api/curate` | Builds a finite edition from a source list, vote history and edition size | 30/min |
| `POST /api/calibrate` | Up to 12 recent stories for the calibration step | 12/min |
| `POST /api/feed-stream` | Chronological stories for one source or the whole library | 20/min |
| `POST /api/resolve-feed` | Turns a page or feed address into the feed behind it | 12/min |
| `POST /api/check-feed` | Proves a feed address works, with a readable reason when it does not | 30/min |
| `POST /api/discover-sources` | Searches for publications and checks them for feeds | 6/min |
| `POST /api/source-descriptions` | Publication blurbs from feed or site metadata | 18/min |
| `POST /api/article-text` | Re-extracts one article's body and any video it carries | 60/min |
| `POST /api/article-texts` | Re-extracts up to 16 saved pieces | 20/min |
| `POST /api/article-authors` | Fills in a missing byline from the page (up to 16) | 20/min |
| `POST /api/parse-opml` | Reads an OPML file and adds only feeds that answer | 6/min |
| `POST /api/suggest-folder` | Suggests a newsroom folder for a new source | 60/min |
| `POST /api/test-provider` | Pings the configured chat or embedding provider | 10/min |
| `POST /api/list-models` | Lists the models an OpenAI-compatible endpoint offers | 15/min |
| `GET /api/generated-feed` | Synthesises RSS 2.0 for a page that publishes none | 20/min |
| `GET /api/favicon` | Proxies and caches a source's icon, so the browser asks no third party | 400/min |
| `GET /api/version` | The build identity embedded in the running bundle | — |
| `GET /api/main` | Whether GitHub `main` still matches this build (cached 5 min) | — |
| `GET /api/health` | Liveness probe: `{ "ok": true, "service": "the-news-curator" }` | — |
| `GET /api/semantic-status` | Which of the deployment's own keys are configured | — |
| `GET /api/usage` | Token and cost tally, 120-day retention | — |

### `POST /api/curate`

The edition builder. It takes the sources, the reader's vote history, the ids already on screen and the edition size, and answers with ranked stories — one entry per event, with `isOutOfBubble` marking the stretch pick and `otherAngles` naming the outlets that also carried the story.

```json
{
  "sources": [
    { "id": "src_bbc_top", "title": "BBC News", "feedUrl": "https://feeds.bbci.co.uk/news/rss.xml", "folder": "World" }
  ],
  "feedback": [
    { "id": "live_ab12", "vote": "like", "title": "…", "text": "…", "timestamp": 1732000000000, "source": "BBC News", "folder": "World" }
  ],
  "previousDigestIds": ["live_cd34"],
  "recentlyShown": [{ "id": "live_cd34", "shownAt": 1732000000000 }],
  "fresh": true,
  "itemCount": 8,
  "serendipityDial": 20
}
```

```json
{
  "digest": [
    {
      "id": "item_123",
      "title": "…",
      "summary": "…",
      "readingTimeMinutes": 6,
      "source": "BBC News",
      "folder": "World",
      "url": "https://www.bbc.co.uk/news/…",
      "isOutOfBubble": false,
      "otherAngles": [
        { "id": "item_456", "title": "…", "source": "The Guardian World", "url": "https://www.theguardian.com/…" }
      ]
    }
  ],
  "generatedByAI": false
}
```

### `POST /api/feed-stream`

The chronological stream behind **Feeds**, for one source or the whole library. It is where a story you downvoted, or one that fell outside the 24-hour window, is still readable.

### `POST /api/resolve-feed`

What the Add Source form submits. Give it the address you have in hand and it answers the feed behind it, having read that feed once before answering: `{ "ok": true, "feedUrl": "…", "itemCount": 25 }`, or `{ "ok": false, "error": "…" }` with `200` for a page that simply has no feed.

### `POST /api/discover-sources`

Tries three ways to answer, in order, and reports which one did in `discoveryVia`: a Gemini key (the caller's own, or the server's when `ALLOW_SERVER_KEY=1`), then Apify's Google Search actor when `APIFY_TOKEN` is set (one shared daily ceiling, `APIFY_DAILY_LIMIT`), then the built-in publication directory. Feeds you already follow are left out by host.

The remaining routes follow the same shape: a JSON body, a JSON answer, `200` even for a negative result, and `Cache-Control: no-store` on anything that reports live state. `GET /api/usage` is **not authenticated** — on a public deployment it reveals your AI spend, so gate it at your proxy if that matters.

---

## Getting started

### Prerequisites

- **Bun** 1.4.4 — the version CI and the container image pin. The committed `bun.lock` is the authoritative lockfile; there is no npm lockfile here.
- **Node.js 22** — the runtime the container ships (`node:22-slim`). The server itself runs through `tsx`, so development needs no build step.
- *Optional:* an AI provider key entered in Settings, an edition or matching key on the server (spent only when `ALLOW_SERVER_KEY=1`), a `GEMINI_API_KEY` for source discovery, or an `APIFY_TOKEN` for web search through Apify. None are required — the deterministic engine and the built-in directory work without them.

### Install

```bash
git clone https://github.com/shodadio/Thenewscurator.git
cd Thenewscurator
bun install --frozen-lockfile
```

### Environment variables

Everything here is optional. Create a `.env` in the project root only for the parts you want:

```env
# Port (defaults to 3000; the container sets 8080 itself).
PORT=3000

# Server-side Gemini key. Never spent unless ALLOW_SERVER_KEY=1 is set below.
# Its older name, VITE_GEMINI_API_KEY, is still read, for hosts that set only that.
GEMINI_API_KEY=

# The Gemini model source discovery asks for grounded searches.
# Defaults to gemini-2.5-flash.
# GEMINI_DISCOVERY_MODEL="gemini-2.5-flash"

# Server-side key for the edition, so a reader types no key on any device.
# It carries the provider it belongs to: an OpenAI-compatible provider needs
# its address and model too. A reader's own key always wins over it.
# EDITION_PROVIDER=openai
# EDITION_API_KEY=
# EDITION_BASE_URL="https://api.openai.com/v1"
# EDITION_MODEL="gpt-4o-mini"

# The matching provider ranks stories by meaning. Gemini and Anthropic need
# only their key; an OpenAI-compatible one needs its address and model.
# MATCHING_PROVIDER=gemini
# MATCHING_API_KEY=

# One switch for every key the deployment offers its readers: the discovery,
# edition and matching keys are only spent when this is set. Digests,
# embeddings and the Settings test ping run on the caller's own key first;
# source discovery is the route that needs a deployment key most, because that
# route is public and every grounded search bills the key it runs on.
#
# Off by default. A reader with no key of their own then gets the built-in
# engine for digests and the built-in publication directory for discovery —
# nothing is spent on their behalf, and nothing on the server explains it.
# ALLOW_SERVER_KEY=1

# Apify Google Search actor, used when no Gemini key answers. Billed per
# scraped page, so all callers share one ceiling per UTC day.
# APIFY_TOKEN=
# APIFY_DAILY_LIMIT=100

# Optional 30-day provider-spend limit in US dollars, for the warning above Server
# activity in Settings. A warning only: it never blocks a call.
# SPEND_LIMIT_USD=5

# Repository the Settings build check compares against. Defaults to
# shodadio/Thenewscurator; set it only for a fork or a rename.
# GITHUB_REPOSITORY=shodadio/Thenewscurator

# Optional: only raises GitHub's anonymous hourly limit for that check.
# GITHUB_TOKEN=

# How many outbound reads (feeds, article pages, discovery) the whole process may
# run at once. Lower it on a small box.
# MAX_UPSTREAM_READS=24

# The usage report carries what this deployment spends. Unset, only the app's own
# page sees token and cost figures; other callers get counts alone. Set it and
# present the same value (x-usage-token header or ?token=) to see the detail
# from anywhere.
# USAGE_TOKEN=

# Behind a proxy, this is on by default when the proxy is on a private network
# (loopback, 10/8, 172.16/12, 192.168/16, link-local, CGNAT). Set 0 to ignore
# X-Forwarded-For entirely, or 1 to trust it from any peer, such as a CDN that
# reaches the origin over public addresses.
# TRUST_PROXY=1
# TRUST_PROXY_HOPS=1
```

> **`TRUST_PROXY` and the rate limiter.** By default a caller is identified by their own socket address. When the socket belongs to a private network — a reverse proxy on the same host or container network — the limiter reads the address that proxy appended to `X-Forwarded-For` instead, so each reader has their own bucket rather than sharing the proxy's. A caller reaching the app directly from the open internet is never trusted through the header, so a forged one cannot mint a fresh bucket per request. Set `TRUST_PROXY=1` when the proxy's address is public, as with a CDN that connects to the origin directly; set `TRUST_PROXY=0` to ignore the header even from a private peer. Raise `TRUST_PROXY_HOPS` only when a CDN fronts that proxy *and* the origin cannot be reached directly; otherwise a caller who reaches the origin directly has their forged entries followed by their real address, and a two-hop count would read the forged one. The server warns at startup when more than one hop is trusted.

Provider keys and OpenAI-compatible base URLs are configured in the app's **Settings** and stored in your browser. A deployment may also offer its own edition and matching keys, behind `ALLOW_SERVER_KEY`; a fresh device starts on the deployment's provider, a reader's own key or provider always wins over it, and the server's key is never a stand-in for one.

### Run

```bash
bun run dev
```

Then open [http://localhost:3000](http://localhost:3000), or whichever `PORT` you set. Express serves the API and mounts Vite in-process, so there is no second process and no proxy to configure.

---

## Production

Every build embeds its identity and build time. Settings shows the stamp and full SHA when a real commit is available, and asks GitHub whether `main` still matches it; a build without Git history gets a deterministic source-snapshot id, which is compared by build time instead. `/api/version` reports only what is baked into the bundle and makes no network request.

**Local bundle**

```bash
SOURCE_COMMIT=$(git rev-parse HEAD) bun run build
bun run check:stamp
NODE_ENV=production bun run start
```

`NODE_ENV=production` is what switches the server from the Vite dev middleware to `dist/`. Optionally add a one-line note for the in-app update notice:

```bash
SOURCE_COMMIT=$(git rev-parse HEAD) RELEASE_NOTE="Faster daily edition" bun run build
```

**Container image**

```bash
docker build --build-arg SOURCE_COMMIT=$(git rev-parse HEAD) -t the-news-curator .
docker run --rm -p 8080:8080 the-news-curator
```

The image builds the bundle, runs the identity check, then serves it from `node:22-slim` with `PORT=8080` already set. Read-aloud needs nothing in the container's environment: it speaks in the voice the reader's device already has. Merges to `main` that change code publish a stamped image to GitHub Container Registry (`ghcr.io/shodadio/thenewscurator`) tagged with the short SHA and `latest`, with the update notice's line taken from the pull request's title — or from the `RELEASE_NOTE` repository variable — so the banner says what changed instead of announcing a merge. A push straight to `main` falls back to the first paragraph of its own message. A docs-only change publishes nothing, so `latest` names the last commit whose code shipped; rebuild for each release rather than redeploying an old image.

### Keep it warm and watched

A host that sleeps starts cold on the first visit: up to 75 seconds, and a `503` from the host's own proxy while the app is still waking.

- **Give it a host.** This repository publishes an image and no site: nothing here answers on a public address by itself. Run `ghcr.io/shodadio/thenewscurator:latest` on a container host that keeps one instance warm, because an always-on instance removes the cold start and needs no ping. The old `https://thenewscurator-87xd.freemilk.app` address is retired: FreeMilk answers there with *There's no site here*, so it is not the app and the next step must not point at it.
- **Watch it.** `.github/workflows/health.yml` asks `GET /api/health` every 30 minutes and fails the run when the app does not answer, which GitHub emails to the repository owner. It also opens one issue titled *The app is not answering*, adds a comment to it while the outage lasts, and closes it on the first run that answers. Set its address once, as the repository variable `HEALTH_URL` (Settings → Secrets and variables → Actions → Variables); run the workflow by hand to check a different address. Until the app is hosted somewhere, leave `HEALTH_URL` unset: the run then fails on its own "no address" error rather than reporting an outage. If it points at an address whose host answers with its own "no site here" page, the run says the address is wrong instead of opening an outage issue.
- **Why not every minute?** GitHub runs a schedule no more often than every five minutes, and bills each job to the nearest minute: a five-minute ping spends about 8,640 minutes a month, more than a private repository's free allowance. Half-hourly fits, and an always-on instance is what keeps the app warm in any case.
- **It can switch itself off.** GitHub disables a scheduled workflow after 60 days without repository activity, so check it still exists after a quiet spell.

---

## Available scripts

| Command | Description |
| :--- | :--- |
| `bun run dev` | Express with Vite middleware, via `tsx server.ts`. |
| `bun run build` | Builds the client bundle into `dist/` (including the service worker). |
| `bun run check:stamp` | Fails when the build has neither a commit SHA nor a source-snapshot id. |
| `bun run start` | Runs `tsx server.ts`; add `NODE_ENV=production` to serve `dist/`. |
| `bun run lint` | `tsc --noEmit`. |
| `bun run test` | The `node:test` suite in `tests/`. |
| `bun run eval` | Ranking evaluation harness (`scripts/eval-ranking.ts`). |
| `bun run preview` | `vite preview` of the built client only, with no API routes. |
| `bun run clean` | Removes `dist/` and `server.js`. |

---

## Privacy and local persistence

The News Curator is local-first:

- **No accounts and no database.** Sources, saved stories, votes, reading history and preferences live in this browser's `localStorage`. The server holds no profile for you and nothing survives a container restart except the optional spend tally.
- **Your votes do leave the device, to your own server.** The text of a story you voted on is sent to this app's server when the next edition is ranked, so the built-in semantic engine can compare candidates with it. Nothing is forwarded to a third party unless you configure a provider yourself, and entries beyond the decay window stop being used.
- **No trackers.** No analytics SDK, advertising pixel or telemetry service is included. Source icons are fetched by the server (`GET /api/favicon`) and cached there, so your browser never tells a favicon provider which feeds you read.
- **What still reaches publishers.** Article thumbnails load from each publication's own image CDN, and *Read in the News Curator* / open-original links visit them — the same exposure as subscribing in any reader. A YouTube or Vimeo video is loaded only when you press play, through `youtube-nocookie.com` and `player.vimeo.com?dnt=1`.
- **Outbound requests are guarded.** Every server-side fetch resolves DNS at connect time and refuses loopback, private, CGNAT, link-local and cloud-metadata addresses, re-validating on each redirect (four hops maximum). Pages are capped at 2 MB and feeds at 8 MB, and an unchanged feed that answers `304` is not downloaded again.
- **Your library is portable.** OPML for subscriptions, one JSON file for everything else.

---

## License

MIT. See [LICENSE](LICENSE).
