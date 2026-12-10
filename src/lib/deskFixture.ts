export type DeskAccess = 'full' | 'summary' | 'headline' | 'news';

export interface DeskVoice {
  kind: 'actual' | 'none';
  text: string;
  source: string;
}

export interface DeskPaper {
  id: string;
  outlet: string;
  country: string;
  region: string;
  access: DeskAccess;
  translatedFrom?: string;
  leadTitle: string;
  leadSummary: string;
  voice: DeskVoice;
  framing: string;
}

export interface DeskStory {
  id: string;
  title: string;
  summary: string;
  whyItMatters: string;
  regions: string[];
  alsoReportedBy: string[];
}

export interface DeskContrastPair {
  outlet: string;
  claim: string;
}

export interface DeskContrast {
  id: string;
  title: string;
  pairs: DeskContrastPair[];
}

export interface DeskMissed {
  title: string;
  detail: string;
}

export interface DeskEdition {
  id: string;
  generatedAt: number;
  windowHours: number;
  fixture: true;
  stories: DeskStory[];
  papers: DeskPaper[];
  contrasts: DeskContrast[];
  missed: DeskMissed[];
  warnings: string[];
  meta: {
    sources: number;
    items: number;
    warningCount: number;
  };
}

const stories: DeskStory[] = [
  {
    id: 'desk-story-1',
    title: 'AI chip export rules tighten as powers court alternative supply',
    summary:
      'New licensing rules target advanced accelerators, with exemptions for allied fabs. Suppliers warn that longer compliance chains will slow deliveries and raise costs.',
    whyItMatters: 'it sets the cost and pace of frontier-model training',
    regions: ['Asia', 'Europe'],
    alsoReportedBy: ['Al Jazeera', 'The Guardian', 'Der Spiegel'],
  },
  {
    id: 'desk-story-2',
    title: 'Gulf states push for a seat at a global AI compute fund',
    summary:
      'Governments and investors propose a pooled fund for data centers outside the US and China, with Gulf states among the backers.',
    whyItMatters: 'it could shift infrastructure pricing and bargaining power',
    regions: ['Middle East'],
    alsoReportedBy: ['The Guardian', 'Reuters'],
  },
  {
    id: 'desk-story-3',
    title: 'China consults on platform liability for AI outputs',
    summary:
      'Draft rules would make platforms liable for harms from AI features, with exemptions for small providers.',
    whyItMatters: 'it tests whether liability follows the model or the distribution',
    regions: ['China'],
    alsoReportedBy: ['Le Monde', 'Al Jazeera'],
  },
];

const papers: DeskPaper[] = [
  {
    id: 'desk-paper-guardian',
    outlet: 'The Guardian',
    country: 'UK',
    region: 'UK',
    access: 'full',
    leadTitle: 'UK set to split AI safety duties across regulators',
    leadSummary:
      'The plan would name one lead regulator while giving others shared powers, a change officials say will speed decisions and reduce duplication.',
    voice: {
      kind: 'actual',
      text: 'A thousand oversight channels is not a strategy. Regulation needs one firm hand.',
      source: 'Leader · 10 Dec',
    },
    framing: 'Treats the split as a coordination failure, not a market failure.',
  },
  {
    id: 'desk-paper-aljazeera',
    outlet: 'Al Jazeera',
    country: 'Middle East / Global',
    region: 'Middle East',
    access: 'full',
    leadTitle: 'Gulf states push for a seat at a global AI compute fund',
    leadSummary:
      'A pooled fund would aim to build data centers outside the US and China, with Gulf governments among the backers and investors.',
    voice: {
      kind: 'actual',
      text: 'The Gulf is not asking for charity; it is asking for a seat at the table.',
      source: 'Opinion · 9 Dec',
    },
    framing: 'Frames the fund as a post-Western ordering problem, not a subsidy fight.',
  },
  {
    id: 'desk-paper-spiegel',
    outlet: 'Der Spiegel',
    country: 'Europe / Germany',
    region: 'Europe',
    access: 'full',
    translatedFrom: 'de',
    leadTitle: 'AI chip export rules tighten as powers court alternative supply',
    leadSummary:
      'German manufacturers warn that longer licensing chains will slow deliveries and raise costs, even as some back controls for security reasons.',
    voice: {
      kind: 'actual',
      text: 'Europe risks buying its technological dependence at a premium.',
      source: 'Leader · 10 Dec · translated',
    },
    framing: 'Treats controls as a strategic tax on European industry.',
  },
  {
    id: 'desk-paper-lemonde',
    outlet: 'Le Monde',
    country: 'Europe / France',
    region: 'Europe',
    access: 'summary',
    translatedFrom: 'fr',
    leadTitle: 'China consults on platform liability for AI outputs',
    leadSummary:
      'The draft would make platforms responsible for AI features, a shift that could reshape compliance costs and liability chains.',
    voice: {
      kind: 'none',
      text: 'No opinion text in this feed.',
      source: 'Summary only',
    },
    framing: 'Emphasizes regulatory subsidiarity and European sovereignty.',
  },
  {
    id: 'desk-paper-inews',
    outlet: 'i News',
    country: 'UK',
    region: 'UK',
    access: 'full',
    leadTitle: 'African union seeks shared AI safety framework',
    leadSummary:
      'Nations have agreed to common audit and compute-access goals but left funding and enforcement to a second stage.',
    voice: {
      kind: 'actual',
      text: 'Africa should not negotiate its AI future from a seat at the back.',
      source: 'Opinion · 9 Dec',
    },
    framing: 'Frames the framework as bargaining power, not standards.',
  },
  {
    id: 'desk-paper-bbc',
    outlet: 'BBC',
    country: 'UK',
    region: 'UK',
    access: 'news',
    leadTitle: 'UK set to split AI safety duties across regulators',
    leadSummary:
      'The government says a lead regulator will reduce duplication; critics ask who holds the new role to account.',
    voice: {
      kind: 'none',
      text: 'No editorial column.',
      source: 'News only',
    },
    framing: 'Frames the split as a bureaucratic efficiency story, focused on speed and duplication.',
  },
];

const contrasts: DeskContrast[] = [
  {
    id: 'desk-contrast-1',
    title: 'Export controls: security vs industrial base',
    pairs: [
      { outlet: 'Al Jazeera', claim: 'A post-Western supply order; the question is who sits at the table.' },
      { outlet: 'Der Spiegel', claim: 'A strategic tax on European industry; the question is who pays.' },
    ],
  },
  {
    id: 'desk-contrast-2',
    title: 'The regulator split: one hand vs speed',
    pairs: [
      { outlet: 'The Guardian', claim: 'A thousand oversight channels is not a strategy.' },
      { outlet: 'i News', claim: 'Publish the plan, fix the gaps as they appear.' },
    ],
  },
];

const missed: DeskMissed[] = [
  { title: 'African union seeks shared AI safety framework', detail: '2 outlets · funding unresolved' },
  { title: 'UK regulator split: accountability questions', detail: 'Mostly news coverage · little opinion' },
  { title: 'Compute fund: governance and loan terms', detail: 'One wire report · no desk voices' },
];

const warnings = ['One feed delayed', 'One opinion page paywalled', 'One source returned headlines only'];

const copy = {
  stories,
  papers,
  contrasts,
  missed,
  warnings,
};

export function createDeskFixture(now: number = Date.now()): DeskEdition {
  return {
    id: `desk-fixture-${now}`,
    generatedAt: now,
    windowHours: 24,
    fixture: true,
    stories: copy.stories.map((story) => ({ ...story })),
    papers: copy.papers.map((paper) => ({
      ...paper,
      voice: { ...paper.voice },
    })),
    contrasts: copy.contrasts.map((contrast) => ({
      ...contrast,
      pairs: contrast.pairs.map((pair) => ({ ...pair })),
    })),
    missed: copy.missed.map((item) => ({ ...item })),
    warnings: [...copy.warnings],
    meta: {
      sources: 10,
      items: 48,
      warningCount: copy.warnings.length,
    },
  };
}