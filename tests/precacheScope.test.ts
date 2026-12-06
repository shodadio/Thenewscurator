import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The installed app precaches what it needs to open, so a cold visit works with no network: the
// markup, the bundle, the styles and the two text faces. The home-screen icons travel to a
// manifest and a share sheet, which fetch them when they are needed, and the favicon is on every
// page load anyway. Each of them was being kept on every install for an app that never opens
// with them.
const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the worker keeps the shell and leaves the pictures out of it', () => {
  const patterns = config.match(/globPatterns: \[([^\]]*)\]/)?.[1] ?? '';
  assert.ok(patterns, 'the worker declares which files it precaches');
  assert.match(patterns, /html/, 'the page itself comes down, so a cold visit still opens');
  assert.match(patterns, /js/, 'the bundle is part of the shell');
  assert.match(patterns, /css/, 'the styles are part of the shell');
  assert.match(patterns, /woff2/, 'the faces the page preloads are part of the shell');
  assert.doesNotMatch(patterns, /png|svg|ico/, 'no picture is worth an install');
});

test('the home-screen icons are skipped even though the manifest lists them', () => {
  assert.match(
    config,
    /includeManifestIcons: false/,
    'the worker does not take the manifest icons with it',
  );
});

test('every picture stays declared where the reader meets it', () => {
  assert.match(config, /pwa-192x192\.png/, 'the install prompt still has its icon');
  assert.match(config, /maskable-512x512\.png/, 'and the one Android masks');
  assert.match(page, /og-image\.png/, 'a shared link still carries the card');
  assert.match(page, /apple-touch-icon\.png/, 'iOS still gets its home-screen icon');
});
