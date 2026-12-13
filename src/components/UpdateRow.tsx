import { useState } from 'react';

import { formatBuildStamp, isNewerBuild } from '../../lib/buildStamp';
import { fetchServerBuild, reloadWithLatestBuild } from '../buildUpdate';

function checkedTime(): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(Date.now());
}

// The check only reports. Reloading is a second, deliberate press, because a reader can be in
// the middle of an article and a reload would lose the page.
type Outcome = 'idle' | 'checking' | 'newer' | 'updating' | 'latest' | 'noBuild' | 'failed';

// The installed app keeps the shell it precached, so a build can go unnoticed for days. The
// update toast covers the reader who never opens Settings; this row is for the one who asks.
export function UpdateRow() {
  const [outcome, setOutcome] = useState<Outcome>('idle');

  const checkForUpdate = async () => {
    setOutcome('checking');
    const server = await fetchServerBuild();
    // The two ways a check can come to nothing need different words: one server is out of reach,
    // the other is running without a build to compare against.
    if (server.kind !== 'build') {
      setOutcome(server.kind === 'no-build' ? 'noBuild' : 'failed');
      return;
    }
    setOutcome(isNewerBuild(__BUILD_INFO__, server.info) ? 'newer' : 'latest');
  };

  const applyUpdate = async () => {
    setOutcome('updating');
    await reloadWithLatestBuild();
  };

  const status = (() => {
    switch (outcome) {
      case 'checking':
        return 'Looking for a newer version…';
      case 'newer':
        return 'A newer version is ready. Update when you are ready to leave this page.';
      case 'updating':
        return 'Updating the app…';
      case 'latest':
        return `You are on the latest version · checked ${checkedTime()}`;
      case 'noBuild':
        return 'This server has no build version to compare. It runs straight from the source code, so there is nothing to update here.';
      case 'failed':
        return "Couldn't reach the server to ask about a newer version. Try again in a moment.";
      default:
        return `This build is ${formatBuildStamp(__BUILD_INFO__)}. A check asks this server for a newer one; your sources and settings stay.`;
    }
  })();

  const busy = outcome === 'checking' || outcome === 'updating';

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-rule bg-[#ece4d1] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">Update to the latest version</p>
        <p
          role="status"
          aria-live="polite"
          className="mt-1 text-xs leading-relaxed text-ink-muted"
        >
          {status}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void checkForUpdate()}
          disabled={busy}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-rule px-3.5 text-xs font-semibold text-ink transition hover:bg-ink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:cursor-not-allowed disabled:opacity-40"
        >
          {outcome === 'checking' ? 'Checking…' : 'Check for updates'}
        </button>
        {outcome === 'newer' || outcome === 'updating' ? (
          <button
            type="button"
            onClick={() => void applyUpdate()}
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-ink px-3.5 text-xs font-semibold text-paper transition hover:bg-[#3a352d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:cursor-not-allowed disabled:opacity-60"
          >
            {outcome === 'updating' ? 'Updating…' : 'Update now'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
