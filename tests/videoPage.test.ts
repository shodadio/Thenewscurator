// Some publishers' video pages hand over nothing playable: no frame, no file, and a player their
// own script assembles after the page loads. What such a page still states is that a video is
// there and how long it runs, which is what the reader shows instead of the video's pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findVideoPage,
  readVideoEmbed,
  videoDurationLabel,
  videoHostLabel,
  videoWatchUrl,
} from '../lib/videoEmbed.ts';

const pageUrl = 'https://www.bbc.co.uk/news/videos/crz6qygx4n65o?at_medium=RSS&at_campaign=rss';

const metadata = (extra: Record<string, unknown>) => `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  name: 'How is El Niño impacting global weather?',
  description: 'The climate phenomenon will bring more floods and extreme heat.',
  uploadDate: '2026-12-02T00:00:00.000Z',
  ...extra,
})}</script>`;

// The BBC's shape: a wrapper the site's script fills, and metadata with no address in it
const bbcPage = `<div class="ssrcss-dtyrnv-MediaPlayerWrapper"><div data-testid="media-player-container-landscape"></div></div>
${metadata({
  duration: 'PT53S',
  thumbnailUrl: [
    'https://ichef.bbci.co.uk/ace/standard/1920/galileo/p0prb4ck.jpg',
    'https://ichef.bbci.co.uk/ace/standard/688/galileo/p0prb4ck.jpg',
    'https://ichef.bbci.co.uk/ace/standard/400/galileo/p0prb4ck.jpg',
  ],
})}`;

test('a video page with no playable address is kept as a watch page', () => {
  assert.deepEqual(findVideoPage(bbcPage, pageUrl), {
    url: pageUrl,
    kind: 'watch',
    poster: 'https://ichef.bbci.co.uk/ace/standard/1920/galileo/p0prb4ck.jpg',
    duration: 'PT53S',
  });
});

test('an article that merely mentions a video keeps its own prose', () => {
  // The same metadata on a piece's own address is not a video page
  assert.equal(findVideoPage(bbcPage, 'https://www.bbc.co.uk/news/articles/c1e2f3g4h5i6'), null);
});

test('a page that can actually be played is never reduced to a watch link', () => {
  const framed = `${metadata({ duration: 'PT53S' })}<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk"></iframe>`;
  assert.equal(findVideoPage(framed, pageUrl), null);
  const file = `${metadata({ duration: 'PT53S' })}<video src="https://cdn.example.com/clip.mp4"></video>`;
  assert.equal(findVideoPage(file, pageUrl), null);
  const structured = metadata({ duration: 'PT53S', embedUrl: 'https://player.vimeo.com/video/12345678' });
  assert.equal(findVideoPage(structured, pageUrl), null);
});

test('a page with no stated length, or no video at all, is not a watch page', () => {
  assert.equal(findVideoPage(metadata({ thumbnailUrl: 'https://ichef.bbci.co.uk/ace/standard/1920/x.jpg' }), pageUrl), null);
  assert.equal(findVideoPage(metadata({ duration: 'PT0S' }), pageUrl), null);
  assert.equal(findVideoPage('<div>nothing here</div>', pageUrl), null);
  assert.equal(findVideoPage('', pageUrl), null);
});

test('only an https page is linked out to', () => {
  assert.equal(findVideoPage(bbcPage, 'http://www.bbc.co.uk/news/videos/crz6qygx4n65o'), null);
  assert.equal(findVideoPage(bbcPage, ''), null);
  assert.equal(findVideoPage(bbcPage, 'not a url'), null);
});

test('a length is said in words, and an unreadable one says nothing', () => {
  assert.equal(videoDurationLabel('PT53S'), '53 sec');
  assert.equal(videoDurationLabel('PT1M4S'), '1 min 4 sec');
  assert.equal(videoDurationLabel('PT2M'), '2 min');
  assert.equal(videoDurationLabel('PT2H5M30S'), '2 hr 5 min');
  assert.equal(videoDurationLabel('PT0S'), '');
  assert.equal(videoDurationLabel('53'), '');
  assert.equal(videoDurationLabel(''), '');
  assert.equal(videoDurationLabel(undefined), '');
});

test('the link says which publication it leads to', () => {
  assert.equal(videoHostLabel(pageUrl), 'bbc.co.uk');
  assert.equal(videoHostLabel('https://www.aljazeera.com/x'), 'aljazeera.com');
  assert.equal(videoHostLabel('not a url'), '');
});

test('a stored watch page survives being read back, and leads where it says', () => {
  const stored = { url: pageUrl, kind: 'watch' as const, poster: 'https://ichef.bbci.co.uk/ace/standard/1920/x.jpg', duration: 'PT53S' };
  assert.deepEqual(readVideoEmbed(stored), stored);
  assert.equal(videoWatchUrl(stored), pageUrl);
  // A plain-http page, or one with no length, is read as no video rather than as a broken card
  assert.equal(readVideoEmbed({ url: 'http://www.bbc.co.uk/news/videos/x', kind: 'watch', duration: 'PT53S' }), null);
  assert.deepEqual(
    readVideoEmbed({ url: pageUrl, kind: 'watch', duration: 'soon' }),
    { url: pageUrl, kind: 'watch' },
  );
});
