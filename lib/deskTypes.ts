// The desk's data shape. The fixture and the real build share it; the fixture is marked with
// `fixture: true` and the real build with `fixture: false`, so the screen never presents sample
// copy as reporting.

// How much of the lead the desk actually holds. Paywalled is its own state because the
// opening is real text but the rest is not available; dead is a card with no lead at all.
export type DeskAccess = 'full' | 'summary' | 'headline' | 'news' | 'paywalled' | 'dead';

export type DeskVoiceKind = 'actual' | 'none';

export interface DeskVoice {
  kind: DeskVoiceKind;
  text: string;
  source: string;
  // The date the words were published. Voice is shown only when the text and the date are
  // both present; without a date it would read as an undated editorial.
  date?: string;
}

// English text for a non-English lead. The published headline and summary stay on the card,
// so the reader can always see and open the original.
export interface DeskTranslation {
  title: string;
  summary: string;
}

export interface DeskStory {
  id: string;
  title: string;
  summary: string;
  // Coverage count unless a provider pass has replaced it with an assessment.
  whyItMatters: string;
  whyStatus: 'analysed' | 'coverage';
  regions: string[];
  alsoReportedBy: string[];
  leadUrl?: string;
}

export interface DeskPaper {
  id: string;
  outlet: string;
  country: string;
  region: string;
  access: DeskAccess;
  // The language the feed published in, when it is not English. A provider may supply a
  // translation; without one the screen keeps the original and says why.
  sourceLanguage?: string;
  leadTitle: string;
  leadSummary: string;
  leadUrl?: string;
  leadPublishedAt?: number;
  // A provider's English text for a non-English lead. Absent means the card stays in the
  // original language, and the screen says so instead of pretending a translation exists.
  translation?: DeskTranslation;
  voice: DeskVoice;
  framing: string;
  framingStatus: 'inferred' | 'unavailable';
  // Why a card has no lead: the feed did not answer, it answered empty, or it had no item
  // inside the desk window. A gap is never presented as a story.
  gapReason?: 'dead' | 'empty' | 'stale';
}

export interface DeskContrastPair {
  outlet: string;
  claim: string;
}

export interface DeskContrast {
  id: string;
  title: string;
  pairs: DeskContrastPair[];
  // Real builds pair headlines, not analysed framing.
  basis: 'headlines' | 'analysis';
}

export interface DeskMissed {
  title: string;
  detail: string;
}

export interface DeskEdition {
  id: string;
  generatedAt: number;
  windowHours: number;
  fixture: boolean;
  // True only when a feed failed or a source was not read. Content notes (a paywall, an outlet
  // with no lead) do not make the build partial.
  partial: boolean;
  stories: DeskStory[];
  papers: DeskPaper[];
  contrasts: DeskContrast[];
  missed: DeskMissed[];
  warnings: string[];
  meta: {
    sources: number;
    items: number;
    warningCount: number;
    feedsRead?: number;
    feedsWithNews?: number;
    skipped?: number;
      analysis: 'coverage' | 'inferred' | 'fixture';
      // Why the desk is or is not using the provider. The screen shows this instead of a bare
      // "coverage only", so a fallback is never invisible.
      analysisStatus?: 'inferred' | 'not-configured' | 'failed' | 'skipped';
      analysisReason?: string;
    };
}

export interface DeskSlateSource {
  id: string;
  title: string;
  feedUrl: string;
  folder: string;
  country: string;
  region: string;
  sourceLanguage?: string;
  categories?: unknown;
}

export interface DeskFeedStatus {
  id?: string;
  title: string;
  feedUrl: string;
  ok: boolean;
  itemCount: number;
  error?: string;
}

export interface DeskBuildInput {
  items: any[];
  slate: DeskSlateSource[];
  statuses: DeskFeedStatus[];
  skipped?: number;
  now?: number;
  windowHours?: number;
  storyCount?: number;
}

export interface DeskBuildResult {
  edition: DeskEdition;
  meta: {
    sources: number;
    items: number;
    warningCount: number;
    feedsRead: number;
    feedsWithNews: number;
    skipped: number;
  };
}