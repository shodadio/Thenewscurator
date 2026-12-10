import { useState, type ReactNode } from 'react';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { createDeskFixture, type DeskAccess, type DeskPaper } from '../lib/deskFixture';

const BUILD_DELAY_MS = 650;

const languageNames: Record<string, string> = {
  de: 'German',
  fr: 'French',
};

const languageName = (code: string): string => languageNames[code] ?? code;

const accessLabel = (access: DeskAccess): string => {
  switch (access) {
    case 'full':
      return 'Full text';
    case 'summary':
      return 'Summary only';
    case 'headline':
      return 'Headline only';
    case 'news':
      return 'News only';
  }
};

const timeLabel = (epoch: number): string =>
  new Date(epoch).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'GMT',
  });

const dateLabel = (epoch: number): string =>
  new Date(epoch).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

function SectionHead({ children, note }: { children: ReactNode; note: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b-2 border-ink/50 pb-2">
      <h2 className="font-serif text-2xl leading-tight font-semibold tracking-tight text-ink sm:text-3xl">
        {children}
      </h2>
      <span className="max-w-[16rem] text-right text-xs leading-snug uppercase tracking-[0.08em] text-[#6f675c]">
        {note}
      </span>
    </div>
  );
}

function PaperCard({ paper }: { paper: DeskPaper }) {
  const badge = `${accessLabel(paper.access)}${
    paper.translatedFrom ? ` · ${paper.translatedFrom.toUpperCase()}→EN` : ''
  }`;

  return (
    <article className="flex flex-col rounded-sm border border-rule bg-[#fbf7ee] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-[15px] leading-tight font-semibold text-ink">
            {paper.outlet}
            <span className="ml-1 font-sans text-xs font-normal normal-case tracking-normal text-[#6f675c]">
              {paper.country}
            </span>
          </h3>
          {paper.translatedFrom && (
            <p className="mt-1 text-xs italic text-[#6f675c]">
              Translated from {languageName(paper.translatedFrom)}
            </p>
          )}
        </div>
        <span className="shrink-0 rounded-sm border border-rule px-1.5 py-0.5 text-xs leading-none tracking-wider text-[#3f3a33] uppercase">
          {badge}
        </span>
      </div>

      <h4 className="mt-2 font-serif text-[13.5px] leading-snug font-semibold text-ink">
        {paper.leadTitle}
      </h4>
      <p className="mt-1 text-xs leading-relaxed text-[#2c2924]">{paper.leadSummary}</p>

      <div className="mt-auto pt-2">
        <p className="text-xs font-semibold tracking-[0.1em] text-[#8a5a24] uppercase">Voice</p>
        {paper.voice.kind === 'actual' ? (
          <p className="mt-0.5 text-xs leading-relaxed text-[#2c2924]">“{paper.voice.text}”</p>
        ) : (
          <p className="mt-0.5 text-xs leading-relaxed text-[#2c2924]">{paper.voice.text}</p>
        )}
        <p className="mt-0.5 text-xs italic text-[#6f675c]">{paper.voice.source}</p>
      </div>

      <div className="mt-2 border-t border-rule/60 pt-2">
        <p className="text-xs font-semibold tracking-[0.1em] text-[#8a5a24] uppercase">Framing</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#2c2924]">{paper.framing}</p>
        <span className="mt-1 inline-block rounded-sm border border-rule px-1 py-0.5 text-xs tracking-wide text-[#6f675c] uppercase">
          Inferred · not an editorial
        </span>
      </div>
    </article>
  );
}

export function DeskScreen() {
  const [edition, setEdition] = useState(() => createDeskFixture());
  const [building, setBuilding] = useState(false);
  const [status, setStatus] = useState('Sample edition · fixture data only');

  const handleBuild = async () => {
    if (building) return;
    setBuilding(true);
    setStatus('Building the desk from fixtures…');

    await new Promise((resolve) => window.setTimeout(resolve, BUILD_DELAY_MS));
    setEdition(createDeskFixture());
    setStatus('Sample desk rebuilt · fixtures only');
    setBuilding(false);
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-5 sm:px-6">
      <header className="border-b-2 border-ink/50 pb-3">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#8a5a24] uppercase">
              The News Curator · Editorial Desk
            </p>
            <h1 className="mt-1 font-serif text-[clamp(1.9rem,4vw,2.8rem)] leading-none font-semibold tracking-tight text-ink">
              Editorial Desk
            </h1>
            <p className="mt-2 text-xs text-[#6f675c]">
              Fixed desk · Last {edition.windowHours} hours · {dateLabel(edition.generatedAt)} · London
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 sm:items-end">
            <div className="text-right text-xs leading-relaxed tracking-wide text-[#6f675c] uppercase">
              <p>Built {timeLabel(edition.generatedAt)} GMT</p>
              <p>
                {edition.meta.sources} sources · {edition.meta.items} items ·{' '}
                {edition.warnings.length} warnings
              </p>
            </div>
            <button
              type="button"
              onClick={handleBuild}
              disabled={building}
              aria-busy={building}
              className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-ink bg-ink px-3 text-xs font-semibold tracking-[0.08em] text-paper uppercase transition hover:bg-[#34302a] disabled:cursor-wait disabled:opacity-60"
            >
              {building ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {building ? 'Building…' : 'Rebuild desk'}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-1 border-t border-rule/60 pt-2">
          <p role="status" aria-live="polite" className="text-xs text-[#3f3a33]">
            {status}
          </p>
          <p className="text-xs text-[#6f675c]">
            Sample fixture data · not live feeds or real reporting
          </p>
        </div>
      </header>
      <div aria-hidden="true" className="h-px bg-rule/60" />

      <section className="mt-6" aria-labelledby="desk-stories">
        <SectionHead note={`${edition.stories.length} stories · last ${edition.windowHours} hours`}>
          What’s driving the day
        </SectionHead>
        <div className="mt-1 divide-y divide-rule/60">
          {edition.stories.map((story, index) => (
            <article key={story.id} className="grid grid-cols-5 gap-3 py-4">
              <span className="col-span-1 pt-1 font-serif text-xs text-[#8a5a24]">
                {String(index + 1).padStart(2, '0')}
              </span>
              <div className="col-span-4">
                <h3 className="font-serif text-xl leading-tight font-semibold text-ink">
                  {story.title}
                </h3>
                <p className="mt-1 text-[13px] leading-relaxed text-[#2c2924]">{story.summary}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#6f675c]">
                  <strong className="font-semibold text-[#3f3a33]">Why it matters:</strong>{' '}
                  {story.whyItMatters}.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs tracking-wide text-[#6f675c] uppercase">
                  {story.regions.map((region) => (
                    <span
                      key={region}
                      className="rounded-sm border border-rule px-1.5 py-0.5 normal-case tracking-normal text-[#3f3a33]"
                    >
                      {region}
                    </span>
                  ))}
                  <span>Also reported by {story.alsoReportedBy.join(' + ')}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="desk-papers">
        <SectionHead note={`${edition.papers.length} outlets · voice and framing separated`}>
          The papers
        </SectionHead>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {edition.papers.map((paper) => (
            <PaperCard key={paper.id} paper={paper} />
          ))}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="desk-diffs">
        <SectionHead note="Same story, different framing">Where the papers differ</SectionHead>
        <div className="mt-3 grid gap-6 md:grid-cols-2">
          {edition.contrasts.map((contrast) => (
            <article key={contrast.id} className="border-t-2 border-ink/50 pt-2">
              <h3 className="font-serif text-lg leading-snug font-semibold text-ink">
                {contrast.title}
              </h3>
              <dl className="mt-1 divide-y divide-rule/60">
                {contrast.pairs.map((pair) => (
                  <div key={pair.outlet} className="grid grid-cols-[5.5rem_1fr] gap-2 py-1.5">
                    <dt className="text-xs font-semibold tracking-wider text-[#8a5a24] uppercase">
                      {pair.outlet}
                    </dt>
                    <dd className="m-0 text-xs leading-relaxed text-[#2c2924]">{pair.claim}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section
        className="mt-6 flex flex-col gap-2 border-y border-rule py-3 sm:flex-row sm:gap-6"
        aria-labelledby="desk-missed"
      >
        <h2
          id="desk-missed"
          className="w-full shrink-0 text-xs font-semibold tracking-[0.1em] text-[#8a5a24] uppercase sm:w-36"
        >
          Being missed
        </h2>
        <ul className="grid gap-2 text-xs text-[#6f675c] sm:grid-cols-3">
          {edition.missed.map((item) => (
            <li key={item.title}>
              <strong className="block text-xs text-ink">{item.title}</strong>
              <span>{item.detail}</span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="mt-6 flex flex-col gap-1 border-t border-rule pt-3 text-xs leading-relaxed text-[#6f675c] sm:flex-row sm:justify-between">
        <p>
          <strong className="font-semibold text-[#3f3a33]">Sample edition.</strong> {edition.meta.sources}{' '}
          sources · {edition.meta.items} items · {edition.warnings.length} warnings:{' '}
          {edition.warnings.join('; ')}.
        </p>
        <p>Fixture data · not a live edition</p>
      </footer>
    </div>
  );
}