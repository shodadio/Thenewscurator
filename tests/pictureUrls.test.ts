import test from 'node:test';
import assert from 'node:assert/strict';

import { LEAD_PICTURE_WIDTH, PICTURE_CLEANER_VERSION, decodePictureUrl, declaredPictureWidth, leadPictureUrl, pictureIdentity, withBiggestLeadPicture, withPictureDecoded } from '../lib/pictureUrls.ts';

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

test('two renditions of one photo are one picture', () => {
  // The Guardian signs a query, the BBC puts the width in a path segment, the AP writes it as a
  // compound segment. Each pair below is one photograph at two sizes.
  const pairs: Array<[string, string]> = [
    [
      'https://i.guim.co.uk/img/media/25baeec4/408_0_2915_2333/master/2915.jpg?width=140&quality=85&s=aaa',
      'https://i.guim.co.uk/img/media/25baeec4/408_0_2915_2333/master/2915.jpg?width=1200&quality=85&s=bbb',
    ],
    [
      'https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/91a2/live/lead.jpg',
      'https://ichef.bbci.co.uk/ace/standard/1600/cpsprodpb/91a2/live/lead.jpg',
    ],
    [
      'https://dims.apnews.com/dims4/default/hash/2147483647/strip/true/crop/6000x4000+0+0/resize/599x399!/quality/90/?url=asset',
      'https://dims.apnews.com/dims4/default/hash/2147483647/strip/true/crop/6000x4000+0+0/resize/1024x683!/quality/90/?url=asset',
    ],
  ];

  for (const [small, large] of pairs) {
    assert.ok(pictureIdentity(small), `a web address has an identity: ${small}`);
    assert.equal(pictureIdentity(small), pictureIdentity(large), 'the size in the address is not part of the picture');
  }

  // Two photographs on one host, and two separate renditions of one photograph, stay apart.
  assert.notEqual(
    pictureIdentity('https://cdn.example/media/123456/lead.jpg'),
    pictureIdentity('https://cdn.example/media/654321/lead.jpg'),
  );
  assert.notEqual(
    pictureIdentity('https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/91a2/live/a.jpg'),
    pictureIdentity('https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/91a2/live/b.jpg'),
  );
  assert.equal(pictureIdentity('not an address'), '');
  assert.equal(pictureIdentity(''), '');
});

test('the width an address names for itself is read from either shape', () => {
  assert.equal(declaredPictureWidth('https://cdn.example/a.jpg?width=140&quality=85&s=aaa'), 140);
  assert.equal(declaredPictureWidth('https://ichef.bbci.co.uk/ace/standard/240/x/lead.jpg'), 240);
  assert.equal(declaredPictureWidth('https://cdn.example/resize/599x399!/quality/90/?url=asset'), 599);
  assert.equal(declaredPictureWidth('https://cdn.example/2026/12/lead.jpg'), 0);
  assert.equal(declaredPictureWidth('https://cdn.example/lead.jpg'), 0);
});

test('the page\u2019s larger copy leads, and the body stops repeating it', () => {
  const copy = (width: number) =>
    `https://i.guim.co.uk/img/media/25baeec4/x/master/2915.jpg?width=${width}&quality=85&s=${width}`;

  const folded = withBiggestLeadPicture({
    bannerImage: copy(140),
    fullText: `The opening line of the piece.\n\n![Photograph: AP](${copy(1200)})\n\nThe rest of the piece.`,
  });
  assert.equal(folded.bannerImage, copy(1200), 'the lead takes the larger copy');
  assert.equal(folded.fullText.includes('25baeec4'), false, 'the body no longer repeats the photograph');
  assert.ok(folded.fullText.includes('The opening line of the piece.'));
  assert.ok(folded.fullText.includes('The rest of the piece.'));

  // A body copy smaller than the lead leaves the lead where it is, and still goes.
  const smaller = withBiggestLeadPicture({ bannerImage: copy(1200), fullText: `Text.\n\n![Credit](${copy(140)})` });
  assert.equal(smaller.bannerImage, copy(1200));
  assert.equal(smaller.fullText, 'Text.');

  // A picture that is not the lead is the piece's own and stays in the body.
  const other = withBiggestLeadPicture({ bannerImage: copy(140), fullText: `Text.\n\n![Chart](https://cdn.example/chart.png)` });
  assert.equal(other.bannerImage, copy(140));
  assert.ok(other.fullText.includes('chart.png'));
});

test('a version 1 address is widened but never decoded a second time', () => {
  const stored = {
    id: 'e',
    bannerImage: 'https://proxy.example/picture?caption=Tom &amp; Jerry',
    pictureCleanerVersion: 1,
  };

  assert.equal(withPictureDecoded(stored).bannerImage, 'https://proxy.example/picture?caption=Tom &amp; Jerry');
});
