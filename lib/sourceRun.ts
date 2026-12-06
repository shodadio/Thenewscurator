import { stableJitter } from './ranking';

// A library can hold more feeds than one digest run can fetch. The run reads a fixed number of
// them and names the rest instead of dropping them silently, and the set it reads turns with the
// date: one day plans one run, so two devices asking at once still receive the same edition, while
// tomorrow reads the feeds today left out. The turn is the point. A stable key read the same
// fourteen feeds for ever, so twenty-six publications could never reach Today however long the
// reader waited.

export interface RunSource {
  id?: string;
  feedUrl?: string;
  title?: string;
  status?: string;
}

export const MAX_SOURCES_PER_RUN = 14;

export interface SourceRunPlan<T> {
  // The feeds this run reads.
  run: T[];
  // Everything else in the library, named rather than lost: the reader can be told how many
  // feeds a day does not reach.
  skipped: T[];
}

export function planSourceRun<T extends RunSource>(
  sources: T[],
  options: { dayKey: string; maxPerRun?: number },
): SourceRunPlan<T> {
  const requested = Math.trunc(Number(options?.maxPerRun));
  const maxPerRun = Number.isFinite(requested) && requested > 0 ? requested : MAX_SOURCES_PER_RUN;
  const library = (Array.isArray(sources) ? sources : []).filter(Boolean);
  if (library.length <= maxPerRun) return { run: library, skipped: [] };

  // A feed without an address has nothing stable to turn on; its position stands in for one.
  const turnKey = String(options?.dayKey || '');
  const ordered = library
    .map((source, index) => ({
      source,
      index,
      turn: stableJitter(turnKey, String(source.feedUrl || source.id || index)),
    }))
    .sort((left, right) => left.turn - right.turn || left.index - right.index);

  return {
    run: ordered.slice(0, maxPerRun).map(entry => entry.source),
    skipped: ordered.slice(maxPerRun).map(entry => entry.source),
  };
}
