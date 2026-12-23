// Provider analysis for the desk: the prompt, the response mapping, and the rule that a card
// stays coverage-only when the provider does not return a usable update. Keeping this pure means
// the voice/inference rules can be tested without a network or a provider key.

import type { DeskContrastPair, DeskEdition, DeskPaper } from './deskTypes';

export interface DeskAnalysisConfig {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface DeskAnalysisItem {
  id: string;
  url?: string;
  outlet: string;
  title: string;
  summary: string;
  access: string;
  sourceLanguage?: string;
  // The publication date the prompt shows the provider. A voice needs a date to be shown.
  published?: string;
  text: string;
}

export interface DeskStoryPatch {
  id: string;
  // The headline the reply printed; used when the id it gave names no card.
  headline?: string;
  whyItMatters?: string;
}

export interface DeskPaperPatch {
  id: string;
  headline?: string;
  voice?: { kind: 'actual' | 'none'; text: string; source: string; date?: string } | null;
  framing?: string;
  translation?: { title: string; summary: string } | null;
}

export interface DeskContrastPatch {
  id: string;
  headline?: string;
  pairs?: Array<{ outlet: string; claim: string }>;
}

export interface DeskAnalysisPatch {
  stories?: DeskStoryPatch[];
  papers?: DeskPaperPatch[];
  contrasts?: DeskContrastPatch[];
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

const isGapPaper = (paper: DeskPaper): boolean => paper.leadTitle.startsWith('No lead from ');

// The lead a paper card shows, matched the way the prompt matches it.
const leadForPaper = (paper: DeskPaper, leads: DeskAnalysisItem[]): DeskAnalysisItem | undefined =>
  leads.find(
    item =>
      (paper.leadUrl && item.url === paper.leadUrl) ||
      item.id === paper.leadUrl ||
      item.title === paper.leadTitle,
  );

const normaliseQuote = (value: string): string =>
  value.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

// A voice is shown only when its words appear in the lead the prompt supplied. An ellipsis may
// shorten the middle; a line that copies no words from the lead is dropped as not a quote.
export function quoteFoundInLead(quote: string, lead: DeskAnalysisItem | undefined): boolean {
  if (!lead) return false;
  const haystack = normaliseQuote(`${lead.title}\n${lead.summary}\n${lead.text}`);
  const needle = normaliseQuote(quote).replace(/^["'`]+|["'`]+$/g, '');
  if (!needle) return false;
  if (haystack.includes(needle)) return true;
  const parts = needle.split(/\s*(?:…|\.\.\.)\s*/).filter(Boolean);
  return parts.length > 1 && parts.every(part => haystack.includes(part));
}

const asPairs = (value: unknown): Array<{ outlet: string; claim: string }> =>
  Array.isArray(value)
    ? value
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .map(entry => ({ outlet: text(entry.outlet), claim: text(entry.claim) }))
        .filter(pair => pair.outlet && pair.claim)
        .slice(0, 3)
    : [];

const pickItem = (
  items: DeskAnalysisItem[],
  url: string | undefined,
  title: string,
): DeskAnalysisItem | undefined => {
  const wantedUrl = text(url).toLowerCase();
  if (wantedUrl) {
    const byUrl = items.find(item => text(item.url).toLowerCase() === wantedUrl);
    if (byUrl) return byUrl;
  }
  const wanted = text(title).toLowerCase();
  return items.find(item => text(item.title).toLowerCase() === wanted);
};

// Only the leads the screen actually shows are sent. A paper with no lead is a gap, not a
// candidate for voice or framing, and the provider is never asked to invent one.
export function deskAnalysisItems(
  edition: DeskEdition,
  items: DeskAnalysisItem[],
): DeskAnalysisItem[] {
  const chosen: DeskAnalysisItem[] = [];
  const seen = new Set<string>();

  for (const story of edition.stories) {
    const item = pickItem(items, story.leadUrl, story.title);
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      chosen.push(item);
    }
  }

  for (const paper of edition.papers) {
    if (isGapPaper(paper)) continue;
    const item = pickItem(items, paper.leadUrl, paper.leadTitle);
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      chosen.push(item);
    }
  }

  return chosen;
}

export function buildDeskAnalysisPrompt({
  edition,
  items,
}: {
  edition: DeskEdition;
  items: DeskAnalysisItem[];
}): string {
  const leads = deskAnalysisItems(edition, items);

  const stories = edition.stories
    .map(story => {
      const lead = leads.find(
        item =>
          (story.leadUrl && item.url === story.leadUrl) ||
          item.id === story.leadUrl ||
          item.title === story.title,
      );
      return [
        `- id: ${story.id}`,
        `  headline: ${story.title}`,
        `  coverage: ${story.whyItMatters}`,
        `  also reported by: ${story.alsoReportedBy.join(' + ') || 'none'}`,
        `  lead: ${lead ? `${lead.outlet} — ${lead.title}\n    ${lead.summary}\n    ${lead.text}` : 'No lead text.'}`,
      ].join('\n');
    })
    .join('\n\n');

  const papers = edition.papers
    .filter(paper => !isGapPaper(paper))
    .map(paper => {
      const lead = leadForPaper(paper, leads);
      return [
        `- id: ${paper.id}`,
        `  outlet: ${paper.outlet}`,
        `  headline: ${paper.leadTitle}`,
        `  access: ${paper.access}`,
        `  language: ${paper.sourceLanguage || 'en'}`,
        `  published: ${lead?.published || 'unknown'}`,
        `  lead: ${lead ? `${lead.title}\n    ${lead.summary}\n    ${lead.text}` : 'No lead text.'}`,
      ].join('\n');
    })
    .join('\n\n');

  const contrasts = edition.contrasts
    .map(
      contrast =>
        `- id: ${contrast.id}\n  story: ${contrast.title}\n  pairs: ${contrast.pairs
          .map(pair => `${pair.outlet}: ${pair.claim}`)
          .join(' | ')}`,
    )
    .join('\n\n');

  return `You are editing the News Curator's Editorial Desk. Use only the coverage below. Do not invent quotes, sources, dates, editorials, or framing. Return one JSON object and nothing else.

Rules:
- whyItMatters: one or two factual sentences on why the story matters now. Do not use it as a place to guess at intent.
- voice: set it only when the supplied lead text contains an actual opinion, column, leader, or editor's note by a named author or editorial board. Copy the words exactly as they appear in the lead text (an ellipsis may shorten the middle), name the source, and give the date the words were published, using the published value above. Only words that appear in the lead are kept. Keep it under 500 characters. If the text is news reporting or only a summary, or you cannot give both a source and a date, set voice to null. Never present an inference as an editorial.
- translation: when a paper's language is not en, translate its headline and summary into English. Keep names, places and numbers as they are, and stay faithful to the words. When the language is en, or there is no lead, set translation to null.
- framing: one sentence that is explicitly an inference from the lead, not an editorial. Keep it under 240 characters.
- contrasts: only return a contrast when it has at least two pairs; each claim is that paper's angle on the shared story, under 180 characters, not a fake quote.
- Omit any card you cannot update rather than guessing. Never invent a date, a quote, or a translation of words you were not given.
- Keep each id exactly as shown. If you use a different id for a card, also give its headline in the "headline" field so the card can still be found.
- Return this shape:
{"stories":[{"id":"...","whyItMatters":"..."}],"papers":[{"id":"...","voice":{"kind":"actual","text":"...","source":"...","date":"..."}|null,"translation":{"title":"...","summary":"..."}|null,"framing":"..."}],"contrasts":[{"id":"...","pairs":[{"outlet":"...","claim":"..."}]}]}

STORIES
${stories || 'None.'}

PAPERS
${papers || 'None.'}

CONTRASTS
${contrasts || 'None.'}`;
}

const entryId = (entry: any): string => (typeof entry.id === 'string' ? entry.id : '');

// The provider sometimes names a card by its headline instead of the id it was given.
const entryHeadline = (entry: any): string | undefined => text(entry.headline) || text(entry.title) || undefined;

const namesCard = (entry: any): boolean =>
  Boolean(entry) && typeof entry === 'object' &&
  (typeof entry.id === 'string' || Boolean(entryHeadline(entry)));

export function parseDeskAnalysisResponse(data: any): DeskAnalysisPatch {
  const root = data?.analysis && typeof data.analysis === 'object' ? data.analysis : data;
  const asPatch = (value: any): DeskAnalysisPatch => ({
    stories: Array.isArray(value?.stories)
      ? value.stories
          .filter(namesCard)
          .map((entry: any) => ({
            id: entryId(entry),
            headline: entryHeadline(entry),
            whyItMatters: text(entry.whyItMatters) || undefined,
          }))
          .filter((entry: any) => Boolean(entry.whyItMatters))
      : [],
    papers: Array.isArray(value?.papers)
      ? value.papers
          .filter(namesCard)
          .map((entry: any) => {
            const translationTitle = text(entry.translation?.title);
            const translationSummary = text(entry.translation?.summary);
            return {
              id: entryId(entry),
              headline: entryHeadline(entry),
              voice:
                entry.voice === null
                  ? null
                  : entry.voice && entry.voice.kind === 'actual' && text(entry.voice.text) && text(entry.voice.date)
                    ? {
                        kind: 'actual' as const,
                        text: truncate(text(entry.voice.text), 500),
                        source: text(entry.voice.source) || 'Not analysed',
                        date: truncate(text(entry.voice.date), 40),
                      }
                    : undefined,
              framing: text(entry.framing) || undefined,
              translation: entry.translation === null
                ? null
                : translationTitle && translationSummary
                  ? {
                      title: truncate(translationTitle, 240),
                      summary: truncate(translationSummary, 600),
                    }
                  : undefined,
            };
          })
          .filter((entry: any) => Boolean(entry.framing || entry.voice || entry.translation))
      : [],
    contrasts: Array.isArray(value?.contrasts)
      ? value.contrasts
          .filter(namesCard)
          .map((entry: any) => ({
            id: entryId(entry),
            headline: entryHeadline(entry),
            pairs: asPairs(entry.pairs),
          }))
          .filter((entry: any) => entry.pairs.length >= 2)
      : [],
  });

  // The provider may wrap the patch under a key; accept either the patch or a wrapper with one.
  const direct = asPatch(root);
  if ((direct.stories?.length || direct.papers?.length || direct.contrasts?.length)) return direct;

  for (const key of ['result', 'data', 'analysis']) {
    const nested = root?.[key];
    if (nested && typeof nested === 'object') {
      const patched = asPatch(nested);
      if (patched.stories?.length || patched.papers?.length || patched.contrasts?.length) return patched;
    }
  }

  return direct;
}

// Match each patch entry to a card: by its id, or, when the provider renamed or dropped it, by
// the headline printed beside it. An entry that names no card is left out rather than guessed.
export function matchDeskPatch(edition: DeskEdition, patch: DeskAnalysisPatch): DeskAnalysisPatch {
  const key = (value: string): string => value.trim().toLowerCase();
  const match = <T extends { id: string }>(
    cards: T[],
    id: string,
    headline: string | undefined,
    titleOf: (card: T) => string,
  ): T | undefined =>
    cards.find(card => card.id === id) ??
    (headline ? cards.find(card => key(titleOf(card)) === key(headline)) : undefined);

  return {
    stories: patch.stories?.flatMap(entry => {
      const story = match(edition.stories, entry.id, entry.headline, item => item.title);
      return story ? [{ ...entry, id: story.id }] : [];
    }),
    papers: patch.papers?.flatMap(entry => {
      const paper = match(edition.papers, entry.id, entry.headline, item => item.leadTitle);
      return paper ? [{ ...entry, id: paper.id }] : [];
    }),
    contrasts: patch.contrasts?.flatMap(entry => {
      const contrast = match(edition.contrasts, entry.id, entry.headline, item => item.title);
      return contrast ? [{ ...entry, id: contrast.id }] : [];
    }),
  };
}

export interface DeskAnalysisApplyResult {
  edition: DeskEdition;
  applied: boolean;
  updated: { stories: number; papers: number; contrasts: number };
}

export interface DeskAnalysisRunInput {
  edition: DeskEdition;
  items: any[];
  config: DeskAnalysisConfig;
  callModel: (config: DeskAnalysisConfig, prompt: string) => Promise<any>;
}

export interface DeskAnalysisRunResult {
  edition: DeskEdition;
  warnings: string[];
  analyzed: boolean;
}

const asDeskText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const clipDeskText = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

// The route hands over the raw feed items; this maps only the fields the prompt needs. Keeping it
// here means the same mapping is used by the server and by tests.
export function toDeskAnalysisItems(items: any[]): DeskAnalysisItem[] {
  return items.map(item => ({
    id: asDeskText(item.id || item.url || item.title),
    url: asDeskText(item.url),
    outlet: asDeskText(item.source),
    title: asDeskText(item.title),
    summary: asDeskText(item.summary),
    access: asDeskText(item.access) || (item.stub ? 'news' : 'summary'),
    sourceLanguage: item.sourceLanguage ? String(item.sourceLanguage) : undefined,
    published: Number.isFinite(Number(item.publishedAtMs))
      ? new Date(Number(item.publishedAtMs)).toISOString().slice(0, 10)
      : undefined,
    text: clipDeskText(asDeskText(item.fullText) || asDeskText(item.summary), 2000),
  }));
}

export type DeskAnalysisStatus = 'inferred' | 'not-configured' | 'failed' | 'skipped';

export interface DeskAnalysisStatusInput {
  hasStories: boolean;
  configured: boolean;
  analyzed: boolean;
  warnings: string[];
  notConfiguredReason: string;
}

// The status travels with the edition so the screen can say which provider it used, or exactly
// why it did not. A bare coverage flag cannot tell "no key" from "the call failed".
export const deskAnalysisStatus = (input: DeskAnalysisStatusInput): { status: DeskAnalysisStatus; reason?: string } => {
  if (!input.hasStories) return { status: 'skipped', reason: 'No stories in this build to analyse.' };
  if (!input.configured) return { status: 'not-configured', reason: input.notConfiguredReason };
  if (input.analyzed) return { status: 'inferred' };
  return { status: 'failed', reason: input.warnings[0] || 'The provider returned no usable updates.' };
};

export async function runDeskAnalysis({
  edition,
  items,
  config,
  callModel,
}: DeskAnalysisRunInput): Promise<DeskAnalysisRunResult> {
  if (edition.stories.length === 0) return { edition, warnings: [], analyzed: false };

  try {
    const deskItems = toDeskAnalysisItems(items);
    const prompt = buildDeskAnalysisPrompt({ edition, items: deskItems });
    const data = await callModel(config, prompt);
    const patch = matchDeskPatch(edition, parseDeskAnalysisResponse(data));
    // A voice whose words are not in the lead the prompt supplied is dropped, not shown.
    const leads = deskAnalysisItems(edition, deskItems);
    const verified: DeskAnalysisPatch = {
      ...patch,
      papers: patch.papers?.map(entry => {
        if (entry.voice?.kind !== 'actual') return entry;
        const paper = edition.papers.find(item => item.id === entry.id);
        const lead = paper ? leadForPaper(paper, leads) : undefined;
        if (quoteFoundInLead(entry.voice.text, lead)) return entry;
        return { ...entry, voice: undefined };
      }),
    };
    const result = applyDeskAnalysisPatch(edition, verified);

    if (!result.applied) {
      return {
        edition,
        warnings: ['Provider analysis returned no usable updates; coverage only.'],
        analyzed: false,
      };
    }

    const leadPapers = edition.papers.filter(paper => !paper.leadTitle.startsWith('No lead from ')).length;
    const analysedPapers = result.edition.papers.filter(
      paper => !paper.leadTitle.startsWith('No lead from ') && paper.framingStatus === 'inferred',
    ).length;
    const warnings: string[] = [];
    if (analysedPapers < leadPapers) {
      warnings.push(
        `Provider analysis framed ${analysedPapers} of ${leadPapers} paper leads; the rest remain coverage-only.`,
      );
    }
    const analysedStories = result.edition.stories.filter(story => story.whyStatus === 'analysed').length;
    if (analysedStories < edition.stories.length) {
      warnings.push(
        `Provider analysis covered ${analysedStories} of ${edition.stories.length} stories; the rest remain coverage-only.`,
      );
    }
    const nonEnglish = edition.papers.filter(
      paper => !paper.leadTitle.startsWith('No lead from ') &&
        paper.sourceLanguage && paper.sourceLanguage !== 'en',
    ).length;
    const translated = result.edition.papers.filter(paper => Boolean(paper.translation)).length;
    if (translated < nonEnglish) {
      warnings.push(
        `Provider translated ${translated} of ${nonEnglish} non-English leads; the rest stay in the original language.`,
      );
    }

    return { edition: result.edition, warnings, analyzed: true };
  } catch (err: any) {
    const message = String(err?.message || err).slice(0, 240);
    return {
      edition,
      warnings: [`Provider analysis unavailable — coverage only. ${message}`],
      analyzed: false,
    };
  }
}

export function applyDeskAnalysisPatch(
  edition: DeskEdition,
  patch: DeskAnalysisPatch,
): DeskAnalysisApplyResult {
  const stories = edition.stories.map(story => {
    const update = patch.stories?.find(entry => entry.id === story.id);
    if (!update?.whyItMatters) return story;
    return {
      ...story,
      whyItMatters: truncate(update.whyItMatters, 420),
      whyStatus: 'analysed' as const,
    };
  });

  const papers = edition.papers.map(paper => {
    const update = patch.papers?.find(entry => entry.id === paper.id);
    if (!update) return paper;

    let next: DeskPaper = paper;
    if (update.framing) {
      next = {
        ...next,
        framing: truncate(update.framing, 320),
        framingStatus: 'inferred' as const,
      };
    }

    if (update.translation === null) {
      next = { ...next, translation: undefined };
    } else if (
      update.translation &&
      paper.sourceLanguage &&
      paper.sourceLanguage !== 'en'
    ) {
      next = {
        ...next,
        translation: {
          title: truncate(update.translation.title, 240),
          summary: truncate(update.translation.summary, 600),
        },
      };
    }

    if (update.voice === null) {
      next = {
        ...next,
        voice: {
          kind: 'none',
          text: 'No opinion or leader text was supplied by this feed.',
          source: 'Not analysed',
        },
      };
    } else if (update.voice?.kind === 'actual' && text(update.voice.text) && text(update.voice.date)) {
      next = {
        ...next,
        voice: {
          kind: 'actual',
          text: truncate(text(update.voice.text), 500),
          source: text(update.voice.source) || 'Not analysed',
          date: truncate(text(update.voice.date), 40),
        },
      };
    }

    return next;
  });

  const contrasts = edition.contrasts.map(contrast => {
    const update = patch.contrasts?.find(entry => entry.id === contrast.id);
    if (!update || !update.pairs || update.pairs.length < 2) return contrast;
    // A claim is kept only for an outlet the contrast really pairs, under the outlet's own
    // name; an outlet the model added is never attributed to the desk.
    const outletByKey = new Map(
      contrast.pairs.map(pair => [pair.outlet.trim().toLowerCase(), pair.outlet] as const),
    );
    const seen = new Set<string>();
    const pairs: DeskContrastPair[] = [];
    for (const pair of update.pairs) {
      const key = pair.outlet.trim().toLowerCase();
      const outlet = outletByKey.get(key);
      if (!outlet || seen.has(key)) continue;
      seen.add(key);
      pairs.push({ outlet, claim: truncate(pair.claim, 180) });
      if (pairs.length === 3) break;
    }
    if (pairs.length < 2) return contrast;
    return { ...contrast, pairs, basis: 'analysis' as const };
  });

  const updated = {
    stories: stories.filter((story, index) => story !== edition.stories[index]).length,
    papers: papers.filter((paper, index) => paper !== edition.papers[index]).length,
    contrasts: contrasts.filter((contrast, index) => contrast !== edition.contrasts[index]).length,
  };

  if (updated.stories + updated.papers + updated.contrasts === 0) {
    return { edition, applied: false, updated };
  }

  return {
    edition: {
      ...edition,
      stories,
      papers,
      contrasts,
      meta: {
        ...edition.meta,
        analysis: 'inferred' as const,
        warningCount: edition.meta.warningCount,
      },
    },
    applied: true,
    updated,
  };
}