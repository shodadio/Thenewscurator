import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react';
import type { SourceItem } from '../types';
import {
  buildDeskRequest,
  deskOutcome,
  deskTransportFailure,
  postDeskBuild,
} from '../../lib/deskRequest';
import type { DeskAccess, DeskEdition, DeskPaper } from '../../lib/deskTypes';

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
    case 'paywalled':
      return 'Paywalled';
    case 'dead':
      return 'No lead';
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

const isGapPaper = (paper: DeskPaper): boolean =>
  paper.leadTitle.startsWith('No lead from ');

function SectionHead({ children, note }: { children: ReactNode; note: string }) {
  return (
    <div className="flex flex-col gap-1 border-b-2 border-ink/50 pb-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <h2 className="font-serif text-2xl leading-tight font-semibold tracking-tight text-ink sm:text-3xl">
        {children}
      </h2>
      <span className="max-w-none text-left text-xs leading-snug uppercase tracking-[0.08em] text-ink-muted sm:max-w-[16rem] sm:text-right">
        {note}
      </span>
    </div>
  );
}

function PaperCard({ paper }: { paper: DeskPaper }) {
  const gap = isGapPaper(paper);
  const language = paper.sourceLanguage ? languageName(paper.sourceLanguage) : null;
  const badge = gap
    ? 'GAP'
    : `${accessLabel(paper.access)}${language ? ` · ${language.toUpperCase()}` : ''}`;
  const translated = Boolean(paper.translation);
  const title = paper.translation?.title ?? paper.leadTitle;
  const summary = paper.translation?.summary ?? paper.leadSummary;

  return (
    <article
      className={`flex flex-col rounded-sm border bg-[#fbf7ee] p-3 ${
        gap ? 'border-[#8a5a24]/50' : 'border-rule'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-[15px] leading-tight font-semibold text-ink">
            {paper.outlet}
            <span className="ml-1 font-sans text-xs font-normal normal-case tracking-normal text-ink-muted">
              {paper.country}
              {/* The region beside the paper's name is the paper's own, not the story's: it is
                  shown when it adds something the country line does not already say. */}
              {paper.region && paper.region !== paper.country ? ` · ${paper.region}` : ''}
            </span>
          </h3>
          {language && !gap && (
            <p className="mt-1 text-xs italic text-ink-muted">
              {translated
                ? `Translated from ${language} by your provider`
                : `Original: ${language} · translation needs the edition provider`}
            </p>
          )}
        </div>
        <span className="shrink-0 rounded-sm border border-rule px-1.5 py-0.5 text-xs leading-none tracking-wider text-[#3f3a33] uppercase">
          {badge}
        </span>
      </div>

      <h4 className="mt-2 font-serif text-[13.5px] leading-snug font-semibold text-ink">
        {title}
      </h4>
      <p className="mt-1 text-base leading-relaxed text-[#2c2924] sm:text-xs">{summary}</p>
      {translated && (
        <p className="mt-1 text-xs italic text-ink-muted">Original: {paper.leadTitle}</p>
      )}

      {paper.leadUrl && (
        <a
          href={paper.leadUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-flex w-fit text-xs font-medium text-[#3f3a33] underline underline-offset-2 hover:text-ink"
        >
          {translated ? 'Read the original' : 'Read the lead'}
        </a>
      )}

      <div className="mt-auto pt-2">
        <p className="text-xs font-semibold tracking-[0.1em] text-[#8a5a24] uppercase">Voice</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#2c2924]">{paper.voice.text}</p>
        <p className="mt-0.5 text-xs italic text-ink-muted">
          {paper.voice.kind === 'actual' && paper.voice.date
            ? `${paper.voice.source} · ${paper.voice.date}`
            : paper.voice.source}
        </p>
      </div>

      <div className="mt-2 border-t border-rule/60 pt-2">
        <p className="text-xs font-semibold tracking-[0.1em] text-[#8a5a24] uppercase">Framing</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#2c2924]">{paper.framing}</p>
        <span className="mt-1 inline-block rounded-sm border border-rule px-1 py-0.5 text-xs tracking-wide text-ink-muted uppercase">
          {paper.framingStatus === 'unavailable' ? 'Not analysed' : 'Inferred · not an editorial'}
        </span>
      </div>
    </article>
  );
}

function BuildingState() {
  return (
    <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {[0, 1, 2].map(index => (
        <div key={index} className="rounded-sm border border-rule bg-[#fbf7ee] p-3">
          <div className="h-4 w-2/3 animate-pulse rounded-sm bg-rule/70" />
          <div className="mt-3 h-3 w-full animate-pulse rounded-sm bg-rule/50" />
          <div className="mt-2 h-3 w-5/6 animate-pulse rounded-sm bg-rule/50" />
          <div className="mt-4 h-3 w-1/3 animate-pulse rounded-sm bg-rule/50" />
        </div>
      ))}
    </div>
  );
}

function MessageState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: typeof AlertCircle;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mt-6 rounded-sm border border-rule bg-[#fbf7ee] p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#8a5a24]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-xl font-semibold text-ink">{title}</h2>
          <div className="mt-1 text-sm leading-relaxed text-[#3f3a33] sm:text-xs">{children}</div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}

export interface DeskScreenProps {
  sources: SourceItem[];
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export function DeskScreen({
  sources,
  provider,
  apiKey,
  baseUrl,
  model,
}: DeskScreenProps) {
  const [edition, setEdition] = useState<DeskEdition | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const sourcesRef = useRef(sources);
  const requestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    sourcesRef.current = sources;
  }, [sources]);

  const sourcesKey = sources
    .map(source => `${source.id || source.title}:${source.feedUrl}`)
    .join('|');
  const providerKey = [provider || '', apiKey || '', baseUrl || '', model || ''].join('|');

  const build = async () => {
    const requestId = ++requestRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBuilding(true);
    setError(null);
    if (!edition) setPhase('loading');

    try {
      const payload = buildDeskRequest({
        sources: sourcesRef.current,
        fresh: true,
        provider,
        apiKey,
        baseUrl,
        model,
      });
      const { status, data } = await postDeskBuild(payload, { signal: controller.signal });
      if (requestId !== requestRef.current) return;

      const outcome = deskOutcome(status, data, Boolean(edition));
      if (outcome.kind === 'error') {
        setError(outcome.message);
        setPhase(edition ? 'ready' : 'error');
        return;
      }
      if (outcome.kind === 'empty') {
        setEdition(null);
        setPhase('empty');
        return;
      }

      setEdition(outcome.edition);
      setPhase('ready');
    } catch (err) {
      if (requestId !== requestRef.current) return;
      if ((err as Error)?.name === 'AbortError' && controller.signal.aborted) return;
      const failure = deskTransportFailure(false);
      setError(failure.message);
      setPhase(edition ? 'ready' : 'error');
    } finally {
      if (requestId === requestRef.current) setBuilding(false);
    }
  };

  useEffect(() => {
    if (lastKeyRef.current === null) {
      lastKeyRef.current = sourcesKey;
      void build();
    } else if (lastKeyRef.current !== sourcesKey) {
      lastKeyRef.current = sourcesKey;
      void build();
    }
    return () => abortRef.current?.abort();
    // The source list is the input; its identity can change on every render, so the key is the dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourcesKey, providerKey]);

  const partial = Boolean(edition?.partial);
  const noteWord = partial ? 'warnings' : 'notes';
  const analysisStatus = edition?.meta.analysisStatus
    ?? (edition?.meta.analysis === 'inferred' ? 'inferred' : 'not-configured');
  const analysisReason = edition?.meta.analysisReason;
  const analysisLabel = analysisStatus === 'inferred'
    ? 'provider analysis'
    : analysisStatus === 'failed'
      ? 'coverage only · provider unavailable'
      : analysisStatus === 'not-configured'
        ? 'coverage only · built-in engine'
        : 'coverage only';

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-5 sm:px-6">
      <header className="border-b-2 border-ink/50 pb-3">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#8a5a24] uppercase">
              Editorial Desk
            </p>
            <h1 className="mt-1 font-serif text-[clamp(1.9rem,4vw,2.8rem)] leading-none font-semibold tracking-tight text-ink">
              Editorial Desk
            </h1>
            <p className="mt-2 text-xs text-ink-muted">
              {edition?.fixture ? 'Sample edition' : 'Live desk'} · Last{' '}
              {edition?.windowHours ?? 24} hours ·{' '}
              {edition ? dateLabel(edition.generatedAt) : 'Building…'} · London
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 sm:items-end">
            <div className="text-right text-xs leading-relaxed tracking-wide text-ink-muted uppercase">
              <p>Built {edition ? timeLabel(edition.generatedAt) : '—'} GMT</p>
              <p>
                {edition
                  ? `${edition.meta.sources} sources · ${edition.meta.items} items · ${edition.warnings.length} ${noteWord}`
                  : 'Waiting for feeds'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void build()}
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
            {building
              ? 'Building the desk from your feeds…'
              : phase === 'loading'
                ? 'Building the desk…'
                : edition
                  ? `${partial ? 'Partial desk' : 'Desk ready'}${edition.warnings.length ? ` · ${edition.warnings.length} ${noteWord}` : ''}`
                  : 'No desk yet'}
          </p>
          <p className="text-xs text-ink-muted">
            {edition?.fixture
              ? 'Sample fixture data · not live feeds or real reporting'
              : `Live build · fixed slate plus your feeds · ${analysisLabel}`}
          </p>
        </div>
      </header>
      <div aria-hidden="true" className="h-px bg-rule/60" />

      {error && edition && (
        <div
          role="alert"
          className="mt-4 rounded-sm border border-[#8a5a24]/50 bg-[#fbf7ee] p-3 text-xs leading-relaxed text-[#3f3a33]"
        >
          <strong className="font-semibold text-ink">The rebuild failed.</strong> The edition on
          screen is unchanged. {error}
        </div>
      )}

      {edition && analysisStatus !== 'inferred' && (
        <div className="mt-4 rounded-sm border border-rule bg-[#fbf7ee] p-3 text-sm leading-relaxed text-[#3f3a33] sm:text-xs">
          <strong className="font-semibold text-ink">Coverage only.</strong>{' '}
          {analysisStatus === 'failed' && (
            <>Your edition provider could not be used: {analysisReason ?? 'The provider returned no usable updates.'} </>
          )}
          {analysisStatus === 'not-configured' && (
            <>The desk is using the built-in engine, not your edition provider. {analysisReason ?? 'No provider is configured for the edition.'} </>
          )}
          {analysisStatus === 'skipped' && <>Nothing in this build was eligible for analysis. </>}
          Leads and access labels come from the feeds.
          {analysisStatus === 'not-configured' && ' Set a provider in Settings to analyse the desk.'}
        </div>
      )}

      {edition && analysisStatus === 'inferred' && (
        <div className="mt-4 rounded-sm border border-rule bg-[#fbf7ee] p-3 text-sm leading-relaxed text-[#3f3a33] sm:text-xs">
          <strong className="font-semibold text-ink">Provider analysis.</strong> Using your edition
          provider. “Why it matters” and framing come from the provider configured for the edition.
          Actual voice is shown only where the supplied text contains opinion or leader copy;
          everything else stays a coverage label.
        </div>
      )}

      {partial && edition && (
        <div
          role="status"
          className="mt-4 rounded-sm border border-[#8a5a24]/40 bg-[#fbf7ee] p-3"
        >
          <p className="text-xs font-semibold tracking-[0.08em] text-[#8a5a24] uppercase">
            {partial ? 'Partial desk' : 'Notes'} · {edition.warnings.length} {noteWord}
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#3f3a33]">
            {edition.warnings.map(warning => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {!edition && phase === 'loading' && (
        <>
          <div className="mt-4" role="status" aria-live="polite">
            Building the desk from the fixed slate and your feeds…
          </div>
          <BuildingState />
        </>
      )}

      {!edition && phase === 'error' && (
        <MessageState
          icon={AlertCircle}
          title="The desk could not be built"
        >
          {error || 'The build did not return a usable edition. Check your feeds and try again.'}
          <div className="mt-3">
            <button
              type="button"
              onClick={() => void build()}
              disabled={building}
              className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-ink bg-ink px-3 text-xs font-semibold tracking-[0.08em] text-paper uppercase transition hover:bg-[#34302a] disabled:cursor-wait disabled:opacity-60"
            >
              {building ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
              Try again
            </button>
          </div>
        </MessageState>
      )}

      {!edition && phase === 'empty' && (
        <MessageState icon={AlertCircle} title="Nothing in the last 24 hours">
          The feeds returned no usable items for the desk. Older stories are still in Feeds; try
          rebuilding after the next news cycle.
          <div className="mt-3">
            <button
              type="button"
              onClick={() => void build()}
              disabled={building}
              className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-ink bg-ink px-3 text-xs font-semibold tracking-[0.08em] text-paper uppercase transition hover:bg-[#34302a] disabled:cursor-wait disabled:opacity-60"
            >
              {building ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
              Try again
            </button>
          </div>
        </MessageState>
      )}

      {edition && (
        <>
          <section className="mt-6" aria-labelledby="desk-stories">
            <SectionHead
              note={`${edition.stories.length} stories · last ${edition.windowHours} hours`}
            >
              What’s driving the day
            </SectionHead>
            {edition.stories.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                No story clusters in the last 24 hours. The paper cards below still show each
                outlet’s latest available lead, or a gap.
              </p>
            ) : (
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
                      <p className="mt-1 text-base leading-relaxed text-[#2c2924] sm:text-sm">{story.summary}</p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                        <strong className="font-semibold text-[#3f3a33]">
                          {story.whyStatus === 'analysed' ? 'Why it matters:' : 'Coverage:'}
                        </strong>{' '}
                        {story.whyItMatters}.
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs tracking-wide text-ink-muted uppercase">
                        {story.regions.map(region => (
                          <span
                            key={region}
                            className="rounded-sm border border-rule px-1.5 py-0.5 normal-case tracking-normal text-[#3f3a33]"
                          >
                            {region}
                          </span>
                        ))}
                        <span>
                          {story.alsoReportedBy.length > 0
                            ? `Also reported by ${story.alsoReportedBy.join(' + ')}`
                            : 'Single report in this build'}
                        </span>
                      </div>
                      {story.leadUrl && (
                        <a
                          href={story.leadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex w-fit text-xs font-medium text-[#3f3a33] underline underline-offset-2 hover:text-ink"
                        >
                          Read the lead
                        </a>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="mt-8" aria-labelledby="desk-papers">
            <SectionHead
              note={`${edition.papers.length} outlets · access and gaps separated`}
            >
              The papers
            </SectionHead>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {edition.papers.map(paper => (
                <PaperCard key={paper.id} paper={paper} />
              ))}
            </div>
          </section>

          <section className="mt-8" aria-labelledby="desk-diffs">
            <SectionHead
              note={
                edition.contrasts.length > 0
                  ? edition.contrasts[0].basis === 'headlines'
                    ? 'Headlines only · no framing analysis'
                    : 'Analysed framing'
                  : 'No shared stories with two headlines'
              }
            >
              {edition.contrasts[0]?.basis === 'headlines' ? 'Same story, different headlines' : 'Where the papers differ'}
            </SectionHead>
            {edition.contrasts.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                No story carried by two outlets with different headlines in this build.
              </p>
            ) : (
              <div className="mt-3 grid gap-6 md:grid-cols-2">
                {edition.contrasts.map(contrast => (
                  <article key={contrast.id} className="border-t-2 border-ink/50 pt-2">
                    <h3 className="font-serif text-lg leading-snug font-semibold text-ink">
                      {contrast.title}
                    </h3>
                    <dl className="mt-1 divide-y divide-rule/60">
                      {contrast.pairs.map(pair => (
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
            )}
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
            {edition.missed.length === 0 ? (
              <p className="text-xs leading-relaxed text-ink-muted">
                No thin-coverage stories in this build.
              </p>
            ) : (
              <ul className="grid gap-2 text-xs text-ink-muted sm:grid-cols-3">
                {edition.missed.map(item => (
                  <li key={item.title}>
                    <strong className="block text-xs text-ink">{item.title}</strong>
                    <span>{item.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <footer className="mt-6 flex flex-col gap-1 border-t border-rule pt-3 text-xs leading-relaxed text-ink-muted sm:flex-row sm:justify-between">
            <p>
              <strong className="font-semibold text-[#3f3a33]">
                {edition.fixture ? 'Sample edition.' : 'Live desk.'}
              </strong>{' '}
              {edition.meta.sources} sources · {edition.meta.items} items ·{' '}
              {edition.warnings.length} {noteWord}
              {edition.meta.skipped ? ` · ${edition.meta.skipped} skipped` : ''}.
            </p>
            <p>{edition.fixture ? 'Fixture data · not a live edition' : analysisStatus === 'inferred' ? 'Provider analysis · gaps labelled' : 'Coverage map · gaps labelled'}</p>
          </footer>
        </>
      )}
    </div>
  );
}