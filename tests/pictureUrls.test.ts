import test from 'node:test';
import assert from 'node:assert/strict';

import { PICTURE_CLEANER_VERSION, decodePictureUrl, withPictureDecoded } from '../lib/pictureUrls.ts';

test('a stored picture address is decoded once and stamped', () => {
  const stored = { id: 'a', bannerImage: 'https://cdn.example/lead.jpg?width=700&amp;s=abc' };

  const repaired = withPictureDecoded(stored);
  assert.equal(repaired.bannerImage, 'https://cdn.example/lead.jpg?width=700&s=abc');
  assert.equal(repaired.pictureCleanerVersion, PICTURE_CLEANER_VERSION);
});

test('a stamped story is left alone, so an address holding the text of the entity survives', () => {
  const stored = {
    id: 'b',
    bannerImage: 'https://proxy.example/picture?caption=Tom &amp; Jerry',
    pictureCleanerVersion: PICTURE_CLEANER_VERSION,
  };

  assert.equal(withPictureDecoded(stored), stored);
  assert.equal(withPictureDecoded(stored).bannerImage, 'https://proxy.example/picture?caption=Tom &amp; Jerry');
});

test('a picture address is trimmed, and a story without one is still stamped', () => {
  assert.equal(decodePictureUrl('  https://cdn.example/a.jpg  '), 'https://cdn.example/a.jpg');
  assert.equal(decodePictureUrl(undefined), '');
  assert.equal(decodePictureUrl(42), '');
  assert.equal(withPictureDecoded({ id: 'c' }).pictureCleanerVersion, PICTURE_CLEANER_VERSION);
});
