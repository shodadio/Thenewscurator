import type { WhyKind } from '../lib/ranking';
import type { VideoEmbed } from '../lib/videoEmbed';
import type { WhyDetail } from '../lib/whyDetail';

// One story as the screens read it. It is shared by the shell and by the per-screen components,
// so it lives beside them rather than inside the shell.
export interface DigestItem {
  id: string;
  title: string;
  source: string;
  // The writer the feed credited; absent when the feed named nobody, and the reader then
  // credits the publication alone.
  author?: string;
  folder: string;
  categories?: string[];
  readTime: string;
  why: string;
  // What the note was built from. The front page shows only the kinds that say something the card
  // does not already print; a note naming the source and its shelf stays in the reader.
  whyKind?: WhyKind;
  // The evidence behind the pick: the similarity the engine measured, the pieces it came from,
  // and what the feed's own excerpt did to the match. Absent on editions built before it existed
  // and on cards the engine has nothing to say about.
  whyDetail?: WhyDetail;
  summary: string;
  url: string;
  fullText: string;
  isOutOfBubble: boolean;
  // The other outlets that carried this same event. The edition keeps one card per event, so
  // this is how the reader is offered the second report instead of a duplicate card.
  otherAngles?: Array<{
    id: string;
    title?: string;
    source?: string;
    url?: string;
    publishedAtMs?: number;
  }>;
  bannerImage?: string;
  // The version of the picture-address cleaner that wrote `bannerImage`. A story stored before
  // the feed parser decoded the XML entity in an address is repaired on the first read and
  // stamped, so a later load never decodes the same address twice.
  pictureCleanerVersion?: number;
  // A video the feed or the piece's own page carried, played inside the reader instead of
  // sending the reader out to the publisher to watch it.
  video?: VideoEmbed;
  avatar?: string;
  publishedAt?: string;
  // The same moment in milliseconds, so today is decided on the reader's clock, not on the label.
  publishedAtMs?: number;
  quote?: string;
  // The publication's own blurb, carried on the articles a feed returns
  sourceDescription?: string;
  // The version of the cleaner that wrote the stored body. A body from an older cleaner is missing
  // something the reader now draws — a link's address, a picture, a heading — so opening the piece
  // fetches the page once and rewrites the copy; `bodyCleanerAskedVersion` keeps a page that gave
  // nothing fuller for from being fetched on every open.
  bodyCleanerVersion?: number;
  bodyCleanerAskedVersion?: number;
  // The feed itself ended by offering the rest of the piece ("Read more", "Read full article").
  // The cleaner drops that line, so the excerpt alone can look whole; the flag keeps the fact
  // that the publisher said there is more, and the reader fetches the rest once when it opens.
  teaser?: boolean;
  // The page was read and gave up no article: none on it at all, a paywalled preview, or nothing
  // fuller than the feed's excerpt. The card stops offering a reader view then, and the way to the
  // piece is the publisher's own link.
  articleUnavailable?: boolean;
  // The feed carried no body, only a headline and a link, so the page is the only place a body can
  // come from. An unreadable stub is a card that opens nothing, which Today leaves out and names.
  stub?: boolean;
  // A saved piece from before the reader credited writers asks the server for its byline once;
  // the stamp keeps a page that names nobody from being asked again on every launch.
  authorCheckedAt?: number;
}

export interface DiscoveredSource {
  title: string;
  siteUrl: string;
  folder: string;
  summary: string;
  rssStatus: 'native' | 'generatable' | 'blocked' | 'unavailable' | 'unreachable';
  canGenerateRss: boolean;
  feedUrl: string | null;
  feedFormat: string | null;
  sampleTitles: string[];
  investigationNote: string;
}

export interface SourceItem {
  id: string;
  title: string;
  feedUrl: string;
  folder: string;
  categories: string[];
  status: 'active' | 'failing';
  failingReason?: string;
  // A feed that keeps failing is paused rather than deleted: it drops out of the digest's
  // reads until the reader resumes it, so a dead address costs one run, not every run.
  consecutiveFailures?: number;
  paused?: boolean;
  pausedReason?: string;
  lastSyncedAt?: number;
  avatar?: string;
  // A concise publication blurb, fetched from the feed or the site's metadata.
  description?: string;
  descriptionCheckedAt?: number;
  descriptionFetchFailed?: boolean;
}

export type TabId = 'today' | 'saved' | 'sources' | 'settings' | 'feeds' | 'desk';

export interface UsageStats {
  today?: import('../lib/usageView').UsageBucketView;
  week?: import('../lib/usageView').UsageBucketView;
  month?: import('../lib/usageView').UsageBucketView;
  days?: import('../lib/usageView').UsageBucketView[];
  usdPerGbp?: number;
  peakNow?: boolean;
  rates?: { inputMiss: number; inputHit: number; output: number };
  retentionDays?: number;
  // The operator's 30-day provider-spend limit, when one is set. Present only in the full
  // detail the app's own page receives.
  spendAlert?: {
    over: boolean;
    limitUsd: number;
    spentUsd: number;
    period: 'month';
    message: string;
  } | null;
}

export interface SemanticSummary {
  feedbackExamples: number;
  providerVectors: number;
  deprioritized: number;
  localEngine?: boolean;
  // What the build's AI pass did when a provider was configured. Absent on editions built
  // before the app reported it, and on builds that asked no provider at all.
  configured?: boolean;
  ok?: boolean;
  error?: string | null;
  curatedBy?: 'provider' | 'built-in';
  // How the last edition's matching ran, and why the built-in engine stood in when a matching
  // service was chosen. Absent on editions built before the app reported it.
  matchingBy?: 'provider' | 'built-in';
  matchingReason?: string | null;
}

export interface ReadingSignals {
  moreTopics: string[];
  lessTopics: string[];
  moreIds: string[];
  lessIds: string[];
  more: string[];
  less: string[];
}

export interface SemanticFeedbackItem {
  id: string;
  vote: 'like' | 'dislike';
  title: string;
  text: string;
  timestamp: number;
  source?: string;
  folder?: string;
}
