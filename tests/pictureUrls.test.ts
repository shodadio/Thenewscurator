import test from 'node:test';
import assert from 'node:assert/strict';

import { LEAD_PICTURE_WIDTH, PICTURE_CLEANER_VERSION, decodePictureUrl, leadPictureUrl, withPictureDecoded } from '../lib/pictureUrls.ts';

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

test('a thumbnail whose address names its size is asked for at the lead size', () => {
  assert.equal(
    leadPictureUrl('https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/f560/live/lead.jpg'),
    `https://ichef.bbci.co.uk/ace/standard/${LEAD_PICTURE_WIDTH}/cpsprodpb/f560/live/lead.jpg`,
  );
  // The size the feed stated has to agree with the number in the address.
  assert.equal(
    leadPictureUrl('https://cdn.example/240/lead.jpg', 460),
    'https://cdn.example/240/lead.jpg',
  );
  // A year, an id or a rendition that already fills the column is not a thumbnail.
  assert.equal(
    leadPictureUrl('https://cdn.example/2026/12/lead.jpg'),
    'https://cdn.example/2026/12/lead.jpg',
  );
  // A query can carry a signature; editing one is what hid pictures before.
  assert.equal(
    leadPictureUrl('https://cdn.example/lead.jpg?width=240&s=abc'),
    'https://cdn.example/lead.jpg?width=240&s=abc',
  );
});

test('a stored thumbnail is repaired to the lead-size rendition', () => {
  const stored = {
    id: 'd',
    bannerImage: 'https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/f560/live/lead.jpg',
    pictureCleanerVersion: 1,
  };

  const repaired = withPictureDecoded(stored);
  assert.equal(
    repaired.bannerImage,
    `https://ichef.bbci.co.uk/ace/standard/${LEAD_PICTURE_WIDTH}/cpsprodpb/f560/live/lead.jpg`,
  );
  assert.equal(repaired.pictureCleanerVersion, PICTURE_CLEANER_VERSION);
});

test('a version 1 address is widened but never decoded a second time', () => {
  const stored = {
    id: 'e',
    bannerImage: 'https://proxy.example/picture?caption=Tom &amp; Jerry',
    pictureCleanerVersion: 1,
  };

  assert.equal(withPictureDecoded(stored).bannerImage, 'https://proxy.example/picture?caption=Tom &amp; Jerry');
});
