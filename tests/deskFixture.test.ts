import test from 'node:test';
import assert from 'node:assert/strict';

import { createDeskFixture } from '../src/lib/deskFixture.ts';

test('fixture edition has the expected desk shape', () => {
  const edition = createDeskFixture(1000);

  assert.equal(edition.fixture, true);
  assert.equal(edition.windowHours, 24);
  assert.equal(edition.generatedAt, 1000);
  assert.equal(edition.id, 'desk-fixture-1000');
  assert.equal(edition.stories.length, 3);
  assert.equal(edition.papers.length, 6);
  assert.equal(edition.contrasts.length, 2);
  assert.equal(edition.missed.length, 3);
  assert.equal(edition.meta.sources, 10);
  assert.equal(edition.meta.items, 48);
  assert.equal(edition.meta.warningCount, edition.warnings.length);
});

test('every paper carries a voice and a labelled framing', () => {
  const edition = createDeskFixture();

  for (const paper of edition.papers) {
    assert.ok(paper.voice.text.length > 0, `${paper.id}: voice text`);
    assert.ok(paper.voice.source.length > 0, `${paper.id}: voice source`);
    assert.ok(paper.framing.length > 0, `${paper.id}: framing`);

    if (paper.voice.kind === 'actual') {
      assert.ok(paper.voice.text.length > 20, `${paper.id}: actual voice should be substantive`);
    }
  }
});

test('paper ids and outlets are unique', () => {
  const edition = createDeskFixture();
  const ids = edition.papers.map((paper) => paper.id);
  const outlets = edition.papers.map((paper) => paper.outlet);

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(outlets).size, outlets.length);
});

test('translated papers name their source language', () => {
  const edition = createDeskFixture();
  const translated = edition.papers.filter((paper) => paper.translatedFrom);

  assert.equal(translated.length, 2);
  assert.deepEqual(translated.map((paper) => paper.translatedFrom).sort(), ['de', 'fr']);
});

test('a new timestamp produces a new fixture id', () => {
  const first = createDeskFixture(1);
  const second = createDeskFixture(2);

  assert.notEqual(first.id, second.id);
  assert.equal(second.generatedAt, 2);
});