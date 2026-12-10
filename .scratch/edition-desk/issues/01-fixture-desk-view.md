# 01: Fixture Editorial Desk view and navigation

**What to build:** Add a separate Editorial Desk view with a fixture edition: three day stories, six paper cards, two framing contrasts, and three "being missed" items. Add a Desk tab in the desktop navigation and mobile dock. The screen shows a build control that simulates an on-demand rebuild, with a building state and a rebuilt state. The fixture is visibly labelled as sample data.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Desk data shape and fixture builder return the expected sample edition with a 24-hour window and build metadata.
- [ ] Desk screen renders the stories, paper cards, contrasts, and missed items from the fixture.
- [ ] Paper cards show access labels, translation labels where applicable, actual voice or an explicit no-voice state, and a framing line labelled as an inference.
- [ ] Build control shows a building state, then a rebuilt state and a new fixture timestamp.
- [ ] Desk is reachable from the desktop navigation and mobile dock; Settings can return to it.
- [ ] Fixture and screen are covered by a test for the data invariants; typecheck, lint, and the existing suite pass.
- [ ] Manual check at phone and desktop widths shows no horizontal scrolling or clipped content.