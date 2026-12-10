# 02: Real desk build request

**What to build:** Replace the fixture builder with a real on-demand desk build request. The request takes the fixed source slate plus the reader's sources, fetches and deduplicates items, clusters them into stories, and returns a desk edition with stories, paper leads, warnings, and build metadata. The screen shows loading, success, partial-failure, and empty states without pretending a failed run is complete.

**Blocked by:** 01: Fixture Editorial Desk view and navigation.

**Status:** done

- [x] Build request and response shape are defined and validated at the boundary.
- [x] Partial failures produce warnings and a usable edition, not a blank or misleading page.
- [x] The screen distinguishes a failed build, an empty edition, and a partial edition.
- [x] Existing app conventions for request limits, errors, and user messaging are followed.
- [x] Tests cover the request/response mapping and partial-failure behavior; typecheck, lint, and the existing suite pass.

## Comments

- Real build path: `lib/deskBuild.ts` fetches and deduplicates the fixed slate plus the reader's sources, clusters items into stories, builds paper cards, labels access and language, and reports warnings. `server.ts` exposes `POST /api/desk/build`; `lib/deskRequest.ts` maps the response into edition/empty/error outcomes; `DeskScreen` shows building, success, partial, empty, and failure states.
- Removed the fixture builder and its test; the desk no longer returns sample data.
- `bun run lint` (tsc), `bun run build`, and `bun run test` pass.
- Manual browser check at `http://localhost:3000`: the Desk tab reports 13 sources / 172 items, shows six stories and ten paper cards, labels The Independent as a headline-only gap, and shows the two coverage warnings.