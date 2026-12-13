import { useEffect, useState, type MouseEvent } from 'react';

import { formatBuildStamp, githubRepoUrl, type BuildStampInfo } from '../../lib/buildStamp';
import { compareBuildWithMain, type UpstreamReport } from '../../lib/upstream';
import { fetchMainCommit } from '../buildUpdate';

function formattedBuildTime(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
        timeZoneName: 'short',
      }).format(timestamp)
    : '';
}

// Short form for the comparison line: day, month and minute are enough to recognise a build
// without turning a one-line status into a second timestamp paragraph.
function formattedShortTime(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(timestamp)
    : '';
}

function checkedSuffix(report: UpstreamReport | null): string {
  const time = report ? formattedShortTime(report.checkedAt) : '';
  return time ? ` · checked ${time}` : '';
}

function statusText(info: BuildStampInfo, report: UpstreamReport | null, answered: boolean): string {
  if (!answered) return 'Checking GitHub main…';
  if (!report || !report.ok) return `Couldn't check GitHub just now${checkedSuffix(report)}`;

  const suffix = checkedSuffix(report);
  const currency = compareBuildWithMain(info, report);
  switch (currency.kind) {
    case 'matching':
      return `Up to date with GitHub main${suffix}`;
    case 'different-commit':
      return `GitHub main is on a different commit${suffix}`;
    case 'main-newer':
      return `GitHub main has newer commits (latest ${formattedShortTime(currency.mainCommittedAt)})${suffix}`;
    case 'no-newer-on-main':
      return `No newer commits on main since ${formattedShortTime(currency.mainCommittedAt)}${suffix}`;
    default:
      return `Couldn't compare this build with main${suffix}`;
  }
}

// The stamp identifies the bundled build; the line under it answers whether GitHub main has
// moved past it. The check asks the server once, when Settings opens.
export function BuildIdentity({
  onExternalClick,
}: {
  onExternalClick: (event: MouseEvent<HTMLAnchorElement>, url?: string) => boolean;
}) {
  const info = __BUILD_INFO__;
  const [report, setReport] = useState<UpstreamReport | null>(null);
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchMainCommit().then(result => {
      if (!active) return;
      setReport(result);
      setAnswered(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const title = info.commit
    ? `${info.repo}@${info.commit}`
    : `${info.repo} source snapshot ${info.buildId || 'unavailable'}`;
  const builtAt = formattedBuildTime(info.builtAt);
  // The build names its own repository, so a fork compares against itself rather than against
  // this source tree. With a commit, GitHub can compare it directly. With a snapshot, point at
  // the commit the status line just named so the built time can be checked against it.
  const repoUrl = githubRepoUrl(info.repo);
  const compareUrl = info.commit
    ? `${repoUrl}/compare/${info.commit}...main`
    : report?.ok
      ? `${repoUrl}/commit/${report.commit}`
      : `${repoUrl}/commits/main`;

  return (
    <div className="flex flex-col items-center gap-1 px-1 pt-1">
      <p className="text-center text-[0.7rem] text-ink-muted" title={title}>
        {formatBuildStamp(info)}
      </p>
      {info.commit ? (
        <p className="max-w-full break-all text-center font-mono text-[0.65rem] text-ink-muted select-all">
          {info.commit}
        </p>
      ) : (
        <p className="text-center text-[0.65rem] text-ink-muted">
          Compare this build with main by its built time.
        </p>
      )}
      {builtAt ? (
        <p className="text-center text-[0.7rem] text-ink-muted">Built {builtAt}</p>
      ) : null}
      <p
        role="status"
        aria-live="polite"
        className="text-center text-[0.7rem] text-ink-muted"
      >
        {statusText(info, report, answered)}
      </p>
      <a
        href={compareUrl}
        target="_blank"
        rel="noreferrer"
        onClick={event => onExternalClick(event, compareUrl)}
        className="inline-flex min-h-6 items-center justify-center text-center text-[0.7rem] text-ink-muted underline underline-offset-2 hover:text-ink"
      >
        {info.commit ? 'Compare this commit with GitHub main' : "See main's newest commit"}
      </a>
    </div>
  );
}
