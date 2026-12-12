// Ask the server which build it is running so installed apps can offer a newer bundle.
import { parseBuildStamp, type BuildStampInfo } from '../lib/buildStamp';
import { parseUpstream, type UpstreamReport } from '../lib/upstream';

// What the server says about its own build. The three answers are kept apart because they need
// different words in the UI: a build to compare, a server that runs without one (a development
// run that serves the source), and a request that never got an answer.
export type ServerBuild =
  | { kind: 'build'; info: BuildStampInfo }
  | { kind: 'no-build' }
  | { kind: 'unreachable' };

export async function fetchServerBuild(): Promise<ServerBuild> {
  try {
    const response = await fetch('/api/version', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return { kind: 'unreachable' };
    if (!(response.headers.get('content-type') || '').includes('application/json')) {
      return { kind: 'unreachable' };
    }
    const info = parseBuildStamp(await response.json());
    // The route answered, so the server is there; it just has no build identity to report.
    return info ? { kind: 'build', info } : { kind: 'no-build' };
  } catch {
    return { kind: 'unreachable' };
  }
}

// Settings asks whether main has moved past this bundle. Only Settings calls this; the digest
// never mounts it, so opening the app still reaches no third party.
export async function fetchMainCommit(): Promise<UpstreamReport> {
  const checkedAt = new Date().toISOString();
  try {
    const response = await fetch('/api/main', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    // A proxy error page or a route the server does not have is not an answer.
    if (!(response.headers.get('content-type') || '').includes('application/json')) {
      return { ok: false, checkedAt };
    }
    return parseUpstream(await response.json()) ?? { ok: false, checkedAt };
  } catch {
    return { ok: false, checkedAt };
  }
}

// The old worker would serve its precached shell again, so release it before reloading. A
// failure to unregister is no reason to stay on the old build: reload anyway, and the notice
// returns if the old bundle comes back.
export async function reloadWithLatestBuild(): Promise<void> {
  try {
    const registrations = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
    await Promise.all(registrations.map(registration => registration.unregister()));
  } catch {
    // Reload anyway.
  }
  window.location.reload();
}
