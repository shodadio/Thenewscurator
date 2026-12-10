# Editorial Desk — fixture slice

## Problem Statement

The News Curator gives a tuned, finite edition of stories, but it does not give a fixed editorial desk that separates what is driving the day from how individual papers are framing it. A reader who wants a global map of the day — with each paper's lead, its actual voice where one exists, and a clearly labelled inference from coverage where it does not — has to assemble that from several screens and feeds.

## Solution

Add a separate Editorial Desk view to the app. The first slice is a fixture edition: a fixed, clearly labelled sample with three day stories, six paper cards, two framing contrasts, and three "being missed" items. A build control regenerates the fixture on demand, simulating the app's on-demand build without live feeds or an AI provider.

The desk is a fixed map of the day, not a personalised recommendation. It is not a replacement for Today, and it does not use the reader's votes.

## User Stories

1. As a reader, I want a separate Desk section so I can read an editorial map without leaving the app or replacing my Today edition.
2. As a reader, I want the desk to be built when I open it or ask for it, so it does not depend on a schedule or a closed browser.
3. As a reader, I want a small set of the day's biggest stories, with what happened, why it matters, region, and other outlets that carried them.
4. As a reader, I want paper cards for the main outlets, each with its lead story and a short summary.
5. As a reader, I want to see a paper's actual voice when the app has leader or opinion text, with the source and date.
6. As a reader, I want to see that no voice is available when the feed has no opinion text, rather than a guess presented as editorial.
7. As a reader, I want a separate framing line that is clearly labelled as an inference from coverage, not an editorial.
8. As a reader, I want access labels so I know whether a card is based on full text, a summary, a headline, or news only.
9. As a reader, I want translation labels so I know a non-English item was translated and can open the original.
10. As a reader, I want contrasts that show how two papers framed the same story differently.
11. As a reader, I want a "being missed" list so I can see stories with thin coverage.
12. As a reader, I want warnings and a build summary so I know what was incomplete or paywalled.
13. As a reader, I want the desk to be fixed, so my votes do not change the papers' framing or make the map personal.
14. As a reader, I want the fixture edition to be visibly labelled as sample data, so I do not mistake it for a live edition.
15. As a reader, I want the desk to work on a phone and on a desktop, with the same content and no horizontal scrolling.
16. As a reader, I want the build control to show a building state and then a rebuilt state, so the on-demand action is visible.
17. As a maintainer, I want the fixture data and its invariants covered by tests, so the schema and labels do not drift.
18. As a maintainer, I want the first slice to be independent of live feeds and API keys, so it can be reviewed and merged before real sourcing is wired up.

## Implementation Decisions

- Add a `desk` tab alongside Today, Feeds, Saved, and Sources. It appears in the desktop navigation and the mobile dock, and Settings can return to it.
- Add a dedicated desk screen with its own header, build control, and sections. It does not reuse Today's edition or ranking state.
- Introduce a desk data shape with stories, papers, contrasts, missed items, warnings, and build metadata. The shape distinguishes actual voice from no voice, and always keeps framing as a labelled inference.
- Add a fixture builder that returns a fixed sample edition for a given timestamp. The fixture is explicitly marked as sample data and uses a 24-hour window.
- The screen holds the fixture edition in local state. The build control shows a building state, then regenerates the fixture and reports a rebuild. This slice makes no network requests and does not require an API key.
- Access labels distinguish full text, summary only, headline only, and news only. Translation is represented as a source-language note/label. Actual voice is shown only when the fixture supplies it; otherwise the card says no voice is available.
- No paste-in clipping in this slice. No live feed fetching, no provider calls, no scheduling, and no server-side persistence.
- Keep the existing Today behavior, ranking, votes, and storage untouched. The desk is additive.

## Testing Decisions

- Add a node test for the fixture builder: expected story/paper/contrast/missed counts, unique ids, every paper carrying a voice and a framing, actual voice requiring text and source, no-voice cards still explaining that, translation labels, build metadata, and a new timestamp when supplied.
- Typecheck and lint the app; run the existing test suite to catch regressions.
- Manually open the Desk tab at desktop and phone widths, confirm the build control's states, and check that the fixture is labelled as sample data.
- Prior art: the repo's existing node tests and its fixture-style unit tests for helpers; the UI is checked manually because the slice adds no new test framework.

## Out of Scope

- Live RSS/Atom fetching and source discovery.
- AI provider integration, summaries, translation, or voice/framing analysis.
- Paste-in clipping for paywalled pieces.
- Scheduling, server-side storage, or persistent desk history.
- Personalisation, voting, or tuning the desk from reader feedback.
- Changes to Today's edition, doses, ranking, or reader behavior.
- Push notifications or email delivery.

## Further Notes

- The fixture content is illustrative sample copy, not real reporting. The screen should say so.
- The desk is a fixed map of the day; it does not use the reader's interests or votes.
- The first slice is intentionally a vertical seam: data shape, fixture, screen, navigation, and tests. The next slice replaces the fixture builder with a real build request.
- The app's existing provider supports OpenAI-compatible endpoints, so a Deepseek key can be used when the real build slice lands; the key belongs in the app's Settings or server env, not in the repository.
- Branch: `feat/edition-desk`. No push or pull request unless requested.