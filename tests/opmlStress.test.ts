// Stress probes for the subscription-list import. These go after the shapes a real export can
// take — enormous libraries, deep folder trees, hostile markup — rather than the happy paths
// covered in opml.test.ts.

import test from 'node:test';
import assert from 'node:assert/strict';

import { parseOpmlText } from '../lib/opml.ts';

const wrap = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>Subscriptions</title></head>
  <body>
${body}
  </body>
</opml>`;

const feed = (index: number, folder?: string) => {
  const tag = `<outline type="rss" text="Feed ${index}" xmlUrl="https://feed${index}.example/rss"/>`;
  return folder ? `<outline text="${folder}">${tag}</outline>` : tag;
};

test('a 20,000-feed export is parsed whole, with unique ids and folders intact', () => {
  const body = Array.from({ length: 200 }, (_, folderIndex) =>
    `<outline text="Folder ${folderIndex}">${Array.from({ length: 100 }, (_, feedIndex) =>
      feed(folderIndex * 100 + feedIndex)).join('')}</outline>`).join('');

  const { sources, failures, foundAnyOutline } = parseOpmlText(wrap(body));

  assert.equal(foundAnyOutline, true);
  assert.equal(failures.length, 0);
  assert.equal(sources.length, 20_000);
  assert.equal(sources[0].folder, 'Folder 0');
  assert.equal(sources.at(-1)?.folder, 'Folder 199');
  assert.equal(sources.at(-1)?.title, 'Feed 19999');
  assert.equal(new Set(sources.map(source => source.id)).size, sources.length, 'ids are unique');
});

test('a 3,000-deep folder tree does not overflow the stack and keeps the innermost folder', () => {
  const depth = 3_000;
  const body = Array.from({ length: depth }, (_, level) => `<outline text="Level ${level}">`).join('') +
    feed(1) +
    '</outline>'.repeat(depth);

  const { sources } = parseOpmlText(wrap(body));

  assert.equal(sources.length, 1);
  assert.equal(sources[0].folder, `Level ${depth - 1}`);
});

test('an escaped entity is decoded once, not twice', () => {
  // A title holding the literal text "&lt;tag&gt;" is exported as "&amp;lt;tag&amp;gt;".
  const { sources } = parseOpmlText(wrap(
    `<outline type="rss" text="&amp;lt;tag&amp;gt;" xmlUrl="https://once.example/feed"/>`,
  ));
  assert.equal(sources[0].title, '&lt;tag&gt;');
});

test('a numeric entity for an astral character survives', () => {
  const { sources } = parseOpmlText(wrap(
    `<outline type="rss" text="&#x1F600; news" xmlUrl="https://emoji.example/feed"/>`,
  ));
  assert.equal(sources[0].title, '😀 news');
});

test('addresses the app treats as one feed are imported once', () => {
  // The library, the add form and the merge all call these one feed: scheme, a leading www.
  // and trailing slashes do not make a second publication.
  const { sources } = parseOpmlText(wrap(`
    <outline type="rss" text="Plain" xmlUrl="https://stratechery.com/feed"/>
    <outline type="rss" text="Scheme" xmlUrl="http://stratechery.com/feed"/>
    <outline type="rss" text="Www" xmlUrl="https://www.stratechery.com/feed/"/>`));

  assert.equal(sources.length, 1);
  assert.equal(sources[0].title, 'Plain');
});

test('an unclosed attribute quote keeps everything before it and does not invent feeds', () => {
  const { sources } = parseOpmlText(wrap(`
    <outline type="rss" text="Good" xmlUrl="https://good.example/feed"/>
    <outline type="rss" text="Broken xmlUrl="https://broken.example/feed"/>
    <outline type="rss" text="After" xmlUrl="https://after.example/feed"/>`));

  assert.deepEqual(sources.map(source => source.title), ['Good']);
});

test('an unterminated comment does not let the feeds inside it through', () => {
  const { sources } = parseOpmlText(wrap(`
    <outline type="rss" text="Before" xmlUrl="https://before.example/feed"/>
    <!-- <outline type="rss" text="Hidden" xmlUrl="https://hidden.example/feed"/>`));

  assert.deepEqual(sources.map(source => source.title), ['Before']);
});

test('stray closing outlines do not unwind into a wrong folder', () => {
  const { sources } = parseOpmlText(wrap(`
    </outline></outline></outline>
    <outline text="Real">
      <outline type="rss" text="Inside" xmlUrl="https://inside.example/feed"/>
    </outline>`));

  assert.equal(sources[0].folder, 'Real');
});

test('a document of 200,000 stray angle brackets finishes and finds no feeds', () => {
  const started = Date.now();
  const { sources, foundAnyOutline } = parseOpmlText(wrap('<'.repeat(200_000) + '<p>noise</p>'));

  assert.equal(sources.length, 0);
  assert.equal(foundAnyOutline, false);
  assert.ok(Date.now() - started < 5_000, 'hostile input must not hang the parser');
});

test('a one-megabyte attribute value does not break parsing', () => {
  const longTitle = 'x'.repeat(1_000_000);
  const { sources } = parseOpmlText(wrap(
    `<outline type="rss" text="${longTitle}" xmlUrl="https://long.example/feed"/>`,
  ));

  assert.equal(sources.length, 1);
  assert.equal(sources[0].title.length, longTitle.length);
});

test('uppercase tags and attributes are still read', () => {
  const { sources } = parseOpmlText(wrap(
    `<OUTLINE TYPE="RSS" TEXT="Shouting" XMLURL="https://shout.example/feed"/>`,
  ));

  assert.equal(sources[0].title, 'Shouting');
  assert.equal(sources[0].feedUrl, 'https://shout.example/feed');
});

test('a namespace prefix on the address attribute does not lose the feed', () => {
  const { sources, failures } = parseOpmlText(wrap(
    `<opml:outline type="rss" text="Prefixed" opml:xmlUrl="https://prefixed.example/feed"/>`,
  ));

  assert.equal(failures.length, 0);
  assert.deepEqual(sources.map(source => source.feedUrl), ['https://prefixed.example/feed']);
});

test('a prefixed address inside a folder stays a feed, not a folder', () => {
  const { sources } = parseOpmlText(wrap(`
    <opml:outline text="Folder">
      <opml:outline text="Child" opml:xmlUrl="https://child.example/feed"/>
    </opml:outline>`));

  assert.equal(sources.length, 1);
  assert.equal(sources[0].folder, 'Folder');
});

test('the same invalid address is reported once, not twice', () => {
  const { sources, failures } = parseOpmlText(wrap(`
    <outline type="rss" text="Broken" xmlUrl="not a url"/>
    <outline type="rss" text="Broken again" xmlUrl="NOT A URL"/>`));

  assert.equal(sources.length, 1);
  assert.equal(failures.length, 1);
});

test('category metadata that is valid JSON but not a list falls back to the folder', () => {
  const { sources } = parseOpmlText(wrap(`
    <outline text="Design">
      <outline type="rss" text="Tagged" xmlUrl="https://obj.example/feed" curatorCategories="{&quot;a&quot;:1}"/>
    </outline>`));

  assert.deepEqual(sources[0].categories, ['Design']);
});

test('a DOCTYPE does not swallow the body behind it', () => {
  const doc = `<?xml version="1.0"?>
<!DOCTYPE opml SYSTEM "http://example.com/opml.dtd">
<opml version="2.0"><body>
  <outline type="rss" text="After doctype" xmlUrl="https://after.example/feed?a=]>"/>
</body></opml>`;

  const { sources } = parseOpmlText(doc);

  assert.deepEqual(sources.map(source => source.title), ['After doctype']);
});

test('whitespace-only input parses to nothing instead of throwing', () => {
  const { sources, failures, foundAnyOutline } = parseOpmlText('   \n\t  ');

  assert.equal(sources.length, 0);
  assert.equal(failures.length, 0);
  assert.equal(foundAnyOutline, false);
});
