import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ICON_RESPONSE_HEADERS,
  ICON_SHARP_EDGE,
  faviconHostCandidates,
  iconEdge,
  isFaviconDomain,
  parseIconLinks,
  parseManifestIconLinks,
  pickIcon,
  sniffIconType,
  type SourceIcon,
} from '../lib/favicon.ts';

const png = (width: number, height = width): Buffer => {
  const body = Buffer.alloc(33);
  body.writeUInt8(0x89, 0);
  body.write('PNG', 1, 'ascii');
  body.writeUInt32BE(width, 16);
  body.writeUInt32BE(height, 20);
  return body;
};

const gif = (width: number, height: number): Buffer => {
  const body = Buffer.alloc(13);
  body.write('GIF89a', 0, 'ascii');
  body.writeUInt16LE(width, 6);
  body.writeUInt16LE(height, 8);
  return body;
};

const ico = (sizes: number[]): Buffer => {
  const body = Buffer.alloc(6 + sizes.length * 16);
  body.writeUInt16LE(0, 0);
  body.writeUInt16LE(1, 2);
  body.writeUInt16LE(sizes.length, 4);
  sizes.forEach((size, index) => {
    const byte = size === 256 ? 0 : size;
    body.writeUInt8(byte, 6 + index * 16);
    body.writeUInt8(byte, 6 + index * 16 + 1);
  });
  return body;
};

const jpeg = (width: number, height: number): Buffer => {
  const body = Buffer.alloc(24);
  body.writeUInt8(0xff, 0);
  body.writeUInt8(0xd8, 1);
  body.writeUInt8(0xff, 2);
  body.writeUInt8(0xe0, 3);
  body.writeUInt16BE(10, 4);
  body.writeUInt8(0xff, 14);
  body.writeUInt8(0xc0, 15);
  body.writeUInt16BE(17, 16);
  body.writeUInt8(8, 18);
  body.writeUInt16BE(height, 19);
  body.writeUInt16BE(width, 21);
  return body;
};

const icon = (body: Buffer, type = 'image/png'): SourceIcon => ({ body, type });

test('a real hostname is accepted, anything path-like or bare is not', () => {
  assert.equal(isFaviconDomain('example.com'), true);
  assert.equal(isFaviconDomain('feeds.arstechnica.com'), true);
  assert.equal(isFaviconDomain('localhost'), false);
  assert.equal(isFaviconDomain('..'), false);
  assert.equal(isFaviconDomain('example.com/path'), false);
  assert.equal(isFaviconDomain('http://example.com'), false);
  assert.equal(isFaviconDomain('-bad.com'), false);
});

test('a feed host is also tried as its publication domain', () => {
  assert.deepEqual(faviconHostCandidates('feeds.arstechnica.com'), ['feeds.arstechnica.com', 'arstechnica.com']);
  assert.deepEqual(faviconHostCandidates('arstechnica.com'), ['arstechnica.com']);
});

// feeds.bbci.co.uk was asked for as co.uk, which no site answers for, so every BBC circle
// fell back to its initials. A country suffix keeps the label in front of it.
test('a country suffix keeps its third label', () => {
  assert.deepEqual(faviconHostCandidates('feeds.bbci.co.uk'), ['feeds.bbci.co.uk', 'bbci.co.uk']);
  assert.deepEqual(faviconHostCandidates('feeds.bbc.co.uk'), ['feeds.bbc.co.uk', 'bbc.co.uk']);
  assert.deepEqual(faviconHostCandidates('bbci.co.uk'), ['bbci.co.uk']);
  assert.deepEqual(faviconHostCandidates('www.smh.com.au'), ['www.smh.com.au', 'smh.com.au']);
  assert.deepEqual(faviconHostCandidates('feeds.news.com.au'), ['feeds.news.com.au', 'news.com.au']);
});

test('the size is read from the bytes, for PNG, GIF, ICO and JPEG', () => {
  assert.equal(iconEdge(png(192)), 192);
  assert.equal(iconEdge(gif(500, 300)), 300);
  assert.equal(iconEdge(ico([16, 48])), 48);
  assert.equal(iconEdge(jpeg(1200, 800)), 800);
});

test('an icon whose size cannot be measured counts as sharp rather than being thrown away', () => {
  assert.ok(iconEdge(Buffer.from('RIFF....WEBP')) >= ICON_SHARP_EDGE);
});

test('declared icons are ordered by the size they claim, sharp ones first', () => {
  const html = `
    <link rel="icon" href="/small.png" sizes="16x16">
    <link rel="apple-touch-icon" href="/touch.png">
    <link rel="icon" href="/scale.svg">
    <link rel="icon" href="javascript:alert(1)">
  `;
  assert.deepEqual(parseIconLinks(html, 'https://example.com/'), [
    'https://example.com/touch.png',
    'https://example.com/scale.svg',
    'https://example.com/small.png',
  ]);
});

test('a manifest offers its largest icons and nothing else', () => {
  const hrefs = parseManifestIconLinks({
    icons: [
      { src: '/a.png', sizes: '192x192' },
      { src: '/b.svg', type: 'image/svg+xml' },
      { src: '/c.png', sizes: '512x512' },
      { src: '/d.png' },
      { src: 'javascript:alert(1)' },
    ],
  }, 'https://example.com/');

  assert.equal(hrefs.length, 3);
  assert.ok(hrefs.includes('https://example.com/c.png'));
  assert.ok(hrefs.includes('https://example.com/b.svg'));
  assert.ok(!hrefs.includes('https://example.com/d.png'));
  assert.equal(parseManifestIconLinks({}, 'https://example.com/').length, 0);
});

test('the search stops at the first icon sharp enough for a card', async () => {
  const asked: string[] = [];
  const chosen = await pickIcon([
    async () => { asked.push('small'); return icon(png(16)); },
    async () => { asked.push('large'); return icon(png(ICON_SHARP_EDGE)); },
    async () => { asked.push('never'); return icon(png(512)); },
  ]);
  assert.deepEqual(asked, ['small', 'large']);
  assert.equal(iconEdge(chosen!.body), ICON_SHARP_EDGE);
});

test('when nothing is sharp, the largest small icon still beats bare initials', async () => {
  const chosen = await pickIcon([
    async () => icon(png(16)),
    async () => null,
    async () => icon(png(32)),
  ]);
  assert.equal(iconEdge(chosen!.body), 32);
});

test('no icon at all is answered with nothing', async () => {
  assert.equal(await pickIcon([async () => null, async () => null]), null);
});

test('only pictures are served, whatever the reply claimed to be', () => {
  assert.equal(sniffIconType(Buffer.from('<!doctype html><title>Not an icon</title>')), null);
  assert.equal(sniffIconType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(sniffIconType(Buffer.alloc(0)), null);
  assert.equal(sniffIconType(Buffer.from('GIF89a')), null);
});

test('the served type is the one the bytes are, not the one upstream sent', () => {
  assert.equal(sniffIconType(png(64)), 'image/png');
  assert.equal(sniffIconType(gif(64, 64)), 'image/gif');
  assert.equal(sniffIconType(ico([16, 64])), 'image/x-icon');
  assert.equal(sniffIconType(jpeg(64, 64)), 'image/jpeg');
  assert.equal(
    sniffIconType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])),
    'image/webp',
  );
});

test('every icon reply tells the browser not to decide for itself', () => {
  assert.equal(ICON_RESPONSE_HEADERS['X-Content-Type-Options'], 'nosniff');
  assert.match(ICON_RESPONSE_HEADERS['Content-Security-Policy'], /default-src 'none'/);
  assert.match(ICON_RESPONSE_HEADERS['Content-Security-Policy'], /sandbox/);
});
