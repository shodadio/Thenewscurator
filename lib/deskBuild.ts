// The real desk build, as pure data mapping. The route fetches feeds; this module turns the
// fetched items into the same shape the screen renders. Keeping it pure means the clustering,
// the paper gaps and the warnings can be tested without a network or a provider.

import { clusterStories, withinDigestWindow } from './ranking';
import { deduplicateFeedArticles } from './feedDeduplication';
import type {
  DeskBuildInput,
  DeskBuildResult,
  DeskContrast,
  DeskContrastPair,
  DeskFeedStatus,
  DeskMissed,
  DeskPaper,
  DeskSlateSource,
  DeskStory,
} from './deskTypes';

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

const unique = (values: string[]): string[] => [...new Set(values.filter(Boolean))];

const sameSource = (item: { source?: unknown }, source: DeskSlateSource): boolean => {
  const itemSource = text(item.source).toLowerCase();
  return itemSource.length > 0 && itemSource === source.title.trim().toLowerCase();
};

const newest = (items: any[]): any => {
  let best = items[0] ?? null;
  let bestTime = best && Number.isFinite(Number(best.publishedAtMs))
    ? Number(best.publishedAtMs)
    : -1;

  for (const item of items.slice(1)) {
    const time = Number(item?.publishedAtMs);
    const value = Number.isFinite(time) ? time : -1;
    if (value > bestTime) {
      best = item;
      bestTime = value;
    }
  }

  return best;
};

const slateSource = (slate: DeskSlateSource[], title: string): DeskSlateSource | undefined => {
  const key = text(title).toLowerCase();
  return slate.find(source => source.title.trim().toLowerCase() === key);
};

const regionFor = (slate: DeskSlateSource[], item: any): string =>
  slateSource(slate, text(item.source))?.region || text(item.folder) || 'World';

// The phrases a paper prints when the rest of the piece sits behind a subscription. The body
// cleaner cuts the article at this pitch, so the text above it is the opening, not the piece.
const PAYWALL_MARKERS = /already (?:a )?(?:paid )?(?:subscriber|subscribed)|(?:subscribe|sign in|log in) to (?:continue|keep) reading|keep reading (?:with|for)\b|this (?:article|story|post|content) is (?:for|available to) (?:paid |premium )?(?:subscribers|members)|reached (?:your|the) (?:free )?(?:article )?limit|subscriber-only|for subscribers only/i;

/** Whether a lead's own text says the rest of the piece is behind a paywall. */
export const looksPaywalled = (value: string): boolean => PAYWALL_MARKERS.test(value);

// The feed parser writes the title into the summary when a feed carries none, so the access
// label has to separate a real summary from a headline that merely looks like one.
const accessFor = (item: any): DeskPaper['access'] => {
  const full = text(item.fullText);
  const summary = text(item.summary);
  const title = text(item.title);
  if (item.paywalled === true || looksPaywalled(`${full}\n${summary}`)) return 'paywalled';
  if (!item.stub && !item.teaser && full.length > 1200) return 'full';
  if (summary && summary !== title && summary.length > 80) return 'summary';
  if (summary && summary !== title) return 'news';
  return 'headline';
};

const leadSummaryFor = (item: any): string => {
  const summary = text(item.summary);
  const title = text(item.title);
  if (accessFor(item) === 'paywalled') {
    return 'Paywalled: only the opening is available. Read the rest at the paper.';
  }
  if (summary && summary !== title && summary.length > 40) return summary;

  const body = text(item.fullText).split('\n\nRead the complete article')[0].trim();
  if (body && body !== title && body.length > 80) return truncate(body, 280);

  return 'No summary was supplied by this feed; only the headline is available.';
};

const storyFor = (
  cluster: { lead: any; angles: any[] },
  index: number,
  slate: DeskSlateSource[],
): DeskStory => {
  const lead = cluster.lead;
  const leadSource = text(lead.source);
  const outlets = new Set<string>();
  if (leadSource) outlets.add(leadSource);
  for (const angle of cluster.angles) {
    const source = text(angle.source);
    if (source) outlets.add(source);
  }

  const regions = unique([
    regionFor(slate, lead),
    ...cluster.angles.map(angle => regionFor(slate, angle)),
  ]).slice(0, 3);

  return {
    id: `desk-story-${index + 1}`,
    title: text(lead.title),
    summary: leadSummaryFor(lead),
    whyItMatters: `${outlets.size} ${outlets.size === 1 ? 'outlet' : 'outlets'} in the desk window`,
    whyStatus: 'coverage',
    regions: regions.length > 0 ? regions : [text(lead.folder) || 'World'],
    alsoReportedBy: [...outlets]
      .filter(source => source.toLowerCase() !== leadSource.toLowerCase())
      .slice(0, 3),
    leadUrl: text(lead.url) || undefined,
  };
};

const paperFor = (
  source: DeskSlateSource,
  lead: any,
  index: number,
): DeskPaper => ({
  id: `desk-paper-${index + 1}`,
  outlet: source.title,
  country: source.country,
  region: source.region,
  access: accessFor(lead),
  sourceLanguage: source.sourceLanguage,
  leadTitle: text(lead.title),
  leadSummary: leadSummaryFor(lead),
  leadUrl: text(lead.url) || undefined,
  leadPublishedAt: Number(lead.publishedAtMs) || undefined,
  voice: {
    kind: 'none',
    text: 'No opinion or leader text was supplied by this feed.',
    source: 'Not analysed',
  },
  framing: 'Framing not analysed. This card reports the lead, not an editorial.',
  framingStatus: 'unavailable',
});

// A gap says which kind of gap it is. "The feed did not answer" and "the feed answered but had
// nothing new" are different problems, and a reader can act on the first one.
const gapPaper = (
  source: DeskSlateSource,
  index: number,
  status: DeskFeedStatus | undefined,
): DeskPaper => {
  const gapReason: NonNullable<DeskPaper['gapReason']> = !status || !status.ok
    ? 'dead'
    : status.itemCount === 0
      ? 'empty'
      : 'stale';
  const detail = gapReason === 'dead'
    ? 'The feed did not answer when the desk read it. This card is a gap, not a story.'
    : gapReason === 'empty'
      ? 'The feed answered but carried no item in the desk window. This card is a gap, not a story.'
      : 'The outlet had no usable item in the last 24 hours. This card is a gap, not a story.';

  return {
    id: `desk-paper-${index + 1}`,
    outlet: source.title,
    country: source.country,
    region: source.region,
    access: 'dead',
    sourceLanguage: source.sourceLanguage,
    leadTitle: `No lead from ${source.title} in the last 24 hours`,
    leadSummary: detail,
    voice: {
      kind: 'none',
      text: 'No opinion or leader text was supplied by this feed.',
      source: 'Not analysed',
    },
    framing: 'Framing not analysed; no lead was available to frame.',
    framingStatus: 'unavailable',
    gapReason,
  };
};

const buildContrasts = (clusters: Array<{ lead: any; angles: any[] }>): DeskContrast[] => {
  const contrasts: DeskContrast[] = [];
  for (const cluster of clusters) {
    const pairs: DeskContrastPair[] = [];
    const seen = new Set<string>();
    const add = (item: any): void => {
      const outlet = text(item.source);
      if (!outlet || seen.has(outlet.toLowerCase())) return;
      seen.add(outlet.toLowerCase());
      pairs.push({ outlet, claim: truncate(text(item.title) || 'No headline', 180) });
    };

    add(cluster.lead);
    for (const angle of cluster.angles) add(angle);
    if (pairs.length < 2) continue;

    contrasts.push({
      id: `desk-contrast-${contrasts.length + 1}`,
      title: truncate(text(cluster.lead.title) || 'Same story', 140),
      pairs: pairs.slice(0, 3),
      basis: 'headlines',
    });
    if (contrasts.length >= 3) break;
  }
  return contrasts;
};

const buildMissed = (
  clusters: Array<{ lead: any; angles: any[] }>,
  chosen: Array<{ lead: any; angles: any[] }>,
): DeskMissed[] => {
  const chosenIds = new Set(chosen.map(cluster => cluster.lead?.id).filter(Boolean));
  return clusters
    .filter(cluster => cluster.angles.length === 0 && !chosenIds.has(cluster.lead?.id))
    .slice(0, 3)
    .map(cluster => ({
      title: text(cluster.lead.title) || 'Untitled story',
      detail: `One outlet · ${text(cluster.lead.source) || 'Unknown source'}`,
    }));
};

interface WarningInput {
  statuses: DeskFeedStatus[];
  skipped: number;
  slate: DeskSlateSource[];
  windowItems: any[];
  stories: DeskStory[];
  undated: number;
  papers: DeskPaper[];
}

const buildWarnings = ({
  statuses,
  skipped,
  slate,
  windowItems,
  stories,
  undated,
  papers,
}: WarningInput): string[] => {
  const warnings: string[] = [];

  for (const status of statuses) {
    if (!status.ok) warnings.push(`${status.title} — ${status.error || 'no items returned'}`);
  }

  if (skipped > 0) {
    warnings.push(
      `${skipped} ${skipped === 1 ? 'source was' : 'sources were'} skipped — the desk reads at most 24.`,
    );
  }

  if (undated > 0) {
    warnings.push(
      `${undated} ${undated === 1 ? 'item had' : 'items had'} no date and ${undated === 1 ? 'was' : 'were'} left out of the 24-hour window.`,
    );
  }

  // A feed that failed already has its own warning. Counting its empty card again as a gap
  // made one dead feed read as two problems.
  const answered = new Set(
    statuses.filter(status => status.ok).map(status => status.title.trim().toLowerCase()),
  );
  const gapCount = windowItems.length === 0
    ? 0
    : slate.filter(
        source =>
          answered.has(source.title.trim().toLowerCase()) &&
          !windowItems.some(item => sameSource(item, source)),
      ).length;
  if (gapCount > 0) {
    warnings.push(
      `${gapCount} ${gapCount === 1 ? 'outlet had' : 'outlets had'} no lead in the window; their cards are gaps.`,
    );
  }

  const paywalled = papers.filter(paper => paper.access === 'paywalled').length;
  if (paywalled > 0) {
    warnings.push(
      `${paywalled} ${paywalled === 1 ? 'lead is' : 'leads are'} paywalled; the card shows the opening only.`,
    );
  }

  if (stories.length === 0) warnings.push('No items in the last 24 hours — the desk is empty.');

  return warnings;
};

const selectDeskStories = <T extends { lead: any; angles: any[] }>(
  clusters: T[],
  count: number,
): T[] => {
  const selected: T[] = [];
  const perOutlet = new Map<string, number>();

  for (const cluster of clusters) {
    if (selected.length >= count) break;
    const outlet = text(cluster.lead.source).toLowerCase();
    if (outlet && (perOutlet.get(outlet) || 0) >= 2) continue;
    selected.push(cluster);
    if (outlet) perOutlet.set(outlet, (perOutlet.get(outlet) || 0) + 1);
  }

  if (selected.length < count) {
    for (const cluster of clusters) {
      if (selected.length >= count) break;
      if (!selected.includes(cluster)) selected.push(cluster);
    }
  }

  return selected;
};

export const buildDeskEdition = (input: DeskBuildInput): DeskBuildResult => {
  const now = input.now ?? Date.now();
  const windowHours = input.windowHours ?? 24;
  const windowMs = windowHours * 60 * 60 * 1000;
  const storyCount = Math.max(1, Math.min(8, input.storyCount ?? 6));
  // A feed that failed, or a source the desk did not read, is a real gap in coverage. A paywall
  // note or an outlet with no lead is not: the build itself is complete.
  const partial = input.statuses.some(status => !status.ok) || (input.skipped ?? 0) > 0;

  // The desk promises the last 24 hours, so an item with no date cannot be placed in it. The
  // digest keeps undated items because a feed that omits dates is still readable; the desk
  // leaves them out and says so, rather than showing an item of unknown age as today's news.
  const allItems = input.items || [];
  const datedItems = allItems.filter(item => {
    const published = Number(item?.publishedAtMs);
    return Number.isFinite(published) && published > 0;
  });
  const undated = allItems.length - datedItems.length;
  const windowItems = deduplicateFeedArticles(
    datedItems.filter(item => withinDigestWindow(item, now, windowMs)),
  );
  const newestFirst = [...windowItems].sort(
    (left, right) => Number(right.publishedAtMs || 0) - Number(left.publishedAtMs || 0),
  );
  const clusters = clusterStories(newestFirst, { nowMs: now, maxAgeMs: windowMs });

  if (windowItems.length === 0) {
    const warnings = buildWarnings({
      statuses: input.statuses,
      skipped: input.skipped ?? 0,
      slate: input.slate,
      windowItems,
      stories: [],
      undated,
      papers: [],
    });
    const edition = {
      id: `desk-${now}`,
      generatedAt: now,
      windowHours,
      fixture: false,
      partial,
      stories: [],
      papers: [],
      contrasts: [],
      missed: [],
      warnings,
      meta: {
        sources: 0,
        items: 0,
        warningCount: warnings.length,
        feedsRead: input.statuses.filter(status => status.ok).length,
        feedsWithNews: input.statuses.filter(status => status.ok && status.itemCount > 0).length,
        skipped: input.skipped ?? 0,
        analysis: 'coverage' as const,
      },
    };
    return {
      edition,
      meta: {
        sources: 0,
        items: 0,
        warningCount: warnings.length,
        feedsRead: edition.meta.feedsRead ?? 0,
        feedsWithNews: edition.meta.feedsWithNews ?? 0,
        skipped: input.skipped ?? 0,
      },
    };
  }

  const chosen = selectDeskStories(clusters, storyCount);

  const stories = chosen.map((cluster, index) => storyFor(cluster, index, input.slate));
  const slateLeads = input.slate.map(source => ({
    source,
    lead: newest(windowItems.filter(item => sameSource(item, source))),
  }));
  const papers = slateLeads.map(({ source, lead }, index) =>
    lead
      ? paperFor(source, lead, index)
      : gapPaper(source, index, input.statuses.find(status => status.title === source.title)),
  );

  const contrasts = buildContrasts(clusters);
  const missed = buildMissed(clusters, chosen);
  const warnings = buildWarnings({
    statuses: input.statuses,
    skipped: input.skipped ?? 0,
    slate: input.slate,
    windowItems,
    stories,
    undated,
    papers,
  });

  const feedsRead = input.statuses.filter(status => status.ok).length;
  const feedsWithNews = input.statuses.filter(status => status.ok && status.itemCount > 0).length;
  const sourcesWithNews = unique(windowItems.map(item => text(item.source))).length;

  const edition = {
    id: `desk-${now}`,
    generatedAt: now,
    windowHours,
    fixture: false,
    partial,
    stories,
    papers,
    contrasts,
    missed,
    warnings,
    meta: {
      sources: sourcesWithNews,
      items: windowItems.length,
      warningCount: warnings.length,
      feedsRead,
      feedsWithNews,
      skipped: input.skipped ?? 0,
      analysis: 'coverage' as const,
    },
  };

  return {
    edition,
    meta: {
      sources: sourcesWithNews,
      items: windowItems.length,
      warningCount: warnings.length,
      feedsRead,
      feedsWithNews,
      skipped: input.skipped ?? 0,
    },
  };
};