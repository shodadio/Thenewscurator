import test from 'node:test';
import assert from 'node:assert/strict';
import { securityHeaders } from '../lib/securityHeaders.ts';

// The app keeps a provider key in the browser, so a reply the browser is free to reinterpret is
// the wrong default. Nothing in the suite could see the headers, so nothing stopped them going
// missing again.

const DEV = securityHeaders({ serveBuiltAssets: false });
const BUILT = securityHeaders({ serveBuiltAssets: true });
const policy = (values: Record<string, string>) => values['Content-Security-Policy'];

test('every reply is marked not to be sniffed or framed by another site', () => {
  for (const headers of [DEV, BUILT]) {
    assert.equal(headers['X-Content-Type-Options'], 'nosniff');
    assert.equal(headers['X-Frame-Options'], 'SAMEORIGIN');
    assert.match(headers['Referrer-Policy'] ?? '', /strict-origin/);
    assert.match(policy(headers), /frame-ancestors 'self'/);
    assert.match(policy(headers), /object-src 'none'/);
  }
});

test('the built page refuses inline script and allows the style attributes React writes', () => {
  const built = policy(BUILT);
  assert.match(built, /script-src 'self'(;|$)/);
  assert.doesNotMatch(built, /unsafe-eval/);
  assert.match(built, /style-src 'self' 'unsafe-inline'/);
});

test('the development server keeps its own inline preamble working', () => {
  assert.doesNotMatch(policy(DEV), /script-src/);
});

test('pictures and films from a feed are allowed, and frames only for video hosts', () => {
  const built = policy(BUILT);
  assert.match(built, /img-src 'self' data: blob: https:/);
  assert.match(built, /media-src 'self' blob: https:/);
  assert.match(
    built,
    /frame-src https:\/\/www\.youtube\.com https:\/\/www\.youtube-nocookie\.com https:\/\/player\.vimeo\.com https:\/\/players\.brightcove\.net/,
  );
});

test('the page is offered no camera, microphone or location', () => {
  const permissions = BUILT['Permissions-Policy'];
  assert.match(permissions, /camera=\(\)/);
  assert.match(permissions, /microphone=\(\)/);
  assert.match(permissions, /geolocation=\(\)/);
});
