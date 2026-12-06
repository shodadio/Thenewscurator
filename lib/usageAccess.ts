// Who may read the server's own spending report.
//
// The route answered anyone who asked: a day's tokens and what they cost, on a public URL, in an
// app with no accounts to gate it. Call volumes are harmless, but what a deployment spends is the
// operator's business. The app's own page still sees the whole report; another caller sees the
// counts and nothing about tokens or money, unless the host sets a token for it.

import { createHash, timingSafeEqual } from 'node:crypto';

export interface UsageAccessInput {
  // The host's token, from USAGE_TOKEN. Empty means the host set none.
  token: string;
  // What the caller presented, from an `x-usage-token` header or a `token` query parameter.
  presented: string | null;
  // The request came from the app's own page, which browsers mark as same-origin.
  sameOrigin: boolean;
}

export type UsageAccess = 'full' | 'counts-only';

// Compared through digests so a wrong token costs the same as a right one, whatever its length.
function tokenMatches(expected: string, presented: string | null): boolean {
  if (!presented) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(expected), digest(presented));
}

export function usageAccess({ token, presented, sameOrigin }: UsageAccessInput): UsageAccess {
  const configured = token.trim();
  // A token, once set, is the only way in: the page must present it too, so a host that wants the
  // report locked can have that.
  if (configured) return tokenMatches(configured, presented) ? 'full' : 'counts-only';
  return sameOrigin ? 'full' : 'counts-only';
}

export interface UsageCounts {
  date?: string;
  apiCalls?: number;
  outboundRequests?: number;
  feedFetches?: number;
  aiCalls?: number;
}

// The part of a bucket both views share. A full bucket carries more.
interface UsageBucketLike {
  date?: string;
  apiCalls?: number;
  outboundRequests?: number;
  feedFetches?: number;
  aiCalls?: number;
}

// What a caller without the detail may see: how much work the server did, never what it cost or
// how many tokens went out.
export function countsOf(bucket: UsageBucketLike): UsageCounts {
  return {
    date: typeof bucket.date === 'string' ? bucket.date : undefined,
    apiCalls: Number(bucket.apiCalls) || 0,
    outboundRequests: Number(bucket.outboundRequests) || 0,
    feedFetches: Number(bucket.feedFetches) || 0,
    aiCalls: Number(bucket.aiCalls) || 0,
  };
}
