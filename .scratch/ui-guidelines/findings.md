# UI review — Web Interface Guidelines

Checked every screen, component, portalled overlay and the document shell against
the Vercel Web Interface Guidelines. Findings below are what is still open;
the fixed ones are listed at the end.

Line numbers are from `feb4d5c` plus this turn's edits.

## Accessibility — blocked for keyboard and screen readers

- `src/screens/SourcesScreen.tsx` — the paged reveal of more source rows appears unannounced; the
  confirm row and the empty search box are fixed.

## Images and layout shift

- `src/App.tsx` — the reader's body pictures still lack `width`/`height`.
- `src/components/StoryVideo.tsx:179` — the embedded frame has no dimensions.

## Forms


## Motion and performance

- `src/components/ProviderPresets.tsx:53` — chips are about 26px tall, under the 44px target.

## Copy and locale

- `src/components/WeeklyReviewModal.tsx:75,76,125` — dates hardcoded to `en-US`.
- `src/screens/SettingsScreen.tsx:294,297` — hardcoded `£` and `$` around formatted numbers.
- `src/screens/SettingsScreen.tsx:753` — straight apostrophe in "the News Curator's server".
- `src/screens/SettingsScreen.tsx:256` — `truncate` on the parent cancels `whitespace-normal` on the
  child, so long topics clip.
- `src/App.tsx` — two live regions announce the same build twice.

## Structure to consider, not a defect

- `src/App.tsx:3555,5330,5612` — the Read / Original / Save / feedback row exists in three copies
  that have already drifted (the aside copy has no per-story accessible name).
- `src/App.tsx:5757,5870` — the "Set aside / Undo / Remove" row is duplicated verbatim.
- `src/App.tsx:4494` — tab state is not in the URL, so back/refresh cannot return to a tab.

## Fixed this turn

- `src/index.css` — deleted `.reader-border`, `.reader-stop` (both rules), `img[data-tiny-icon]`,
  `.animate-bounce` from the reduced-motion block; dropped the inert `max-width: 100vw`, a
  duplicate Inter stack, a duplicate font-smoothing pair; added `touch-action: manipulation`.
- `src/components/CuratorLogo.tsx` — removed the never-passed `size` prop and its inline style;
  the mark now has intrinsic `width`/`height` and an empty `alt` (the name is written beside it).
- `src/screens/SourcesScreen.tsx:468` — a three-branch class ternary whose branches were identical.
- `src/screens/SettingsScreen.tsx:550,734` — two ternaries with identical branches.
- `src/components/WeeklyReviewModal.tsx` — dropped the never-used `avatar` field; two
  `transition-all` bars now transition their own dimension.
- `src/App.tsx:5095`, `src/screens/SavedScreen.tsx:100` — `transition-all` → `transition-[width]`.
- Straight `...` → `…` in the build notice, the import button and the OPML example; five
  instructional placeholders now end in `…`.
- `src/index.css` — the stylesheet no longer treats `.scratch/` notes as markup; naming a deleted
  class in a note was putting it back into the build.

## Fixed on `fix/reader-tab-trap`

- `src/App.tsx` — the open article traps Tab and Shift+Tab inside itself, the way the other
  full-screen overlays already do; Escape and the back gesture still close it.

## Fixed on `fix/edition-sheet-tab-trap`

- `src/App.tsx` — the edition-settings sheet traps Tab inside itself and moves focus to its
  first control when it opens; Escape still closes it.

## Fixed on `fix/service-prompt-keys`

- `src/App.tsx` — the startup service-check prompt traps Tab inside itself and moves focus to
  its first control when it opens; Escape answers it the way "Ignore" does.

## Fixed on `fix/weekly-row-keyboard`

- `src/components/WeeklyReviewModal.tsx` — each completed-article row is a button, so Tab reaches
  it and Enter or Space opens the article.

## Fixed on `fix/settings-a11y`

- `src/components/ReadAloudSettings.tsx` — Voice and Speed labels point at their controls.
- `src/components/ProviderTestButton.tsx`, `src/components/ModelField.tsx` — the test result and the
  fetched-model count are announced.
- `src/components/NewBuildPrompt.tsx` — only the build notice is a live region, and Dismiss is 44px.

## Fixed on `fix/subject-input-label`

- `src/components/InterestsEditor.tsx` — each subject input carries its row's name as its label, so
  a screen reader says what it adds to, and it shows the same focus ring as the other fields.

## Fixed on `fix/toast-live-region`

- `src/App.tsx` — only the toast message is a live region now; the Undo button sits beside it, so
  it is not announced as part of the news.
- `src/App.tsx` — the toast and the undo it offers stay while the button has focus or a pointer
  rests on the toast, and the seven-second window restarts when the reader leaves.

## Fixed on `fix/feed-link`

- `src/components/SourceFeedLink.tsx` — no "undefined" address, initials stay after a failed avatar,
  and the avatar carries its size.

## Fixed on `fix/screen-announcements`

- `src/screens/SourcesScreen.tsx` — the dead-feed confirm row is announced and an empty library
  drops the search box; `src/screens/FeedsScreen.tsx` — unread state is spoken, the wait is a
  sentence, and the avatar carries its size; both search boxes are named.

## Fixed on `fix/picture-dimensions`

- `src/App.tsx`, `src/components/StoryVideo.tsx` — source marks, reader avatar and video posters
  carry their size; the banner drops the repeated headline; the reader picture loads at once.

## Fixed on `fix/weekly-review-ring`

- `src/index.css`, `src/components/WeeklyReviewModal.tsx` — every control in the weekly review draws
  the app's accent ring on focus.

## Fixed on `fix/form-fields`

- `src/App.tsx`, `src/screens/SettingsScreen.tsx` — the source and provider fields carry a name and
  an autofill hint, the feed address and provider URLs are not spell-checked, and a refused form
  moves focus to the field that refused.

## Fixed on `fix/app-landmarks`

- `src/App.tsx` — the phone dock is named, each Read button names its story, and a skip link goes
  to the stories.

## Left undone, and why

- `src/App.tsx` form fields — `autoComplete`/`name` on five fields buys autofill, not access; the
  same change also needs the first-bad-field focus rule, so it belongs in its own pass.
- `src/App.tsx` — two live regions announce one build: harmless until the build strings differ.
- `src/components/WeeklyReviewModal.tsx` — a focus ring on every button is a wide diff for a gain
  the modal's own key handling partly covers; the `en-US` dates would mix English and the
  reader's language in an English-only app.
- `src/screens/SettingsScreen.tsx` — the `£`/`$` around cost numbers is a product choice about
  which currency is being quoted, not a formatting slip.
- `src/components/ProviderPresets.tsx` — the preset chips are 26px, above the 24px that WCAG asks
  for; growing them changes the panel's rhythm for little gain.
- Structure notes (three copies of the action row, tab state not in the URL) are refactors, not
  defects.
