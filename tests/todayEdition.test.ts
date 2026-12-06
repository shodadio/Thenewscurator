import test from 'node:test';
import assert from 'node:assert/strict';

import { todayEdition } from '../lib/editionPlacement.ts';

interface TestStory {
  id: string;
  title: string;
  stub?: boolean;
  articleUnavailable?: boolean;
}

// Today printed a story, the reader tapped it, the publisher's page had no article to give, and the
// card disappeared from the edition under the reader's finger. When it was the edition's only
// story, the screen then said the feeds had published nothing in 24 hours — a claim about the
// world made from a failure to read one page.
test('a story whose page gave nothing keeps its place when the feed carried prose', () => {
  const edition: TestStory[] = [{ id: 'prose', title: 'A piece with a body', stub: false, articleUnavailable: true }];
  const view = todayEdition(edition);

  assert.deepEqual(view.stories.map((item: TestStory) => item.id), ['prose']);
  assert.deepEqual(view.unreadable, []);
  assert.equal(view.emptyReason, null);
});

test('a card with nothing behind it leaves Today, and Today says it could not be read', () => {
  const edition: TestStory[] = [{ id: 'stub', title: 'A card with nothing behind it', stub: true, articleUnavailable: true }];
  const view = todayEdition(edition);

  assert.deepEqual(view.stories, []);
  assert.deepEqual(view.unreadable.map((item: TestStory) => item.id), ['stub']);
  assert.equal(view.emptyReason, 'unavailable', 'not "quiet": the story existed and could not be read');
});

test('only an edition with no stories at all is a quiet day', () => {
  assert.equal(todayEdition([]).emptyReason, 'quiet');
});
