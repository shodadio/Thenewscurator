import test from 'node:test';
import assert from 'node:assert/strict';

import { buildDeskEdition } from '../lib/deskBuild.ts';
import type { DeskFeedStatus, DeskSlateSource } from '../lib/deskTypes.ts';

const NOW = Date.parse('2026-12-10T12:00:00Z');

const item = (overrides: Record<string, unknown>) => ({
  id: 'item',
  source: 'Source',
  title: 'Title',
  summary: 'Summary',
  url: 'https://example.com/story',
  publishedAtMs: NOW - 60 * 60 * 1000,
  fullText: 'Summary',
  stub: false,
  teaser: false,
  ...overrides,
});

const status = (source: DeskSlateSource, ok: boolean, itemCount: number, error?: string): DeskFeedStatus => ({
  title: source.title,
  feedUrl: source.feedUrl,
  ok,
  itemCount,
  error,
});

const slate = (overrides: Partial<DeskSlateSource> = {}): DeskSlateSource => ({
  id: 'source',
  title: 'Source',
  feedUrl: 'https://example.com/feed',
  folder: 'World',
  country: 'UK',
  region: 'World',
  ...overrides,
});

test('clusters two outlets into one story and names the other report', () => {
  const guardian = slate({ id: 'guardian', title: 'The Guardian World', region: 'UK / Global' });
  const alJazeera = slate({ id: 'aljazeera', title: 'Al Jazeera', region: 'Middle East / Global' });
  const bbc = slate({ id: 'bbc', title: 'BBC News', region: 'UK / Global' });

  const items = [
    item({
      id: 'guardian-1',
      source: guardian.title,
      title: 'AI chip rules tighten as powers court alternative supply',
      summary: 'New licensing rules target advanced accelerators, with exemptions for allied fabs.',
      fullText: 'New licensing rules target advanced accelerators, with exemptions for allied fabs. More detail follows here.',
      publishedAtMs: NOW - 60 * 60 * 1000,
    }),
    item({
      id: 'aljazeera-1',
      source: alJazeera.title,
      title: 'AI chip rules tighten as powers court alternative supply',
      summary: 'New licensing rules target advanced accelerators, with exemptions for allied fabs.',
      publishedAtMs: NOW - 2 * 60 * 60 * 1000,
    }),
  ];

  const built = buildDeskEdition({
    items,
    slate: [guardian, alJazeera, bbc],
    statuses: [
      status(guardian, true, 2),
      status(alJazeera, true, 1),
      status(bbc, false, 0, 'This feed returned no articles.'),
    ],
    now: NOW,
    storyCount: 6,
  });

  assert.equal(built.edition.stories.length, 1);
  assert.equal(built.edition.stories[0].alsoReportedBy.includes('Al Jazeera'), true);
  assert.match(built.edition.stories[0].whyItMatters, /2 outlets/);
  assert.equal(built.edition.stories[0].whyStatus, 'coverage');

  assert.equal(built.edition.papers.length, 3);
  const bbcPaper = built.edition.papers.find(paper => paper.outlet === 'BBC News');
  assert.ok(bbcPaper);
  assert.match(bbcPaper.leadTitle, /No lead from BBC News/);
  assert.equal(bbcPaper.access, 'dead');
  assert.equal(bbcPaper.gapReason, 'dead');
  assert.equal(bbcPaper.framingStatus, 'unavailable');

  assert.equal(built.edition.contrasts.length, 1);
  assert.equal(built.edition.contrasts[0].basis, 'headlines');
  assert.deepEqual(built.edition.contrasts[0].pairs.map(pair => pair.outlet).sort(), [
    'Al Jazeera',
    'The Guardian World',
  ]);

  assert.ok(built.edition.warnings.some(warning => warning.includes('BBC News')));
  assert.equal(built.edition.meta.analysis, 'coverage');
  assert.equal(built.edition.meta.items, 2);
});

test('marks a German original without claiming a translation', () => {
  const spiegel = slate({
    id: 'spiegel',
    title: 'Der Spiegel',
    country: 'Europe / Germany',
    region: 'Europe',
    sourceLanguage: 'de',
  });

  const built = buildDeskEdition({
    items: [
      item({
        id: 'spiegel-1',
        source: spiegel.title,
        title: 'Exportbeschränkungen für AI-Chips',
        summary: 'Neue Lizenzen zielen auf schnelle Beschleuniger.',
        publishedAtMs: NOW - 30 * 60 * 1000,
      }),
    ],
    slate: [spiegel],
    statuses: [status(spiegel, true, 1)],
    now: NOW,
  });

  const paper = built.edition.papers[0];
  assert.equal(paper.sourceLanguage, 'de');
  assert.equal(paper.translation, undefined);
  assert.equal(paper.voice.kind, 'none');
  assert.equal(paper.framingStatus, 'unavailable');
  assert.equal(built.edition.meta.analysis, 'coverage');
});

test('labels full text, summary, news and headline from the feed fields', () => {
  const full = slate({ id: 'full', title: 'Full Paper' });
  const summary = slate({ id: 'summary', title: 'Summary Paper' });
  const headline = slate({ id: 'headline', title: 'Headline Paper' });
  const news = slate({ id: 'news', title: 'News Paper' });

  const items = [
    item({
      id: 'full-1',
      source: full.title,
      title: 'A full reporting story',
      summary: 'A long summary that is clearly more than a headline.',
      fullText: `${'Full body text. '.repeat(120)}`,
      stub: false,
      teaser: false,
      publishedAtMs: NOW - 60 * 60 * 1000,
    }),
    item({
      id: 'summary-1',
      source: summary.title,
      title: 'A summary-only story',
      summary: 'A summary that is long enough to be more than a headline but clearly not a full body, with a second sentence to make the point.',
      fullText: 'A summary that is long enough to be more than a headline but clearly not a full body, with a second sentence to make the point.',
      stub: true,
      publishedAtMs: NOW - 2 * 60 * 60 * 1000,
    }),
    item({
      id: 'headline-1',
      source: headline.title,
      title: 'Only a headline is available',
      summary: 'Only a headline is available',
      stub: true,
      publishedAtMs: NOW - 3 * 60 * 60 * 1000,
    }),
    item({
      id: 'news-1',
      source: news.title,
      title: 'A brief wire note',
      summary: 'Brief',
      stub: true,
      publishedAtMs: NOW - 4 * 60 * 60 * 1000,
    }),
  ];

  const built = buildDeskEdition({
    items,
    slate: [full, summary, headline, news],
    statuses: [full, summary, headline, news].map(source => status(source, true, 1)),
    now: NOW,
  });

  const access = Object.fromEntries(
    built.edition.papers.map(paper => [paper.outlet, paper.access]),
  );
  assert.equal(access['Full Paper'], 'full');
  assert.equal(access['Summary Paper'], 'summary');
  assert.equal(access['Headline Paper'], 'headline');
  assert.equal(access['News Paper'], 'news');
});

test('a dead feed, a paywalled lead and a bare headline each say what they are', () => {
  const dead = slate({ id: 'dead', title: 'Dead Paper' });
  const empty = slate({ id: 'empty', title: 'Empty Paper' });
  const paid = slate({ id: 'paid', title: 'Paid Paper' });
  const headline = slate({ id: 'headline', title: 'Headline Paper' });
  const summary = slate({ id: 'summary', title: 'Summary Paper' });

  const built = buildDeskEdition({
    items: [
      item({
        id: 'paid-1',
        source: paid.title,
        title: 'The long read',
        summary: 'The opening line. Already a subscriber? Subscribe to continue reading.',
        fullText: 'The opening line. Already a subscriber? Subscribe to continue reading.',
        teaser: true,
        publishedAtMs: NOW - 30 * 60 * 1000,
      }),
      item({
        id: 'headline-1',
        source: headline.title,
        title: 'Only the headline',
        summary: 'Only the headline',
        stub: true,
        publishedAtMs: NOW - 60 * 60 * 1000,
      }),
      item({
        id: 'summary-1',
        source: summary.title,
        title: 'A summary lead',
        summary: 'A summary long enough to be real text, with a second sentence that makes the point clearly.',
        stub: true,
        publishedAtMs: NOW - 90 * 60 * 1000,
      }),
    ],
    slate: [dead, empty, paid, headline, summary],
    statuses: [
      status(dead, false, 0, 'Feed request failed'),
      status(empty, true, 0),
      status(paid, true, 1),
      status(headline, true, 1),
      status(summary, true, 1),
    ],
    now: NOW,
  });

  const access = Object.fromEntries(
    built.edition.papers.map(paper => [paper.outlet, paper.access]),
  );
  assert.equal(access['Paid Paper'], 'paywalled');
  assert.equal(access['Headline Paper'], 'headline');
  assert.equal(access['Summary Paper'], 'summary');

  const deadPaper = built.edition.papers.find(paper => paper.outlet === 'Dead Paper');
  assert.ok(deadPaper);
  assert.equal(deadPaper.access, 'dead');
  assert.equal(deadPaper.gapReason, 'dead');
  assert.match(deadPaper.leadSummary, /did not answer/);

  const emptyPaper = built.edition.papers.find(paper => paper.outlet === 'Empty Paper');
  assert.ok(emptyPaper);
  assert.equal(emptyPaper.gapReason, 'empty');
  assert.match(emptyPaper.leadSummary, /answered but carried no item/);

  assert.ok(built.edition.warnings.some(warning => /paywalled/.test(warning)));
  assert.ok(built.edition.warnings.some(warning => warning.includes('Dead Paper')));
});

test('an empty feed pool returns an empty edition, not gap cards', () => {
  const guardian = slate({ id: 'guardian', title: 'The Guardian World' });
  const bbc = slate({ id: 'bbc', title: 'BBC News' });

  const built = buildDeskEdition({
    items: [],
    slate: [guardian, bbc],
    statuses: [status(guardian, false, 0, 'Feed request failed'), status(bbc, false, 0, 'Feed request failed')],
    now: NOW,
  });

  assert.equal(built.edition.stories.length, 0);
  assert.equal(built.edition.papers.length, 0);
  assert.equal(built.edition.meta.items, 0);
  assert.ok(built.edition.warnings.some(warning => warning.includes('No items in the last 24 hours')));
});

test('the same inputs produce the same edition', () => {
  const guardian = slate({ id: 'guardian', title: 'The Guardian World' });
  const alJazeera = slate({ id: 'aljazeera', title: 'Al Jazeera' });
  const items = [
    item({ id: 'g-1', source: guardian.title, title: 'One story', summary: 'First summary.' }),
    item({ id: 'a-1', source: alJazeera.title, title: 'One story', summary: 'First summary.' }),
  ];
  const input = {
    items,
    slate: [guardian, alJazeera],
    statuses: [status(guardian, true, 1), status(alJazeera, true, 1)],
    now: NOW,
  };

  assert.deepEqual(buildDeskEdition(input).edition, buildDeskEdition(input).edition);
});

test('a failed feed is one warning, not a failure and a gap', () => {
  const guardian = slate({ id: 'guardian', title: 'The Guardian World' });
  const bbc = slate({ id: 'bbc', title: 'BBC News' });

  const built = buildDeskEdition({
    items: [item({ source: guardian.title })],
    slate: [guardian, bbc],
    statuses: [
      status(guardian, true, 1),
      status(bbc, false, 0, 'This feed returned no articles.'),
    ],
    now: NOW,
  });

  assert.equal(built.edition.warnings.filter(warning => warning.includes('BBC News')).length, 1);
  assert.equal(built.edition.warnings.some(warning => warning.includes('no lead in the window')), false);
  assert.equal(built.edition.partial, true);
});

test('a gap in a feed that answered is a note, not a partial desk', () => {
  const guardian = slate({ id: 'guardian', title: 'The Guardian World' });
  const bbc = slate({ id: 'bbc', title: 'BBC News' });

  const built = buildDeskEdition({
    items: [item({ source: guardian.title })],
    slate: [guardian, bbc],
    statuses: [status(guardian, true, 1), status(bbc, true, 4)],
    now: NOW,
  });

  assert.ok(built.edition.warnings.some(warning => warning.includes('1 outlet had no lead')));
  assert.equal(built.edition.partial, false);
});

test('an undated item is left out of the 24-hour desk and named', () => {
  const guardian = slate({ id: 'guardian', title: 'The Guardian World' });

  const built = buildDeskEdition({
    items: [
      item({ id: 'dated', source: guardian.title }),
      item({
        id: 'undated',
        source: guardian.title,
        title: 'Undated story',
        url: 'https://example.com/undated',
        publishedAtMs: undefined,
      }),
    ],
    slate: [guardian],
    statuses: [status(guardian, true, 2)],
    now: NOW,
  });

  assert.equal(built.edition.meta.items, 1);
  assert.equal(built.edition.papers[0].leadTitle, 'Title');
  assert.ok(built.edition.warnings.some(warning => warning.includes('1 item had no date')));
  assert.equal(built.edition.partial, false);
});