import test from 'node:test';
import assert from 'node:assert/strict';

import { buildDeskEdition } from '../lib/deskBuild.ts';
import {
  applyDeskAnalysisPatch,
  buildDeskAnalysisPrompt,
  deskAnalysisStatus,
  parseDeskAnalysisResponse,
  runDeskAnalysis,
} from '../lib/deskAnalysis.ts';
import type { DeskSlateSource } from '../lib/deskTypes.ts';

const NOW = Date.parse('2026-12-10T12:00:00Z');

const slate = (overrides: Partial<DeskSlateSource> = {}): DeskSlateSource => ({
  id: 'source',
  title: 'Source',
  feedUrl: 'https://example.com/feed',
  folder: 'World',
  country: 'UK',
  region: 'World',
  ...overrides,
});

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

const build = () => {
  const guardian = slate({ id: 'guardian', title: 'The Guardian World' });
  const bbc = slate({ id: 'bbc', title: 'BBC News' });
  const built = buildDeskEdition({
    items: [
      item({
        id: 'g-1',
        source: guardian.title,
        title: 'AI chip rules tighten as powers court alternative supply',
        summary: 'New licensing rules target advanced accelerators, with exemptions for allied fabs.',
        fullText: 'New licensing rules target advanced accelerators, with exemptions for allied fabs.',
        publishedAtMs: NOW - 60 * 60 * 1000,
      }),
    ],
    slate: [guardian, bbc],
    statuses: [
      { title: guardian.title, feedUrl: guardian.feedUrl, ok: true, itemCount: 1 },
      { title: bbc.title, feedUrl: bbc.feedUrl, ok: false, itemCount: 0, error: 'No articles.' },
    ],
    now: NOW,
  });
  return { built, guardian, bbc };
};

test('provider analysis updates why, framing and actual voice without touching gaps', () => {
  const { built, guardian } = build();
  const guardianPaper = built.edition.papers.find(paper => paper.outlet === guardian.title);
  assert.ok(guardianPaper);

  const result = applyDeskAnalysisPatch(built.edition, {
    stories: [{ id: built.edition.stories[0].id, whyItMatters: 'The rules could reshape the supply chain.' }],
    papers: [
      {
        id: guardianPaper.id,
        voice: {
          kind: 'actual',
          text: 'The rules are a race to control the next supply chain.',
          source: 'The Guardian',
          date: '10 Dec 2026',
        },
        framing: 'The Guardian frames the rules as an industrial-policy race.',
      },
    ],
  });

  assert.equal(result.applied, true);
  assert.equal(result.edition.stories[0].whyStatus, 'analysed');
  assert.match(result.edition.stories[0].whyItMatters, /supply chain/);
  assert.equal(result.edition.papers.find(paper => paper.id === guardianPaper.id)?.voice.kind, 'actual');
  assert.equal(result.edition.papers.find(paper => paper.id === guardianPaper.id)?.framingStatus, 'inferred');
  assert.equal(result.edition.meta.analysis, 'inferred');
});

test('a provider null voice is shown as no voice, and an empty patch changes nothing', () => {
  const { built, guardian } = build();
  const guardianPaper = built.edition.papers.find(paper => paper.outlet === guardian.title);
  assert.ok(guardianPaper);

  const noVoice = applyDeskAnalysisPatch(built.edition, {
    papers: [{ id: guardianPaper.id, voice: null, framing: 'A neutral inference from the lead.' }],
  });
  assert.equal(noVoice.applied, true);
  assert.equal(noVoice.edition.papers.find(paper => paper.id === guardianPaper.id)?.voice.kind, 'none');
  assert.equal(noVoice.edition.papers.find(paper => paper.id === guardianPaper.id)?.framingStatus, 'inferred');

  const untouched = applyDeskAnalysisPatch(built.edition, {});
  assert.equal(untouched.applied, false);
  assert.equal(untouched.edition.meta.analysis, 'coverage');
});

test('the analysis parser reads nested patches and ignores malformed entries', () => {
  const patch = parseDeskAnalysisResponse({
    analysis: {
      stories: [{ id: 's1', whyItMatters: 'Why it matters.' }, { id: 'bad' }],
      papers: [
        { id: 'p1', voice: { kind: 'actual', text: 'A quote.', source: 'Paper', date: '9 Dec 2026' }, framing: 'A frame.' },
        { id: 'p2', voice: { kind: 'actual', text: '' }, framing: '' },
      ],
      contrasts: [{ id: 'c1', pairs: [{ outlet: 'A', claim: 'One' }, { outlet: 'B', claim: 'Two' }] }],
    },
  });

  assert.equal(patch.stories?.length, 1);
  assert.equal(patch.papers?.length, 1);
  assert.equal(patch.contrasts?.length, 1);
  assert.equal(patch.papers?.[0].voice?.kind, 'actual');
});

test('the desk prompt asks for a dated voice and a marked translation', () => {
  const { built } = build();
  const prompt = buildDeskAnalysisPrompt({
    edition: built.edition,
    items: [
      {
        id: 'g-1',
        url: 'https://example.com/story',
        outlet: 'The Guardian World',
        title: 'AI chip rules tighten',
        summary: 'New licensing rules.',
        access: 'summary',
        text: 'New licensing rules.',
      },
    ],
  });

  assert.match(prompt, /Do not invent quotes/);
  assert.match(prompt, /translation/);
  assert.match(prompt, /give the date the words were published/);
  assert.match(prompt, new RegExp(built.edition.stories[0].id));
});

test('the analysis status says why the desk fell back to coverage', () => {
  const notConfigured = deskAnalysisStatus({
    hasStories: true,
    configured: false,
    analyzed: false,
    warnings: [],
    notConfiguredReason: 'No provider is configured for the edition.',
  });
  assert.equal(notConfigured.status, 'not-configured');
    assert.equal(notConfigured.reason, 'No provider is configured for the edition.');

  const failed = deskAnalysisStatus({
    hasStories: true,
    configured: true,
    analyzed: false,
    warnings: ['Provider analysis unavailable — coverage only. provider down'],
    notConfiguredReason: '',
  });
  assert.equal(failed.status, 'failed');
  assert.match(failed.reason ?? '', /provider down/);

  assert.equal(
    deskAnalysisStatus({ hasStories: true, configured: true, analyzed: true, warnings: [], notConfiguredReason: '' }).status,
    'inferred',
  );
  assert.equal(
    deskAnalysisStatus({ hasStories: false, configured: true, analyzed: false, warnings: [], notConfiguredReason: '' }).status,
    'skipped',
  );
});

test('runDeskAnalysis applies a provider reply and falls back to coverage on failure', async () => {
  const { built, guardian } = build();
  const guardianPaper = built.edition.papers.find(paper => paper.outlet === guardian.title);
  assert.ok(guardianPaper);

  const items = [
    item({
      id: 'g-1',
      source: guardian.title,
      title: 'AI chip rules tighten as powers court alternative supply',
      summary: 'New licensing rules target advanced accelerators.',
      fullText: 'New licensing rules target advanced accelerators.',
      url: 'https://example.com/guardian-story',
      publishedAtMs: NOW - 60 * 60 * 1000,
    }),
  ];

  const ok = await runDeskAnalysis({
    edition: built.edition,
    items,
    config: { provider: 'openai-compatible', apiKey: 'test-key', baseUrl: 'https://example.com/v1', model: 'test-model' },
    callModel: async () => ({
      stories: [{ id: built.edition.stories[0].id, whyItMatters: 'The rules could reshape the supply chain.' }],
      papers: [
        {
          id: guardianPaper.id,
          voice: { kind: 'actual', text: 'A race to control the next supply chain.', source: 'The Guardian', date: '10 Dec 2026' },
          framing: 'The Guardian frames it as industrial policy.',
        },
      ],
    }),
  });

  assert.equal(ok.analyzed, true);
  assert.equal(ok.edition.stories[0].whyStatus, 'analysed');
  assert.equal(ok.edition.papers.find(paper => paper.id === guardianPaper.id)?.voice.kind, 'actual');
  assert.equal(ok.edition.papers.find(paper => paper.id === guardianPaper.id)?.voice.date, '10 Dec 2026');
  assert.equal(ok.edition.meta.analysis, 'inferred');

  const failed = await runDeskAnalysis({
    edition: built.edition,
    items,
    config: { provider: 'openai-compatible', apiKey: 'test-key', baseUrl: 'https://example.com/v1', model: 'test-model' },
    callModel: async () => {
      throw new Error('provider down');
    },
  });

  assert.equal(failed.analyzed, false);
  assert.match(failed.warnings[0], /provider down/);
  assert.equal(failed.edition.meta.analysis, 'coverage');
  assert.equal(failed.edition.stories[0].whyStatus, 'coverage');
});

test('a voice without a date is not shown, and translation needs a non-English lead', () => {
  const { built, guardian } = build();
  const guardianPaper = built.edition.papers.find(paper => paper.outlet === guardian.title);
  assert.ok(guardianPaper);

  const undated = applyDeskAnalysisPatch(built.edition, {
    papers: [{
      id: guardianPaper.id,
      voice: { kind: 'actual', text: 'A line without a date.', source: 'The Guardian' },
    }],
  });
  assert.equal(undated.applied, false);
  assert.equal(undated.edition.papers.find(paper => paper.id === guardianPaper.id)?.voice.kind, 'none');

  const translated = applyDeskAnalysisPatch(built.edition, {
    papers: [{
      id: guardianPaper.id,
      translation: { title: 'Rules tighten', summary: 'A summary in English.' },
    }],
  });
  assert.equal(translated.edition.papers.find(paper => paper.id === guardianPaper.id)?.translation, undefined);
});