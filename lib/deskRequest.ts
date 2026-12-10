// The desk build request, outside the screen: the payload, the transport, and what the reader is
// told when a build fails, comes back empty, or comes back partial. The partial case is an
// edition, not an error: the screen shows what arrived and the warnings that explain the gaps.

import type { DeskEdition } from './deskTypes';

export interface DeskRequestInput {
  sources: unknown[];
  fresh?: boolean;
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export interface DeskRequestPayload {
  sources: unknown[];
  fresh: boolean;
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export function buildDeskRequest(input: DeskRequestInput): DeskRequestPayload {
  const payload: DeskRequestPayload = {
    sources: input.sources,
    fresh: Boolean(input.fresh),
  };
  if (input.provider) payload.provider = input.provider;
  if (input.apiKey) payload.apiKey = input.apiKey;
  if (input.baseUrl) payload.baseUrl = input.baseUrl;
  if (input.model) payload.model = input.model;
  return payload;
}

export interface DeskResponse {
  status: number;
  data: any;
}

export async function postDeskBuild(
  payload: DeskRequestPayload,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<DeskResponse> {
  const doFetch = options.fetchImpl || fetch;
  const response = await doFetch('/api/desk/build', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: options.signal,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

export type DeskOutcome =
  | { kind: 'edition'; edition: DeskEdition }
  | { kind: 'empty' }
  | { kind: 'error'; message: string };

export function deskOutcome(status: number, data: any, hadEdition: boolean): DeskOutcome {
  if (data?.success === false) {
    return {
      kind: 'error',
      message: `The News Curator could not build the desk: ${String(data.error || 'unknown error').slice(0, 200)}`,
    };
  }

  if (status < 200 || status >= 300) {
    const message = data?.error
      ? `The News Curator could not build the desk: ${String(data.error).slice(0, 200)}`
      : status >= 500
        ? `The News Curator's server is unavailable right now (HTTP ${status}). It may be starting up — try again in a moment.`
        : `The News Curator's server returned HTTP ${status}.`;
    return { kind: 'error', message };
  }

  const edition = data?.edition;
  if (edition && Array.isArray(edition.stories) && Array.isArray(edition.papers)) {
    return edition.stories.length === 0 && edition.papers.length === 0
      ? { kind: 'empty' }
      : { kind: 'edition', edition: edition as DeskEdition };
  }

  return {
    kind: 'error',
    message: hadEdition
      ? 'The desk build came back incomplete. The edition on screen is unchanged.'
      : 'The desk build came back incomplete. Try again in a moment.',
  };
}

export interface DeskTransportFailure {
  message: string;
  toast: string;
  offline: true;
}

export function deskTransportFailure(timedOut: boolean): DeskTransportFailure {
  return timedOut
    ? {
        message: 'The News Curator’s server did not answer in time. It may be waking up from idle — try again in a moment.',
        toast: 'Desk build took too long — try rebuilding again',
        offline: true,
      }
    : {
        message: 'Could not reach the News Curator’s server. Check your connection and try again.',
        toast: 'Could not rebuild the desk',
        offline: true,
      };
}