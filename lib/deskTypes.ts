// The desk's data shape. The fixture and the real build share it; the fixture is marked with
// `fixture: true` and the real build with `fixture: false`, so the screen never presents sample
// copy as reporting.

export type DeskAccess = 'full' | 'summary' | 'headline' | 'news';

export type DeskVoiceKind = 'actual' | 'none';

export interface DeskVoice {
  kind: DeskVoiceKind;
  text: string;
  source: string;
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
  // The language the feed published in, when it is not English. A real build does not
  // translate, so the screen says so instead of showing a translated summary.
  sourceLanguage?: string;
  leadTitle: string;
  leadSummary: string;
  leadUrl?: string;
  leadPublishedAt?: number;
  voice: DeskVoice;
  framing: string;
  framingStatus: 'inferred' | 'unavailable';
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