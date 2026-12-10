# 02: Real desk build request

**What to build:** Replace the fixture builder with a real on-demand desk build request. The request takes the fixed source slate plus the reader's sources, fetches and deduplicates items, clusters them into stories, and returns a desk edition with stories, paper leads, warnings, and build metadata. The screen shows loading, success, partial-failure, and empty states without pretending a failed run is complete.

**Blocked by:** 01: Fixture Editorial Desk view and navigation.

**Status:** ready-for-agent

- [ ] Build request and response shape are defined and validated at the boundary.
- [ ] Partial failures produce warnings and a usable edition, not a blank or misleading page.
- [ ] The screen distinguishes a failed build, an empty edition, and a partial edition.
- [ ] Existing app conventions for request limits, errors, and user messaging are followed.
- [ ] Tests cover the request/response mapping and partial-failure behavior; typecheck, lint, and the existing suite pass.