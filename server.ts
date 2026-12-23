import express from 'express';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import http from 'http';
import https from 'https';
import net from 'net';
import path from 'path';
import fs from 'fs';
import { DEFAULT_FEEDS } from './src/defaultFeeds';
import { MAX_FEED_BYTES, MAX_PAGE_BYTES, MAX_REDIRECTS, BlockedUrlError, assertPublicHttpUrl, guardedLookup } from './lib/ssrf';
import { decodeResponseBody } from './lib/responseBody';
import { clientAddress, parseTrustedHops, type ProxyTrust } from './lib/clientAddress';
import { DEFAULT_REPO, commitFromEnv, readBuildInfo } from './lib/buildInfo';
import type { UpstreamReport } from './lib/upstream';
import {
  blendSemanticScores,
  composeSemanticText,
  composeVoteText,
  denseFeedbackScores,
  buildDeterministicDigest,
  buildExposurePenalty,
  whyReason,
  finishedLikeVotes,
  localSemanticMatches,
  localSemanticScores,
  maxPerSourceFor,
  providerCandidates,
  scoreCandidates,
  selectDiverse,
  freshCandidates,
  rebuildCandidates,
  stableJitter,
  substanceFactor,
  substanceShare,
  withinDigestWindow,
  type SemanticMatch,
} from './lib/ranking';
import type { WhyDetail, WhyMatch } from './lib/whyDetail';
import { parseOpmlText } from './lib/opml';
import { dedupeSources, normalizeFeedUrl } from './lib/sourceDedupe';
import { mapWithConcurrency } from './lib/mapWithConcurrency';
import { articleLooksIncomplete, articleRegion, htmlToReadableText } from './lib/markup';
import { parseArticleAuthor, parseFeedChannelDescription, parseFeedSiteUrl, parseSitePageDescription } from './lib/sourceMetadata';
import { buildReadableDigest } from './lib/digestAvailability';
import { buildDeskEdition } from './lib/deskBuild';
import { deskAnalysisStatus, runDeskAnalysis } from './lib/deskAnalysis';
import type { DeskAnalysisConfig, DeskAnalysisStatus } from './lib/deskAnalysis';
import type { DeskFeedStatus, DeskEdition } from './lib/deskTypes';
import { DESK_SLATE } from './lib/deskSlate';
import { MAX_SOURCES_PER_RUN, planSourceRun, type RunSource } from './lib/sourceRun';
import { legacyStoryIdFor } from './lib/storyId';
import { deduplicateFeedArticles } from './lib/feedDeduplication';
import { withBiggestLeadPicture } from './lib/pictureUrls';
import { findStructuredVideo, findVideoEmbed, findVideoPage, type VideoEmbed } from './lib/videoEmbed';
import { keepsEditionPlace } from './lib/editionPlacement';
import { apifyCandidatesFromDataset, apifySearchInput, apifySearchUrl } from './lib/apifySearch';
import { normalizeModelCatalog } from './lib/modelCatalog';
import { noProviderKeyMessage, providerKeySource, serverKeyUsable } from './lib/providerKey';
import { providerSelection, serverKeysFrom } from './lib/serverKeys';
import { aiCurationReport, curationFallbackLog } from './lib/aiCuration';
import { buildCurationPrompt } from './lib/curationPrompt';
import { modelCandidateFor, modelCandidates } from './lib/modelCandidates';
import { createFetchBudget, withDeadline } from './lib/fetchBudget';
import { countsOf, usageAccess } from './lib/usageAccess';
import { spendAlert } from './lib/spendAlert';
import { securityHeaders } from './lib/securityHeaders';
import { readModelNote } from './lib/modelNote';
import { embeddingCacheKey } from './lib/embeddingCacheKey';
import { applePodcastFeedUrl, commonFeedPathCandidates, ensureHttpProtocol, extractAlternateFeedsFromHtml, podcastSeriesName, samePodcastName } from './lib/feedDiscovery';
import { createFeedFetcher, type FeedValidators } from './lib/feedFetching';
import {
  parseArticleAuthorsBody,
  parseArticleTextBody,
  parseArticleTextsBody,
  parseCheckFeedBody,
  parseCurateBody,
  parseDeskBuildBody,
  parseDiscoverSourcesBody,
  parseFeedStreamBody,
  parseProviderTestBody,
  parseResolveFeedBody,
  parseSourceDescriptionsBody,
  parseSuggestFolderBody,
  type FeedSourceCandidate,
} from './lib/requestBody';
import {
  getProviderJson,
  emptyChatReason,
  emptyGeminiReason,
  geminiJsonConfig,
  openAiJsonBody,
  parseModelJson,
  postAnthropicMessage,
  postProviderJson,
  providerEndpoint,
  readOpenAIChatText,
  type ProviderRequestConfig,
} from './lib/providerAdapters';
import {
  ICON_RESPONSE_HEADERS,
  ICON_SHARP_EDGE,
  faviconHostCandidates,
  iconEdge,
  isFaviconDomain,
  parseIconLinks,
  parseManifestIconLinks,
  pickIcon,
  sniffIconType,
  type SourceIcon,
} from './lib/favicon';
import { EDGE_VOICES, clampEdgeRate } from './lib/edgeVoices';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

dotenv.config();

// ---- Public-route protection -------------------------------------------------
// The AI routes spend real money and this app has no accounts, so the only lever is a
// per-client budget. Buckets live in memory: they reset on a redeploy, which is fine for
// abuse control at this scale and costs nothing per request.
const ALLOW_SERVER_KEY = process.env.ALLOW_SERVER_KEY === '1';
// The usage report carries what this deployment spends. When the host sets a token, presenting it
// is the only way to that detail; without one, only the app's own page sees it.
const USAGE_TOKEN = (process.env.USAGE_TOKEN || '').trim();
// The operator's 30-day provider-spend limit, in US dollars. Zero or unset turns the warning
// off; a value the server cannot read is treated the same way, never as a crash.
const SPEND_LIMIT_USD = Math.max(0, Number(process.env.SPEND_LIMIT_USD) || 0);
// One log line per day and limit, so a busy hour does not repeat the same warning.
let spendWarningMark = '';
const RATE_WINDOW_MS = 60_000;
// A feed stream reads every feed the caller names, a few at a time. Without a ceiling one
// request could set the server to fetching an arbitrarily long list, so a single request stops
// here; the answer only reports the feeds it actually read.
const MAX_STREAM_FEEDS = 60;
// One sentence is at most 220 characters, so a passage inside this ceiling is a handful of
// them. The limit is what stops one caller turning the deployment into a speech service.
const MAX_SPEECH_CHARS = 900;
const MAX_DESK_SOURCES = 24;
const DESK_READ_CONCURRENCY = 6;
// The process as a whole has one ceiling on outbound reads, whatever the request count: feeds,
// article pages and discovery all pass through it. A host that reads unusually wide libraries can
// raise it, and a smaller number is the right answer on a small box.
const MAX_UPSTREAM_READS = Math.max(1, Math.trunc(Number(process.env.MAX_UPSTREAM_READS || 24)) || 24);
const upstreamReads = createFetchBudget(MAX_UPSTREAM_READS);
// Every one of those reads can hold up to MAX_FEED_BYTES in memory, so the reads are capped in
// flight as well: sixty feeds fetched at once would reserve close to half a gigabyte of strings
// before any of it is parsed.
const STREAM_READ_CONCURRENCY = 6;
// Rate limits key off the address the trusted proxy appended, never the caller-supplied
// head of X-Forwarded-For. The hop arithmetic lives in lib/clientAddress.ts.
const PROXY_TRUST: ProxyTrust = {
  trustProxy: process.env.TRUST_PROXY === '1',
  // Unset, a proxy beside the app is trusted and everyone else keeps their own socket bucket;
  // TRUST_PROXY=0 switches even that off for a deployment that would rather share one bucket.
  trustPrivatePeer: process.env.TRUST_PROXY !== '0',
  trustedHops: parseTrustedHops(process.env.TRUST_PROXY_HOPS),
};

interface RateBucket {
  used: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

// Source discovery can also spend an Apify token, which Apify meters per scraped search page.
// The route is public and the app has no accounts, so the whole deployment gets one shared
// ceiling per UTC day: whatever any caller does, the bill stops there. Like the rate buckets it
// lives in memory and starts again on a redeploy, and APIFY_DAILY_LIMIT=0 turns it off.
const apifyLimitSetting = Number(process.env.APIFY_DAILY_LIMIT || 100);
const APIFY_DAILY_LIMIT = Number.isFinite(apifyLimitSetting) ? Math.max(0, Math.trunc(apifyLimitSetting)) : 100;
let apifyDay = '';
let apifySearchesToday = 0;

function takeApifySearchAllowance(now = Date.now()): boolean {
  const day = new Date(now).toISOString().slice(0, 10);
  if (day !== apifyDay) {
    apifyDay = day;
    apifySearchesToday = 0;
  }
  if (APIFY_DAILY_LIMIT === 0 || apifySearchesToday >= APIFY_DAILY_LIMIT) return false;
  apifySearchesToday += 1;
  return true;
}

// Apify has to start the actor, put Google behind a proxy and only then answer: a cold run
// measured 70 seconds end to end, where a warm one is far shorter. The socket waits longer than
// the usual provider call for that reason, and a run that misses it falls back to the directory.
const APIFY_SEARCH_TIMEOUT_MS = 75_000;

function rateLimit(scope: string, limit: number, windowMs = RATE_WINDOW_MS) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const key = `${scope}|${clientAddress(req, PROXY_TRUST)}`;
    const bucket = rateBuckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { used: 1, resetAt: now + windowMs });
      // Drop expired buckets so a busy public URL cannot grow this map without bound.
      if (rateBuckets.size > 5000) {
        rateBuckets.forEach((value, mapKey) => {
          if (value.resetAt <= now) rateBuckets.delete(mapKey);
        });
      }
      next();
      return;
    }

    if (bucket.used >= limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: `Too many requests from this connection. Try again in ${retryAfter} second${retryAfter === 1 ? '' : 's'}.`,
        retryAfterSeconds: retryAfter,
      });
      return;
    }

    bucket.used += 1;
    next();
  };
}

// A route that never answers leaves the client spinning and the server still spending.
// Slow routes get a hard budget and a retryable 503 instead of an open socket.
function requestBudget(label: string, ms: number) {
  return (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    // A route that has run out of time stops starting new reads: work queued behind the process
    // ceiling for this request is refused rather than begun, instead of fetching an answer that
    // has nowhere to go.
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (res.headersSent || res.writableEnded) return;
      controller.abort();
      res.status(503).json({
        error: `${label} took longer than ${Math.round(ms / 1000)}s. Please try again — the server may still be waking up.`,
        retryable: true,
      });
      // The handler is still running and will try to answer; those writes must not throw
      // on the response this timeout has just ended.
      const noop = (() => res) as unknown;
      res.json = noop as typeof res.json;
      res.send = noop as typeof res.send;
      res.end = noop as typeof res.end;
    }, ms);

    const clear = () => clearTimeout(timer);
    res.on('finish', clear);
    res.on('close', clear);
    // Everything this request goes on to await runs inside its deadline.
    withDeadline(controller.signal, () => next());
  };
}

// Reads a list with at most `limit` in flight and keeps the results in the list's order, so a
// caller can line them up with its inputs. A failed read is kept as a rejected result, exactly
// as Promise.allSettled would report it.
async function settleWithConcurrency<T, R>(
  items: T[],
  limit: number,
  read: (item: T, index: number) => Promise<R>,
): Promise<Array<PromiseSettledResult<R>>> {
  const results: Array<PromiseSettledResult<R>> = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: 'fulfilled', value: await read(items[index], index) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function callOpenAICompatible(config: ProviderRequestConfig, prompt: string): Promise<any> {
  const data = await postProviderJson(
    providerEndpoint(config.baseUrl, 'chat/completions'),
    { Authorization: `Bearer ${config.apiKey}` },
    openAiJsonBody(config.model, prompt),
  );
  recordModelUsage({
    input: data?.usage?.prompt_tokens,
    cachedInput: data?.usage?.prompt_tokens_details?.cached_tokens,
    output: data?.usage?.completion_tokens,
  });
  const text = readOpenAIChatText(data);
  if (!text) throw new Error(emptyChatReason(data));
  return parseModelJson(text);
}

async function callAnthropic(apiKey: string, prompt: string, model: string): Promise<any> {
  const { text, usage } = await postAnthropicMessage(apiKey, prompt, model, 4096);
  recordModelUsage(usage);
  return parseModelJson(text);
}

// The desk uses the same provider configuration as the digest: the caller's OpenAI-compatible,
// Anthropic or Gemini settings, or the deployment's edition key when the route is allowed to use
// it. A missing or unusable configuration is not an error — the desk stays a coverage map and
// says so, rather than spending a key to produce a partial page.
async function callDeskModel(
  config: DeskAnalysisConfig,
  prompt: string,
  geminiClient: GoogleGenAI | null,
): Promise<any> {
  const provider = config.provider === 'openai' ? 'openai-compatible' : config.provider;

  if (provider === 'openai-compatible') {
    if (!config.apiKey.trim() || !config.baseUrl.trim() || !config.model.trim()) {
      throw new Error('The provider URL and model are missing.');
    }
    const data = await postProviderJson(
      providerEndpoint(config.baseUrl, 'chat/completions'),
      { Authorization: `Bearer ${config.apiKey}` },
      openAiJsonBody(config.model, prompt),
      45_000,
    );
    recordModelUsage({
      input: data?.usage?.prompt_tokens,
      cachedInput: data?.usage?.prompt_tokens_details?.cached_tokens,
      output: data?.usage?.completion_tokens,
    });
    const text = readOpenAIChatText(data);
    if (!text) throw new Error(emptyChatReason(data));
    return parseModelJson(text);
  }

  if (provider === 'anthropic') {
    if (!config.apiKey.trim()) throw new Error('The provider API key is missing.');
    const { text, usage } = await postAnthropicMessage(
      config.apiKey.trim(),
      prompt,
      config.model.trim() || 'claude-3-5-sonnet-20241022',
      4096,
    );
    recordModelUsage(usage);
    return parseModelJson(text);
  }

  if (provider === 'gemini') {
    const client = config.apiKey.trim()
      ? new GoogleGenAI({
          apiKey: config.apiKey.trim(),
          httpOptions: { headers: { 'User-Agent': 'the-news-curator' } },
        })
      : geminiClient;
    if (!client) throw new Error('No Gemini API key is available.');
    const model = config.model.trim() || 'gemini-2.5-flash';
    const response = await client.models.generateContent({
      model,
      contents: prompt,
      config: geminiJsonConfig(model) as any,
    });
    recordGeminiUsage(response);
    if (!response.text) throw new Error(emptyGeminiReason(response));
    return parseModelJson(response.text);
  }

  throw new Error(`Unknown provider “${provider}”.`);
}

interface DeskAnalysisOutcome {
  edition: DeskEdition;
  warnings: string[];
  analyzed: boolean;
  status: DeskAnalysisStatus;
  reason?: string;
}

async function analyzeDeskEdition(
  edition: DeskEdition,
  items: any[],
  config: DeskAnalysisConfig,
  geminiClient: GoogleGenAI | null,
): Promise<DeskAnalysisOutcome> {
  if (edition.stories.length === 0) {
    return { edition, warnings: [], analyzed: false, status: 'skipped', reason: 'No stories in this build to analyse.' };
  }

  const provider = config.provider === 'openai' ? 'openai-compatible' : config.provider;
  const configured =
    (provider === 'openai-compatible' &&
      Boolean(config.apiKey.trim() && config.baseUrl.trim() && config.model.trim())) ||
    (provider === 'anthropic' && Boolean(config.apiKey.trim())) ||
    (provider === 'gemini' && Boolean(config.apiKey.trim() || geminiClient));

  if (!configured) {
    // Name the service where the reader set it, so a missing choice and an incomplete one read
    // differently and the notice points at the right setting.
    const serviceName = provider === 'openai-compatible'
      ? 'OpenAI or compatible service'
      : provider === 'anthropic' ? 'Anthropic' : provider === 'gemini' ? 'Google Gemini' : '';
    const reason = provider === 'deterministic' || !provider
      ? 'No writing service is set. Pick one under Edition writing in Settings to analyse the desk.'
      : `Your Edition writing service (${serviceName}) is incomplete. Fill in its missing details in Settings to analyse the desk.`;
    return { edition, warnings: [], analyzed: false, status: 'not-configured', reason };
  }

  const result = await runDeskAnalysis({
    edition,
    items,
    config,
    callModel: (cfg, prompt) => callDeskModel(cfg, prompt, geminiClient),
  });
  const status = deskAnalysisStatus({
    hasStories: true,
    configured: true,
    analyzed: result.analyzed,
    warnings: result.warnings,
    notConfiguredReason: '',
  });
  return { ...result, status: status.status, reason: status.reason };
}

interface PageResponse {
  ok: boolean;
  status: number;
  url: string;
  contentType: string;
  text: string;
  // A feed that answered "not modified": the caller's copy of the body is still current.
  notModified?: boolean;
  etag?: string;
  lastModified?: string;
}

// ---------------------------------------------------------------------------
// Usage tally
// What the app actually asks of the network, counted where it happens: every
// outbound HTTP request, every feed fetch, every AI call and its tokens. Daily
// buckets are kept for four months so Settings can show day/week/month totals.
// ---------------------------------------------------------------------------

const USD_PER_GBP = 1.32; // £1 = $1.32
// Published per-1M-token rates, off-peak; peak windows double them.
const TOKEN_RATES = { inputMiss: 0.15, inputHit: 0.003, output: 0.6 };
const PEAK_WINDOWS_UTC: Array<[number, number]> = [[1, 4], [6, 10]];
const USAGE_RETENTION_DAYS = 120;

interface UsageBucket {
  date: string;
  apiCalls: number;
  outboundRequests: number;
  feedFetches: number;
  aiCalls: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  usd: number;
}

const emptyUsageBucket = (date: string): UsageBucket => ({
  date,
  apiCalls: 0,
  outboundRequests: 0,
  feedFetches: 0,
  aiCalls: 0,
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
  usd: 0,
});

const usageBuckets = new Map<string, UsageBucket>();
const USAGE_FILE = path.join(process.cwd(), 'usage-stats.json');
let usageSaveTimer: NodeJS.Timeout | null = null;

const utcDay = (at: number = Date.now()): string => new Date(at).toISOString().slice(0, 10);

const loadUsage = () => {
  try {
    if (!fs.existsSync(USAGE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8'));
    if (!Array.isArray(raw?.days)) return;
    raw.days.forEach((entry: any) => {
      if (entry && typeof entry.date === 'string') {
        usageBuckets.set(entry.date, { ...emptyUsageBucket(entry.date), ...entry });
      }
    });
  } catch { /* a corrupt file just means a fresh tally */ }
};

const saveUsage = () => {
  try {
    const oldest = utcDay(Date.now() - USAGE_RETENTION_DAYS * 86400000);
    [...usageBuckets.keys()].forEach(date => {
      if (date < oldest) usageBuckets.delete(date);
    });
    const days = [...usageBuckets.values()].sort((a, b) => a.date.localeCompare(b.date));
    fs.writeFileSync(USAGE_FILE, JSON.stringify({ days }));
  } catch { /* tally is best-effort, never break a request over it */ }
};

// Batched write so a burst of feed fetches does not hit the disk per request
const scheduleUsageSave = () => {
  if (usageSaveTimer) return;
  usageSaveTimer = setTimeout(() => {
    usageSaveTimer = null;
    saveUsage();
  }, 4000);
};

// The tally over the last `days` UTC days, today included. Shared by the usage route and the
// spend warning, so both read the same figure.
const usageTotalOver = (days: number): UsageBucket => {
  const today = utcDay();
  const from = utcDay(Date.now() - (days - 1) * 86400000);
  const total = emptyUsageBucket(`${from}..${today}`);
  usageBuckets.forEach(bucket => {
    if (bucket.date < from || bucket.date > today) return;
    total.apiCalls += bucket.apiCalls;
    total.outboundRequests += bucket.outboundRequests;
    total.feedFetches += bucket.feedFetches;
    total.aiCalls += bucket.aiCalls;
    total.inputTokens += bucket.inputTokens;
    total.cachedInputTokens += bucket.cachedInputTokens;
    total.outputTokens += bucket.outputTokens;
    total.usd += bucket.usd;
  });
  return total;
};

// Warn in the server log when the 30-day spend passes the operator's limit. The same alert is
// sent to Settings, so the owner sees it without reading the host's logs.
const warnOnSpendLimit = () => {
  if (!(SPEND_LIMIT_USD > 0)) return;
  const alert = spendAlert({ monthUsd: usageTotalOver(30).usd, limitUsd: SPEND_LIMIT_USD });
  if (!alert?.over) return;
  const mark = `${utcDay()}:${SPEND_LIMIT_USD}`;
  if (spendWarningMark === mark) return;
  spendWarningMark = mark;
  console.warn(alert.message);
};

const currentUsageBucket = (date: string = utcDay()): UsageBucket => {
  let bucket = usageBuckets.get(date);
  if (!bucket) {
    bucket = emptyUsageBucket(date);
    usageBuckets.set(date, bucket);
  }
  return bucket;
};

const usageDelta = (patch: Partial<Omit<UsageBucket, 'date'>>) => {
  const bucket = currentUsageBucket();
  (Object.keys(patch) as Array<keyof Omit<UsageBucket, 'date'>>).forEach(key => {
    const value = patch[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      (bucket as any)[key] += value;
    }
  });
  scheduleUsageSave();
};

// Mon–Fri 01:00–04:00 and 06:00–10:00 UTC are the provider's peak windows
const isPeakPricing = (at: number = Date.now()): boolean => {
  const date = new Date(at);
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = date.getUTCHours();
  return PEAK_WINDOWS_UTC.some(([start, end]) => hour >= start && hour < end);
};

// One AI call plus whatever token counts the provider reported for it
const recordModelUsage = (usage: { input?: number; cachedInput?: number; output?: number } | null | undefined) => {
  const input = Math.max(0, Number(usage?.input) || 0);
  const cachedInput = Math.min(input, Math.max(0, Number(usage?.cachedInput) || 0));
  const output = Math.max(0, Number(usage?.output) || 0);
  const multiplier = isPeakPricing() ? 2 : 1;
  const usd = (
    (input - cachedInput) * TOKEN_RATES.inputMiss +
    cachedInput * TOKEN_RATES.inputHit +
    output * TOKEN_RATES.output
  ) / 1_000_000 * multiplier;

  usageDelta({ aiCalls: 1, inputTokens: input, cachedInputTokens: cachedInput, outputTokens: output, usd });
  warnOnSpendLimit();
};

// Gemini reports usage in its own shape
const recordGeminiUsage = (response: any) => {
  const meta = response?.usageMetadata;
  recordModelUsage({
    input: meta?.promptTokenCount,
    cachedInput: meta?.cachedContentTokenCount,
    output: meta?.candidatesTokenCount,
  });
};

loadUsage();

// Validators answer for one address only, and "https://example.com" and "https://example.com/"
// are the same address written two ways.
const belongsTo = (validators: FeedValidators | undefined, url: URL): boolean => {
  if (!validators?.url) return false;
  try {
    return new URL(validators.url).toString() === url.toString();
  } catch {
    return false;
  }
};

// A header can arrive more than once; the first is what the origin meant to say.
const headerText = (value: string | string[] | undefined): string | undefined => {
  const first = Array.isArray(value) ? value[0] : value;
  return first ? String(first) : undefined;
};

// Feeds and article pages are read as the app, not as a browser. The Guardian answers a
// browser-style "Mozilla/5.0 (compatible; ...)" string with 403, while a plain product name is
// served, so every read says who is calling without pretending to be Chrome.
const UPSTREAM_USER_AGENT = 'TheNewsCurator/1.0 (+https://github.com/shodadio/Thenewscurator)';

function requestOnce(
  url: URL,
  timeoutMs: number,
  maxBytes: number = MAX_PAGE_BYTES,
  validators?: FeedValidators,
): Promise<{ redirectTo?: string; page?: PageResponse }> {
  usageDelta({ outboundRequests: 1 });
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === 'https:';
    const requester = isHttps ? https.request : http.request;
    // Validators belong to the address that issued them, so a hop that is not that address is
    // asked as a plain request rather than shown another resource's tag.
    const conditional = belongsTo(validators, url) ? validators : undefined;
    const req = requester(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        lookup: guardedLookup as unknown as net.LookupFunction,
        headers: {
          'User-Agent': UPSTREAM_USER_AGENT,
          'Accept': 'application/rss+xml, application/atom+xml, application/feed+json, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
          'Accept-Encoding': 'identity',
          ...(conditional?.etag ? { 'If-None-Match': conditional.etag } : {}),
          ...(conditional?.lastModified ? { 'If-Modified-Since': conditional.lastModified } : {}),
        }
      },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;
        if (status >= 300 && status < 400 && location) {
          res.resume();
          try {
            resolve({ redirectTo: new URL(String(location), url).toString() });
          } catch {
            reject(new BlockedUrlError('Redirected to an invalid URL'));
          }
          return;
        }
        // "Not modified" is an answer, not a body: the caller keeps what it already read, and
        // nothing is downloaded past this point.
        if (status === 304) {
          res.resume();
          resolve({
            page: {
              ok: false,
              status,
              url: url.toString(),
              contentType: String(res.headers['content-type'] || ''),
              text: '',
              notModified: true,
              etag: headerText(res.headers.etag),
              lastModified: headerText(res.headers['last-modified']),
            },
          });
          return;
        }
        const encoding = String(res.headers['content-encoding'] || '').trim().toLowerCase();
        const chunks: Buffer[] = [];
        let received = 0;
        let tooLarge = false;
        res.on('data', (chunk: Buffer) => {
          if (tooLarge) return;
          received += chunk.length;
          if (received > maxBytes) {
            tooLarge = true;
            reject(new Error(`Page response exceeded the ${maxBytes} byte limit.`));
            res.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (tooLarge) return;
          let text: string;
          try {
            text = decodeResponseBody(Buffer.concat(chunks), encoding, maxBytes).toString('utf8');
          } catch {
            reject(new Error(`Page response could not be decompressed (${encoding || 'unknown encoding'}).`));
            return;
          }
          resolve({
            page: {
              ok: status >= 200 && status < 300,
              status,
              url: url.toString(),
              contentType: String(res.headers['content-type'] || ''),
              text,
              etag: headerText(res.headers.etag),
              lastModified: headerText(res.headers['last-modified'])
            }
          });
        });
        res.on('error', (err) => {
          if (tooLarge) return;
          reject(err instanceof Error ? err : new Error(String(err)));
        });
      },
    );

    req.setTimeout(timeoutMs, () => req.destroy(new Error('Request timed out')));
    req.on('error', (err) => reject(err));
    req.end();
  });
}

async function fetchPublicPage(
  targetUrl: string,
  timeoutMs = 4500,
  maxBytes: number = MAX_PAGE_BYTES,
  validators?: FeedValidators,
): Promise<PageResponse> {
  let current = await assertPublicHttpUrl(targetUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const result = await upstreamReads.read(() => requestOnce(current, timeoutMs, maxBytes, validators));
    if (result.page) return result.page;
    current = await assertPublicHttpUrl(result.redirectTo as string);
  }
  throw new BlockedUrlError('Too many redirects');
}

async function startServer() {
  // A two-hop chain is only trustworthy when every request reaches us through both
  // proxies. A caller who reaches the origin directly has their forged entries followed
  // by their real address, so counting two from the right reads a forged one.
  const proxyTrusted = PROXY_TRUST.trustProxy || PROXY_TRUST.trustPrivatePeer === true;
  if (proxyTrusted && PROXY_TRUST.trustedHops > 1) {
    console.warn(
      `[Curator] Trusting ${PROXY_TRUST.trustedHops} proxy hops in X-Forwarded-For. ` +
        'Keep that only while the origin is unreachable except through those proxies ' +
        '(a Tunnel, an allowlist, or a CDN-added secret). If the origin URL answers directly, ' +
        'set TRUST_PROXY_HOPS=1: a direct caller can put forged addresses in front of the real one.'
    );
  }

  const app = express();

  // The build leaves its identity next to the bundle, so this process can name the version it
  // serves even after .git and the build args are gone. Development serves a fresh bundle from
  // Vite, so a stale dist must not answer for it.
  const distDir = path.resolve(process.cwd(), 'dist');
  const production = process.env.NODE_ENV === 'production';
  const envCommit = commitFromEnv();
  const commit = /^[0-9a-f]{40}$/i.test(envCommit) ? envCommit.toLowerCase() : '';
  const buildInfo = (production ? readBuildInfo(distDir) : null) ?? {
    commit,
    buildId: commit ? commit.slice(0, 7) : (process.env.SOURCE_BUILD_ID || envCommit).trim().slice(0, 7),
    builtAt: '',
    repo: (process.env.GITHUB_REPOSITORY || '').trim() || DEFAULT_REPO,
  };

  // Every reply, whatever it is, says what its bytes are, who may frame it and where the page's
  // own pieces may come from. The built page can refuse inline script; the development server
  // injects its own preamble, so its policy leaves scripts alone.
  const securityHeaderValues = securityHeaders({ serveBuiltAssets: production });
  app.use((_req, res, next) => {
    for (const [name, value] of Object.entries(securityHeaderValues)) res.setHeader(name, value);
    next();
  });

  // A body is what a route reads before it does any work, so there is one ceiling: five megabytes
  // holds a whole library or an OPML export of tens of thousands of feeds.
  app.use(express.json({ limit: '5mb' }));
  // A body over the ceiling, or one that is not JSON, is refused in JSON like every other
  // answer from this server, instead of by Express's HTML error page.
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const tooLarge = err.type === 'entity.too.large';
    res.status(tooLarge ? 413 : err.status || 400).json({
      error: tooLarge ? 'That request body is too large.' : 'That request body could not be read.',
    });
  });
  // Count the calls the app makes into its own server (the usage route excludes itself)
  app.use('/api', (req, _res, next) => {
    if (!req.path.startsWith('/usage')) usageDelta({ apiCalls: 1 });
    next();
  });

  const PORT = process.env.PORT || 3000;

  // The operator's key, when this deployment offers it to callers. It never stands in for a key
  // a caller did not bring: without ALLOW_SERVER_KEY=1 no client is built on it at all, so no
  // anonymous request can spend it on a digest, an embedding or a test ping.
  const serverGeminiKey = (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim();
  const ai = serverKeyUsable(ALLOW_SERVER_KEY, serverGeminiKey)
    ? new GoogleGenAI({
        apiKey: serverGeminiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'the-news-curator',
          },
        },
      })
    : null;
  // The keys this deployment offers its readers for the edition and the matching, read once here.
  // No route reads the environment for itself, and no route ever answers with a key.
  const serverKeys = serverKeysFrom(process.env, ALLOW_SERVER_KEY);
  const semanticEmbeddingCache = new Map<string, number[]>();

  const embedSemanticTexts = async (
    texts: string[],
    config: { provider: string; apiKey: string; baseUrl: string; model: string },
  ): Promise<Array<number[] | null>> => {
    const results: Array<number[] | null> = Array(texts.length).fill(null);
    const provider = config.provider;
    if (provider === 'none' || texts.length === 0) return results;

    const keySource = providerKeySource(
      config.apiKey,
      provider === 'gemini' ? serverGeminiKey : '',
      ALLOW_SERVER_KEY,
    );
    const apiKey = keySource === 'caller'
      ? config.apiKey.trim()
      : keySource === 'server' ? serverGeminiKey : '';
    const model = config.model.trim() || (provider === 'gemini' ? 'gemini-embedding-001' : 'text-embedding-3-small');
    const baseUrl = config.baseUrl.trim();
    if (!apiKey || (provider === 'openai-compatible' && !baseUrl)) return results;
    if (provider !== 'openai-compatible' && provider !== 'gemini') return results;

    const pending: Array<{ index: number; text: string; cacheKey: string }> = [];
    texts.forEach((text, index) => {
      const cacheKey = embeddingCacheKey({ provider, baseUrl, model, apiKey, text });
      const cached = semanticEmbeddingCache.get(cacheKey);
      if (cached) results[index] = cached;
      else pending.push({ index, text, cacheKey });
    });

    const gemini = provider === 'gemini'
      ? new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'the-news-curator' } } })
      : null;

    for (let start = 0; start < pending.length; start += 50) {
      const batch = pending.slice(start, start + 50);
      let vectors: any[] = [];
      if (provider === 'gemini' && gemini) {
        const response = await gemini.models.embedContent({
          model,
          contents: batch.map(item => item.text),
          config: { taskType: 'SEMANTIC_SIMILARITY', outputDimensionality: 768 },
        });
        recordGeminiUsage(response);
        vectors = (response.embeddings || []).map(item => item?.values);
      } else {
        const response = await postProviderJson(
          providerEndpoint(baseUrl, 'embeddings'),
          { Authorization: `Bearer ${apiKey}` },
          { model, input: batch.map(item => item.text) },
        );
        recordModelUsage({ input: response?.usage?.prompt_tokens, output: 0 });
        vectors = Array.isArray(response.data)
          ? [...response.data].sort((a: any, b: any) => (a.index || 0) - (b.index || 0)).map((item: any) => item.embedding)
          : [];
      }

      batch.forEach((item, index) => {
        const values = vectors[index];
        if (!Array.isArray(values) || values.length === 0) return;
        const rawVector = values.map(Number);
        if (rawVector.some(value => !Number.isFinite(value))) return;
        const magnitude = Math.sqrt(rawVector.reduce((sum, value) => sum + value * value, 0));
        if (magnitude === 0) return;
        const vector = rawVector.map(value => value / magnitude);
        results[item.index] = vector;
        if (semanticEmbeddingCache.size >= 1000) {
          const oldestKey = semanticEmbeddingCache.keys().next().value;
          if (oldestKey) semanticEmbeddingCache.delete(oldestKey);
        }
        semanticEmbeddingCache.set(item.cacheKey, vector);
      });
    }

    return results;
  };

  // Lightweight liveness check used at app startup before provider requests are attempted.
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, service: 'the-news-curator' });
  });

  // This reports only the identity embedded in the running build. The endpoint deliberately
  // makes no network request and never claims the build is current; /api/main answers that.
  app.get('/api/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildInfo);
  });

  // Settings asks the one question the bundle cannot answer about itself: does GitHub main still
  // point at this build? Only this route reaches GitHub — the digest's own build notice uses
  // /api/version — and the answer is cached, so repeated visits cost a handful of requests an
  // hour. GITHUB_TOKEN is optional; it only raises GitHub's anonymous hourly limit.
  const UPSTREAM_TTL_MS = 5 * 60_000;
  const UPSTREAM_FAILURE_TTL_MS = 60_000;
  const UPSTREAM_TIMEOUT_MS = 6_000;
  const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
  let upstreamCache: { at: number; body: UpstreamReport } | null = null;

  const readMainFromGitHub = async (repo: string): Promise<UpstreamReport> => {
    const checkedAt = new Date().toISOString();
    if (!REPO_NAME.test(repo)) return { ok: false, checkedAt };
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'curator-build-status',
      };
      const token = (process.env.GITHUB_TOKEN || '').trim();
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(`https://api.github.com/repos/${repo}/commits/main`, {
        headers,
        cache: 'no-store',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (!response.ok) return { ok: false, checkedAt };
      const payload = (await response.json()) as {
        sha?: unknown;
        commit?: { committer?: { date?: unknown } };
      };
      const commit = typeof payload?.sha === 'string' ? payload.sha.trim().toLowerCase() : '';
      const committedAt = typeof payload?.commit?.committer?.date === 'string'
        ? payload.commit.committer.date
        : '';
      if (!/^[0-9a-f]{40}$/.test(commit) || !Number.isFinite(Date.parse(committedAt))) {
        return { ok: false, checkedAt };
      }
      return { ok: true, commit, committedAt, checkedAt };
    } catch {
      return { ok: false, checkedAt };
    }
  };

  app.get('/api/main', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const now = Date.now();
    const ttl = upstreamCache?.body.ok ? UPSTREAM_TTL_MS : UPSTREAM_FAILURE_TTL_MS;
    if (upstreamCache && now - upstreamCache.at < ttl) {
      res.json(upstreamCache.body);
      return;
    }
    const body = await readMainFromGitHub(buildInfo.repo || DEFAULT_REPO);
    upstreamCache = { at: Date.now(), body };
    res.json(body);
  });

  // API Routes
  // Source icons. The page used to load these straight from google.com, which made every card
  // a third-party request and contradicted the local-first claim. They are fetched here instead,
  // cached in memory, and served from our own origin.
  const FAVICON_TTL_MS = 1000 * 60 * 60 * 24 * 7;
  const FAVICON_CACHE_MAX = 500;
  const FAVICON_FAIL_TTL_MS = 1000 * 60 * 10;
  const faviconCache = new Map<string, { at: number; type: string; body: Buffer }>();
  const faviconFailures = new Map<string, number>();

  // Some sites only answer with an icon file rather than a scaled PNG, and Google has none at
  // all for hosts like feeds.arstechnica.com. Try both before telling the browser there is
  // nothing, because a failed <img> leaves the card with bare initials.
  const fetchIconBytes = async (targetUrl: string): Promise<{ body: Buffer; type: string } | null> => {
    let url: URL;
    try {
      url = await assertPublicHttpUrl(targetUrl);
    } catch {
      return null;
    }
    const isHttps = url.protocol === 'https:';
    const requester = isHttps ? https.request : http.request;
    return new Promise(resolve => {
      let settled = false;
      const finish = (value: { body: Buffer; type: string } | null) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const req = requester(
        {
          protocol: url.protocol,
          hostname: url.hostname.replace(/^\[|\]$/g, ''),
          port: url.port || (isHttps ? 443 : 80),
          path: `${url.pathname}${url.search}`,
          method: 'GET',
          lookup: guardedLookup as unknown as net.LookupFunction,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; CuratorFavicon/1.0)',
            'Accept': 'image/*,*/*;q=0.8',
            'Accept-Encoding': 'identity',
          },
        },
        res => {
          const status = res.statusCode || 0;
          const type = String(res.headers['content-type'] || '');
          // An HTML error page is not an icon.
          if (status < 200 || status >= 300 || /text\/html/i.test(type)) {
            res.resume();
            finish(null);
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > 256 * 1024) {
              res.destroy();
              finish(null);
              return;
            }
            chunks.push(chunk);
          });
          // The served type comes from the bytes, never from the reply: whatever the link
          // pointed at, what leaves here is a picture in a format the browser can only draw.
          res.on('end', () => {
            if (!chunks.length) {
              finish(null);
              return;
            }
            const body = Buffer.concat(chunks);
            const iconType = sniffIconType(body);
            finish(iconType ? { body, type: iconType } : null);
          });
          res.on('error', () => finish(null));
        },
      );
      req.setTimeout(6000, () => req.destroy(new Error('Request timed out')));
      req.on('error', () => finish(null));
      req.end();
    });
  };

  const fetchGoogleIcon = async (domain: string): Promise<{ body: Buffer; type: string } | null> => {
    try {
      const upstream = await fetch(
        `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`,
        { headers: { 'User-Agent': 'Curator/1.0 (favicon proxy)' }, signal: AbortSignal.timeout(6000) }
      );
      if (!upstream.ok) return null;
      const body = Buffer.from(await upstream.arrayBuffer());
      if (!body.length || body.length > 512 * 1024) return null;
      const iconType = sniffIconType(body);
      return iconType ? { body, type: iconType } : null;
    } catch {
      return null;
    }
  };

  const fetchDeclaredIcon = async (host: string): Promise<{ body: Buffer; type: string } | null> => {
    let page;
    try {
      page = await fetchPublicPage(`https://${host}/`, 5000);
    } catch {
      return null;
    }
    if (!page?.ok || !page.text) return null;
    if (page.contentType && !/(?:text\/html|application\/xhtml\+xml)/i.test(page.contentType)) return null;

    const pageUrl = page.url || `https://${host}/`;
    const hrefs = parseIconLinks(page.text, pageUrl);

    const manifestTag = (page.text.match(/<link\b[^>]*>/gi) || [])
      .find(tag => /rel\s*=\s*["'][^"']*manifest/i.test(tag));
    const manifestHref = manifestTag ? /href\s*=\s*["']([^"']+)["']/i.exec(manifestTag)?.[1] : undefined;
    if (manifestHref) {
      try {
        const manifestUrl = new URL(manifestHref.replace(/&amp;/gi, '&'), pageUrl);
        const manifestPage = await fetchPublicPage(manifestUrl.toString(), 4000);
        if (manifestPage?.ok && manifestPage.text) {
          hrefs.unshift(...parseManifestIconLinks(JSON.parse(manifestPage.text), manifestUrl.toString()));
        }
      } catch {
        // A manifest that is missing or is not JSON simply contributes no icons.
      }
    }

    // The declared icons are tried largest-first, and the search stops at the first sharp one.
    return pickIcon(hrefs.slice(0, 6).map(href => () => fetchIconBytes(href)));
  };

  // Older sites declare no icons at all but still answer the conventional touch-icon paths.
  const fetchWellKnownTouchIcon = async (host: string): Promise<{ body: Buffer; type: string } | null> => {
    for (const path of ['/apple-touch-icon.png', '/apple-touch-icon-precomposed.png']) {
      const icon = await fetchIconBytes(`https://${host}${path}`);
      if (icon && iconEdge(icon.body) >= ICON_SHARP_EDGE) return icon;
    }
    return null;
  };

  app.get('/api/favicon', rateLimit('favicon', 400), async (req, res) => {
    const domain = String(req.query.domain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    // A real hostname: dot-separated labels and an alphabetic TLD. Rejects '..', 'localhost'
    // and anything path-like before it can reach the upstream fetch.
    if (!isFaviconDomain(domain)) {
      res.status(400).json({ error: 'Invalid domain' });
      return;
    }
    const cached = faviconCache.get(domain);
    if (cached && Date.now() - cached.at < FAVICON_TTL_MS) {
      res.setHeader('Content-Type', cached.type);
      res.setHeader('Cache-Control', `public, max-age=${Math.floor(FAVICON_TTL_MS / 1000)}`);
      for (const [name, value] of Object.entries(ICON_RESPONSE_HEADERS)) res.setHeader(name, value);
      res.end(cached.body);
      return;
    }
    // A domain that just failed is not retried on every render; the browser caches the
    // failure itself for ten minutes.
    const failedAt = faviconFailures.get(domain);
    if (failedAt && Date.now() - failedAt < FAVICON_FAIL_TTL_MS) {
      res.status(502).end();
      return;
    }
    try {
      const candidates = faviconHostCandidates(domain);
      // Cheapest source first, and only a sharp icon stops the search: Google's service hands
      // back whatever size the site actually has, so a 16×16 answer is a reason to look at the
      // site's own declared icons rather than a reason to stop.
      const attempts: Array<() => Promise<SourceIcon | null>> = [
        ...candidates.map(candidate => () => fetchGoogleIcon(candidate)),
        ...candidates.map(candidate => () => fetchDeclaredIcon(candidate)),
        ...candidates.map(candidate => () => fetchWellKnownTouchIcon(candidate)),
        ...candidates.map(candidate => () => fetchIconBytes(`https://${candidate}/favicon.ico`)),
      ];
      // Nothing sharp exists: a small icon still beats bare initials.
      const icon = await pickIcon(attempts);
      if (!icon) throw new Error('unusable favicon');
      if (faviconCache.size >= FAVICON_CACHE_MAX) {
        const oldest = faviconCache.keys().next().value;
        if (oldest) faviconCache.delete(oldest);
      }
      faviconCache.set(domain, { at: Date.now(), type: icon.type, body: icon.body });
      faviconFailures.delete(domain);
      res.setHeader('Content-Type', icon.type);
      res.setHeader('Cache-Control', `public, max-age=${Math.floor(FAVICON_TTL_MS / 1000)}`);
      for (const [name, value] of Object.entries(ICON_RESPONSE_HEADERS)) res.setHeader(name, value);
      res.end(icon.body);
    } catch {
      faviconFailures.set(domain, Date.now());
      res.status(502).end();
    }
  });

  app.get('/api/usage', (req, res) => {
    const withPounds = (bucket: UsageBucket) => ({ ...bucket, gbp: bucket.usd / USD_PER_GBP });
    const monthStart = utcDay(Date.now() - 29 * 86400000);
    // Counts are harmless; tokens and money are the operator's business. The app's own page is
    // marked same-origin by the browser, and a host's token reaches the detail from anywhere.
    const access = usageAccess({
      token: USAGE_TOKEN,
      presented: req.get('x-usage-token') || (typeof req.query.token === 'string' ? req.query.token : null),
      sameOrigin: req.get('sec-fetch-site') === 'same-origin',
    });
    const detail = access === 'full';
    const view = (bucket: UsageBucket) => detail ? withPounds(bucket) : countsOf(bucket);
    const month = usageTotalOver(30);

    res.json({
      today: view(usageTotalOver(1)),
      week: view(usageTotalOver(7)),
      month: view(month),
      days: [...usageBuckets.values()]
        .filter(bucket => bucket.date >= monthStart)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(view),
      peakNow: isPeakPricing(),
      retentionDays: USAGE_RETENTION_DAYS,
      // The rate card and the dollar rate are only useful beside a cost.
      ...(detail
        ? {
            usdPerGbp: USD_PER_GBP,
            rates: TOKEN_RATES,
            spendAlert: spendAlert({ monthUsd: month.usd, limitUsd: SPEND_LIMIT_USD }),
          }
        : {}),
    });
  });

  app.get('/api/semantic-status', (_req, res) => {
    res.json({
      // Whether this deployment offers its own key, which is what the app may promise a reader. The
      // value of a key is never answered, here or anywhere else: only which kinds it can run.
      geminiConfigured: Boolean(ai),
      editionProvider: serverKeys.edition?.provider || '',
      matchingProvider: serverKeys.matching?.provider || '',
      localEngine: true,
    });
  });

  // "Test API": one minimal request with the settings shown in the app, so a wrong key,
  // URL or model surfaces in Settings instead of silently falling back during a digest.
  // The slowest thing here is the provider call itself: the Anthropic path gives up after 60
  // seconds, so the budget sits just beyond it rather than cutting a slow but real answer.
  app.post('/api/test-provider', rateLimit('test-provider', 10), requestBudget('Testing the API', 65_000), async (req, res) => {
    const started = Date.now();
    const { kind, provider, apiKey, baseUrl, model: requestedModel } = parseProviderTestBody(req.body);
    const pingPrompt = 'Reply with the single word: pong';

    try {
      if (kind === 'chat') {
        if (provider === 'deterministic') {
          return res.json({ ok: true, provider, model: 'built-in', latencyMs: 0, reply: 'Built-in engine — nothing to reach.' });
        }

        if (provider === 'openai-compatible') {
          if (!apiKey) throw new Error('Add a chat API key first.');
          if (!baseUrl) throw new Error('Add a chat API base URL first.');
          const model = requestedModel || 'gpt-4o-mini';
          const data = await postProviderJson(
            providerEndpoint(baseUrl, 'chat/completions'),
            { Authorization: `Bearer ${apiKey}` },
            { model, messages: [{ role: 'user', content: pingPrompt }], max_tokens: 16 },
          );
          const reply = readOpenAIChatText(data).trim();
          if (!reply) throw new Error('The provider answered but returned no text.');
          return res.json({ ok: true, provider, model, latencyMs: Date.now() - started, reply });
        }

        if (provider === 'anthropic') {
          if (!apiKey) throw new Error('Add an Anthropic API key first.');
          const model = requestedModel || 'claude-3-5-sonnet-20241022';
          const { text: anthropicText, usage: anthropicUsage } = await postAnthropicMessage(apiKey, pingPrompt, model, 16);
          recordModelUsage(anthropicUsage);
          const reply = anthropicText.trim();
          return res.json({ ok: true, provider, model, latencyMs: Date.now() - started, reply });
        }

        if (provider === 'gemini') {
          const gemini = apiKey
            ? new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'the-news-curator' } } })
            : ai;
          if (!gemini) throw new Error(noProviderKeyMessage(Boolean(serverGeminiKey)));
          const model = requestedModel || 'gemini-2.5-flash';
          const response = await gemini.models.generateContent({
            model,
            contents: pingPrompt,
            config: { maxOutputTokens: 16 },
          });
          recordGeminiUsage(response);
          const reply = String(response.text || '').trim();
          if (!reply) throw new Error('Gemini answered but returned no text.');
          return res.json({ ok: true, provider, model, latencyMs: Date.now() - started, reply });
        }

        throw new Error(`Unknown provider “${provider}”.`);
      }

      // Embeddings ping: verifies the key, endpoint and model, and reports vector width.
      if (provider === 'none') {
        return res.json({ ok: true, provider, model: 'built-in', latencyMs: 0 });
      }
      if (provider !== 'openai-compatible' && provider !== 'gemini') {
        throw new Error(`Unknown embeddings provider “${provider}”.`);
      }
      if (provider === 'gemini' && !apiKey && !ai) {
        throw new Error(noProviderKeyMessage(Boolean(serverGeminiKey)));
      }
      if (provider === 'openai-compatible') {
        if (!apiKey) throw new Error('Add an embeddings API key, or reuse the chat key, first.');
        if (!baseUrl) throw new Error('Add an embeddings API base URL first.');
      }

      const vectors = await embedSemanticTexts(['Curator ping'], {
        provider,
        apiKey,
        baseUrl,
        model: requestedModel,
      });
      const vector = vectors[0];
      if (!vector || vector.length === 0) {
        throw new Error('No embedding came back — check the key, base URL and model.');
      }

      return res.json({
        ok: true,
        provider,
        model: requestedModel || (provider === 'gemini' ? 'gemini-embedding-001' : 'text-embedding-3-small'),
        latencyMs: Date.now() - started,
        dimensions: vector.length,
      });
    } catch (err: any) {
      return res.json({
        ok: false,
        error: err?.message || 'The test request failed.',
        latencyMs: Date.now() - started,
      });
    }
  });

  // "Fetch models": the provider's own catalogue, so the model box can offer real IDs
  // instead of asking the reader to copy one out of a documentation page.
  app.post('/api/list-models', rateLimit('list-models', 15), async (req, res) => {
    const { provider, apiKey, baseUrl, kind } = parseProviderTestBody(req.body);

    if (provider !== 'openai-compatible') {
      return res.status(400).json({ ok: false, error: 'Model lists come from OpenAI-compatible services.' });
    }
    if (!apiKey) return res.status(400).json({ ok: false, error: 'Add a provider API key first.' });
    if (!baseUrl) return res.status(400).json({ ok: false, error: 'Add a provider URL first.' });

    try {
      const modelUrl = providerEndpoint(baseUrl, 'models');
      const hostname = new URL(baseUrl).hostname.toLowerCase();
      const openRouter = hostname === 'openrouter.ai' || hostname.endsWith('.openrouter.ai');
      const data = await getProviderJson(modelUrl, {
        Authorization: `Bearer ${apiKey}`,
      });
      const entries = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
      const modelOptions = normalizeModelCatalog(entries, { openRouter, kind });
      if (modelOptions.length === 0) {
        const message = openRouter && kind === 'embedding'
          ? 'OpenRouter returned no models that support embeddings.'
          : openRouter
            ? 'OpenRouter returned no models that support chat completions.'
            : 'The provider returned no models.';
        return res.status(422).json({ ok: false, error: message });
      }

      return res.json({
        ok: true,
        models: modelOptions.map(model => model.id),
        modelOptions,
        source: openRouter ? 'openrouter' : 'provider',
      });
    } catch (err: any) {
      return res.status(502).json({
        ok: false,
        error: err?.message || 'Could not fetch the model list. Check the provider URL and API key, then try again.',
      });
    }
  });

  // What counts as a readable feed: it answered, and it carried stories. The add form and an
  // imported file both judge an address here, so the two cannot drift apart on the meaning.
  const IMPORT_READ_CONCURRENCY = 6;
  // One address that cannot be read is a result, not an exception: the other feeds in the file
  // still land, and the reason travels back with the one that did not.
  const readFeedForImport = async (feedUrl: string) => {
    try {
      const result = await fetchFeedWithStatus(feedUrl, 'New source', 'General');
      if (result.error) return { ok: false as const, error: result.error };
      if (result.items.length === 0) {
        return { ok: false as const, error: 'That address answered, but it contained no readable stories' };
      }
      return { ok: true as const, itemCount: result.items.length, title: result.items[0]?.source || null };
    } catch (error: any) {
      return { ok: false as const, error: error?.message || 'That address could not be read' };
    }
  };

  // OPML import. The file is parsed, then every new feed in it is read, so an import is held to
  // the add form's standard: only addresses that answered with stories come back as sources, and
  // the rest come back with the reason instead of landing in the library unread. The client sends
  // the addresses it already has, so those are counted rather than fetched again.
  app.post('/api/parse-opml', rateLimit('opml', 6), async (req, res) => {
    try {
      const { opmlText, knownFeedUrls } = req.body;
      if (!opmlText || typeof opmlText !== 'string' || !opmlText.trim()) {
        return res.status(400).json({ error: 'No OPML content provided' });
      }

      const { sources, failures, foundAnyOutline } = parseOpmlText(opmlText);

      if (!foundAnyOutline || (sources.length === 0 && failures.length === 0)) {
        return res.status(400).json({
          error: 'No subscription outlines found. Please upload a valid .opml or .xml subscription file.',
        });
      }

      const known = new Set(
        (Array.isArray(knownFeedUrls) ? knownFeedUrls : [])
          .map((value: unknown) => normalizeFeedUrl(String(value || '')))
          .filter(Boolean),
      );
      // An outline the parser already refused is reported in `failures`; only addresses worth a
      // read are fetched here.
      const candidates = sources.filter(source =>
        source.status !== 'failing' && !known.has(normalizeFeedUrl(source.feedUrl)));
      const checks = await mapWithConcurrency(
        candidates,
        IMPORT_READ_CONCURRENCY,
        source => readFeedForImport(source.feedUrl),
      );

      const readable: typeof sources = [];
      const unread: Array<{ title: string; feedUrl: string; reason: string }> = [];
      candidates.forEach((source, index) => {
        const check = checks[index];
        if (check.ok) {
          readable.push(source);
          return;
        }
        unread.push({
          title: source.title,
          feedUrl: source.feedUrl,
          reason: (check.error || 'The News Curator could not read that address').trim(),
        });
      });

      res.json({
        success: true,
        sources: readable,
        unread,
        duplicates: sources.filter(source => known.has(normalizeFeedUrl(source.feedUrl))).length,
        failures,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to import that file' });
    }
  });

  // DEFAULT_FEEDS comes from src/defaultFeeds.ts, the same list the client seeds its library
  // with, so a first-run digest draws on exactly what the server falls back to.

  // Every read of a feed goes through one cache, so repeated requests for the same publication
  // cost one network read inside the cache window. After it, the feed is asked whether it
  // changed instead of being downloaded again: an archive-sized feed that nobody touched costs
  // a header exchange, not megabytes. The fetching itself lives in lib/feedFetching.ts, where a
  // test can hand it a fake page instead of a socket.
  const feedFetcher = createFeedFetcher({
    fetchPage: (feedUrl, timeoutMs, validators) => fetchPublicPage(feedUrl, timeoutMs, MAX_FEED_BYTES, validators),
    // The directory's own blurb for a publication whose feed and page carry none.
    fallbackDescription: (url) => directorySummaryForSiteUrl(url),
    onFetch: () => usageDelta({ feedFetches: 1 }),
    onWarn: (message, error) => console.warn(message, error),
  });

  interface ArticleTextCacheEntry {
    timestamp: number;
    text: string;
    video: VideoEmbed | null;
  }
  const articleTextCache = new Map<string, ArticleTextCacheEntry>();
  const ARTICLE_TEXT_CACHE_TTL = 24 * 60 * 60 * 1000;
  const ARTICLE_TEXT_FAILURE_TTL = 10 * 60 * 1000;
  const MAX_ARTICLE_TEXT_CACHE_ENTRIES = 300;

  // The part of a page that is the piece itself, read from lib/markup so the server and its tests
  // agree on which part that is. Both the text and the video are read from it, so a player in the
  // site's sidebar is never mistaken for the article's own.
  const extractArticleBody = (html: string, baseUrl = ''): string => {
    let body = articleRegion(html);
    if (!body) return '';

    // A figure is kept: it holds the chart or the illustration the piece is about. Its caption
    // and the player and page chrome around it still go. The page's own headline repeats the
    // title the reader already prints, and the section label beside it names the issue, so a
    // block carrying either in a headline span goes with them: Private Eye writes both that way.
    body = body
      .replace(/<(figcaption|audio|video|iframe|script|style|noscript|svg|form|button|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<h1\b[^>]*>[\s\S]*?<\/h1\s*>/gi, ' ')
      .replace(/<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?<span\b[^>]*class\s*=\s*["'][^"']*\bheadline\b[^"']*["'][^>]*>[\s\S]*?<\/p\s*>/gi, ' ');

    const excludedClassNames = /(?:^|[\s_-])(?:author|byline|related|recommend(?:ation|ed)?|newsletter|subscribe|share|social|audio|player|caption|tldr|standfirst|dek|bio|advert|promoted|read[-_ ]?more|post[-_ ]?meta|article[-_ ]?meta|outbrain|taboola)(?=$|[\s_-])/i;
    const taggedBlocks = /<(div|section|aside|p|h[2-6]|ul|ol)\b[^>]*(?:class|id)\s*=\s*["'][^"']*["'][^>]*>[\s\S]*?<\/\1\s*>/gi;
    for (let pass = 0; pass < 8; pass += 1) {
      let removed = false;
      body = body.replace(taggedBlocks, block => {
        const openingTag = block.match(/^<[^>]+>/)?.[0] || '';
        const labels = [...openingTag.matchAll(/(?:class|id)\s*=\s*["']([^"']*)["']/gi)]
          .map(match => match[1]);
        if (!labels.some(label => excludedClassNames.test(label))) return block;
        removed = true;
        return ' ';
      });
      if (!removed) break;
    }

    const text = htmlToReadableText(body, baseUrl);
    const paragraphs = text.split(/\n{2,}/).filter(paragraph => paragraph.trim().length > 0);
    if (text.length < 600 || paragraphs.length < 3) return '';
    if (/\b(?:subscribe|sign up|create an account)\b.{0,80}\b(?:continue|read|access)\b|\b(?:sign|log) in to\b.{0,80}\b(?:continue|read|access)\b/i.test(text)) {
      return '';
    }
    // Substack and its kind close a paid preview with the offer rather than the piece. That body
    // is the paywall's face, not the article, so the feed's own teaser is the better read.
    if (/(?:already (?:have an account|a paid subscriber)|keep reading with (?:a|the)\b|enter your email and get every post|start your free trial|sign in with google)/i.test(text.slice(-400))) {
      return '';
    }
    return text;
  };

  const fetchArticleBody = async (targetUrl: string): Promise<{ text: string; video: VideoEmbed | null }> => {
    let cacheKey = '';
    try {
      const parsedUrl = new URL(targetUrl);
      parsedUrl.hash = '';
      cacheKey = parsedUrl.toString();
    } catch {
      return { text: '', video: null };
    }

    const cached = articleTextCache.get(cacheKey);
    const cacheTtl = cached?.text ? ARTICLE_TEXT_CACHE_TTL : ARTICLE_TEXT_FAILURE_TTL;
    if (cached && Date.now() - cached.timestamp < cacheTtl) {
      return { text: cached.text || '', video: cached.video || null };
    }
    if (cached) articleTextCache.delete(cacheKey);

    let text = '';
    let video: VideoEmbed | null = null;
    try {
      // Reuse the same public-host, redirect, timeout, and response-size checks as feed fetching.
      const page = await fetchPublicPage(cacheKey, 6000);
      if (page.ok && (!page.contentType || /(?:text\/html|application\/xhtml\+xml)/i.test(page.contentType))) {
        const pageUrl = page.url || cacheKey;
        text = extractArticleBody(page.text, pageUrl);
        // The page often carries a player the feed never mentioned, so the video is looked for
        // here too. A page with no article region is a video page of its own, read whole.
        // Structured data sits in the page head, outside the article region, so a page that only
        // advertises its player there — Al Jazeera and its kind — is read again whole for it.
        video = findVideoEmbed(articleRegion(page.text) || page.text, pageUrl) ||
          findStructuredVideo(page.text, pageUrl) ||
          // A video page the publisher will not hand over: the reader shows it as a still, a
          // length and a way out rather than as the pictures belonging to a film it cannot play.
          findVideoPage(page.text, pageUrl);
      }
    } catch {
      // Preserve the feed excerpt when an article is unavailable, blocked, or fails extraction.
    }

    if (articleTextCache.size >= MAX_ARTICLE_TEXT_CACHE_ENTRIES) {
      const oldestKey = articleTextCache.keys().next().value;
      if (oldestKey) articleTextCache.delete(oldestKey);
    }
    articleTextCache.set(cacheKey, { timestamp: Date.now(), text, video });
    return { text, video };
  };

  // A piece saved before the reader credited writers has no author on it. Its own page still
  // names the writer in its metadata, so the Saved queue asks once per piece. The lookup is
  // cached for a week: a byline never changes, and a page that named nobody is not re-read
  // on every launch.
  interface ArticleAuthorCacheEntry {
    timestamp: number;
    author: string;
  }
  const articleAuthorCache = new Map<string, ArticleAuthorCacheEntry>();
  const ARTICLE_AUTHOR_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
  const ARTICLE_AUTHOR_FAILURE_TTL = 6 * 60 * 60 * 1000;
  const MAX_ARTICLE_AUTHOR_CACHE_ENTRIES = 500;

  const fetchArticleAuthor = async (targetUrl: string, sourceTitle: string): Promise<string> => {
    let cacheKey = '';
    try {
      const parsedUrl = new URL(targetUrl);
      parsedUrl.hash = '';
      cacheKey = parsedUrl.toString();
    } catch {
      return '';
    }

    const cached = articleAuthorCache.get(cacheKey);
    const cacheTtl = cached?.author ? ARTICLE_AUTHOR_CACHE_TTL : ARTICLE_AUTHOR_FAILURE_TTL;
    if (cached && Date.now() - cached.timestamp < cacheTtl) return cached.author;

    let author = '';
    try {
      // Reuse the same public-host, redirect, timeout and size checks as feed fetching.
      const page = await fetchPublicPage(cacheKey, 6000);
      if (page.ok && (!page.contentType || /(?:text\/html|application\/xhtml\+xml)/i.test(page.contentType))) {
        author = parseArticleAuthor(page.text, sourceTitle);
      }
    } catch {
      // Unreachable, blocked or paywalled: the reader keeps the publication's own credit.
    }

    if (articleAuthorCache.size >= MAX_ARTICLE_AUTHOR_CACHE_ENTRIES) {
      const oldestKey = articleAuthorCache.keys().next().value;
      if (oldestKey) articleAuthorCache.delete(oldestKey);
    }
    articleAuthorCache.set(cacheKey, { timestamp: Date.now(), author });
    return author;
  };

  // A page's copy of a story's lead picture is usually the bigger one, and the extractor keeps it as
  // a figure. The lead takes that copy and the body stops repeating it, so the photograph is drawn
  // once, at its best — the fix for a small feed thumbnail leading a column while the same photo sat
  // sharp and duplicated below the byline.
  const foldLeadPicture = (item: any, text: string): string => {
    const folded = withBiggestLeadPicture({ bannerImage: item.bannerImage, fullText: text });
    if (folded.bannerImage) item.bannerImage = folded.bannerImage;
    return folded.fullText ?? text;
  };

  const enrichSelectedArticles = async (digest: any[]): Promise<any[]> => {
    const targets = digest
      .filter(item => item?._needsArticleFetch && typeof item.url === 'string')
      .slice(0, 6);
    let nextTarget = 0;
    const workerCount = Math.min(3, targets.length);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (nextTarget < targets.length) {
        const item = targets[nextTarget++];
        const { text: articleText, video } = await fetchArticleBody(item.url);
        // A player on the page is the item's video even when its text is no fuller than the feed's.
        if (video && !item.video) item.video = video;
        // A page that still stops at a teaser (a paywall, or a stub the publisher never expanded)
        // is no fuller than the feed's own text, so the stored body stays — and the story is marked
        // as having no article to read, which is what its card then says.
        if (!articleText || articleLooksIncomplete({ url: item.url, fullText: articleText })) {
          // A page that gave up a player instead of prose is not a dead end: the video is the
          // piece, so its card still opens something worth watching.
          item.articleUnavailable = !item.video;
          continue;
        }
        // A teaser is worth replacing only by something longer than the excerpt the feed gave;
        // a page that yields less is the same cut, reached a different way.
        if (item.teaser && articleText.length <= String(item.fullText || '').length) {
          item.articleUnavailable = !item.video;
          continue;
        }
        item.fullText = foldLeadPicture(item, articleText);
        // The page gave up the rest, so the reader no longer has to ask for it.
        item.teaser = false;
        item.articleUnavailable = false;
        const words = articleText.split(/\s+/).filter(Boolean).length;
        item.readTime = `${Math.max(2, Math.round(words / 200))} min read`;
      }
    }));

    return digest.map(item => {
      const { _needsArticleFetch, ...article } = item;
      return article;
    });
  };

  const fetchFeedWithStatus = (
    feedUrl: string,
    sourceTitle: string,
    folder: string,
    categories?: unknown,
    options: { force?: boolean } = {},
  ): Promise<{ items: any[]; error?: string }> =>
    feedFetcher.fetchFeed(feedUrl, sourceTitle, folder, categories, options);

  const fetchFeedArticles = async (feedUrl: string, sourceTitle: string, folder: string, categories?: unknown): Promise<any[]> =>
    (await fetchFeedWithStatus(feedUrl, sourceTitle, folder, categories)).items;

  interface SourceDescriptionCacheEntry {
    timestamp: number;
    description: string;
    error?: string;
  }
  const sourceDescriptionCache = new Map<string, SourceDescriptionCacheEntry>();
  const SOURCE_DESCRIPTION_CACHE_TTL = 12 * 60 * 60 * 1000;
  const SOURCE_DESCRIPTION_FAILURE_TTL = 5 * 60 * 1000;

  const fetchSourceDescription = async (feedUrl: string): Promise<{ description: string; error?: string }> => {
    const cached = sourceDescriptionCache.get(feedUrl);
    const cacheTtl = cached?.error ? SOURCE_DESCRIPTION_FAILURE_TTL : SOURCE_DESCRIPTION_CACHE_TTL;
    if (cached && Date.now() - cached.timestamp < cacheTtl) {
      return { description: cached.description, error: cached.error };
    }

    let description = '';
    let error: string | undefined;
    try {
      usageDelta({ feedFetches: 1 });
      const feedPage = await fetchPublicPage(feedUrl, 6000, MAX_FEED_BYTES);
      if (!feedPage.ok || !feedPage.text) throw new Error(`Feed responded with ${feedPage.status || 'no content'}`);
      description = parseFeedChannelDescription(feedPage.text);

      const siteUrl = parseFeedSiteUrl(feedPage.text, feedUrl);
      if (!description && siteUrl) {
        const sitePage = await fetchPublicPage(siteUrl, 4500);
        if (sitePage?.ok && (!sitePage.contentType || /(?:text\/html|application\/xhtml\+xml)/i.test(sitePage.contentType))) {
          description = parseSitePageDescription(sitePage.text);
        }
      }
      // Neither the feed nor the site names the publication: fall back to the directory's
      // own one-liner for a known publication before giving up.
      if (!description && siteUrl) description = directorySummaryForSiteUrl(siteUrl);
    } catch (err: any) {
      error = err?.message || 'Site description could not be loaded';
    }

    if (sourceDescriptionCache.size >= 500) {
      const oldestKey = sourceDescriptionCache.keys().next().value;
      if (oldestKey) sourceDescriptionCache.delete(oldestKey);
    }
    sourceDescriptionCache.set(feedUrl, { timestamp: Date.now(), description, error });
    return { description, error };
  };

  app.post('/api/source-descriptions', rateLimit('source-descriptions', 18), requestBudget('Loading source descriptions', 55_000), async (req, res) => {
    const body = parseSourceDescriptionsBody(req.body);
    if (!body) {
      res.status(400).json({ error: 'A sources array is required' });
      return;
    }

    const requested = body.sources;
    const results: Array<{ id: string; description: string; error?: string }> = Array(requested.length);
    let nextIndex = 0;
    const workerCount = Math.min(6, requested.length);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (nextIndex < requested.length) {
        const index = nextIndex++;
        const { id, feedUrl } = requested[index];
        if (!id || !feedUrl) {
          results[index] = { id, description: '', error: 'A valid source ID and feed URL are required' };
          continue;
        }
        const metadata = await fetchSourceDescription(feedUrl);
        results[index] = { id, ...metadata };
      }
    }));

    res.json({ sources: results });
  });

  // Curate daily digest from live feeds using configured provider adapters or deterministic ranking
  app.post('/api/curate', rateLimit('curate', 30), requestBudget('Building the digest', 100_000), async (req, res) => {
    try {
      const body = parseCurateBody(req.body);
      const { sources: clientSources, signals, readingStats, serendipityDial, itemCount, feedback: feedbackExamples } = body;
      // A reader's own key wins. When they asked for a provider and brought no key, the deployment's
      // edition key stands in, with the provider, address and model that key belongs to.
      const selection = providerSelection(
        { provider: body.provider, apiKey: body.apiKey, baseUrl: body.baseUrl, model: body.model },
        serverKeys.edition,
      );
      const requestedProvider = selection.provider;
      const provider = requestedProvider === 'openai' ? 'openai-compatible' : requestedProvider;
      const clientApiKey = selection.apiKey;
      const clientBaseUrl = selection.baseUrl;
      const clientModel = selection.model;
      const embeddingProvider = body.embeddingProvider;
      // Matching falls back the same way, on the deployment's matching key.
      const embeddingConfig = providerSelection(
        {
          provider: embeddingProvider,
          apiKey: body.embeddingApiKey || (embeddingProvider === provider ? clientApiKey : ''),
          baseUrl: body.embeddingBaseUrl || (embeddingProvider === provider ? clientBaseUrl : ''),
          model: body.embeddingModel,
        },
        serverKeys.matching,
      );

      // An AI build was asked for only when a provider was chosen and given a key. Whether the
      // pass could run also depends on the pool, which is checked where it runs.
      const aiCurationConfigured = provider === 'openai-compatible'
        ? Boolean(clientApiKey.trim() && clientBaseUrl && clientModel)
        : provider === 'anthropic'
          ? Boolean(clientApiKey.trim())
          : provider === 'gemini'
            ? Boolean(clientApiKey.trim() || ai)
            : false;
      // What the AI pass did, filled in below: an error when the provider failed or its reply could
      // not be used, and the picks that reached the edition. The report is built from these at the
      // response, so both replies tell the same story as the log.
      let aiCurationError: string | null = null;
      let aiResolvedSelections = 0;
      const aiReportFor = () => aiCurationReport({
        configured: aiCurationConfigured,
        error: aiCurationError,
        resolvedSelections: aiResolvedSelections,
      });

      const wantsFreshDigest = body.fresh;
      const seed = body.seed;

      const activeSources = clientSources.length > 0
        ? clientSources.filter(s => s.status !== 'failing')
        : DEFAULT_FEEDS;

      // 1. Fetch live articles from candidate sources in parallel.
      // A library can hold far more feeds than one run can fetch. The plan reads the day's share,
      // names the rest in the report, and turns with the date, so no feed is read for ever and none
      // is left out for good. A refresh keeps the wider shuffle it always had, so tapping it again
      // can reach a feed that today's turn did not.
      const digestNowMs = Date.now();
      const runKey = wantsFreshDigest
        ? String(seed || 'fresh')
        : new Date(digestNowMs).toISOString().slice(0, 10);
      const sourcePlan = planSourceRun(activeSources as RunSource[], {
        dayKey: runKey,
        maxPerRun: MAX_SOURCES_PER_RUN,
      });
      const runSources = sourcePlan.run;

      // A refresh means "look for what is new since last time", so it reads the networks again
      // instead of replaying the five-minute feed cache that produced the current edition.
      const feedResults = await Promise.allSettled(
        runSources.map((s: any) => fetchFeedWithStatus(s.feedUrl, s.title, s.folder, s.categories, { force: wantsFreshDigest }))
      );

      const feedFailures: Array<{ title: string; feedUrl?: string; reason: string }> = [];
      let candidatePool: any[] = [];
      runSources.forEach((source: any, index: number) => {
        const result = feedResults[index];
        if (!result || result.status === 'rejected') {
          feedFailures.push({ title: source.title || 'Source', feedUrl: source.feedUrl, reason: 'Request failed' });
          return;
        }
        if (result.value.error) {
          feedFailures.push({ title: source.title || 'Source', feedUrl: source.feedUrl, reason: result.value.error });
        }
        candidatePool.push(...result.value.items);
      });

      // Today's edition draws only on the last day of publishing. The Feeds tab keeps the whole
      // stream, so nothing older is lost — it simply cannot fill a slot in today's list.
      const dropStaleFromDigest = (pool: any[]) => pool.filter(item => withinDigestWindow(item, digestNowMs));
      candidatePool = dropStaleFromDigest(candidatePool);

      // A sparse pool stays sparse. Topping it up from the starter library put stories from
      // publications the reader never subscribed to into their edition, which reads as a library
      // that ignored them rather than a quiet day. The starter list still answers the one case it
      // belongs to: a browser that has no sources at all (see activeSources above).

      // Deduplicate candidates by url or title
      const seenKeys = new Set<string>();
      candidatePool = candidatePool.filter(item => {
        if (!item || !item.title) return false;
        const key = item.url || item.id || item.title;
        if (seenKeys.has(key)) return false;
        seenKeys.add(key);
        return true;
      });

      // How many different publications put something inside the digest window. This is the one
      // number that separates a thin day from a short edition: feeds that answered but had
      // nothing to say are counted as read, not as news.
      const feedsWithNews = new Set(
        candidatePool.map((item: any) => String(item.source || '').trim().toLowerCase()).filter(Boolean)
      ).size;

      // The body parser has already turned these into string lists and nothing else.
      const { moreTopics, lessTopics, moreIds, lessIds } = signals;
      // Declared interests are matched by the ranking engine (`matchesInterest`), which keeps
      // whole words for spaced scripts and substrings for the ones written without spaces. A
      // second copy here drifted: it stripped non-Latin letters, so those chips matched nothing.

      // Older votes carry ids but no stored excerpt. Recover the article text from the live
      // pool so the semantic engine has examples to learn from straight away.
      if (feedbackExamples.length < 40 && (moreIds.length > 0 || lessIds.length > 0)) {
        const poolById = new Map<string, any>(candidatePool.map(item => [item.id, item]));
        const knownFeedbackIds = new Set(feedbackExamples.map(entry => entry.id));
        const recover = (ids: string[], vote: 'like' | 'dislike') => {
          ids.forEach(id => {
            if (feedbackExamples.length >= 40 || knownFeedbackIds.has(id)) return;
            const item = poolById.get(id);
            if (!item || !item.title) return;
            knownFeedbackIds.add(id);
            feedbackExamples.push({
              id,
              vote,
              title: String(item.title).slice(0, 300),
              text: `${item.summary || ''}\n${item.fullText || ''}`.trim().slice(0, 3000),
              timestamp: Date.now(),
              source: item.source,
              folder: item.folder,
            });
          });
        };
        recover(moreIds, 'like');
        recover(lessIds, 'dislike');
      }

      // The count the app shows names the reader's own votes, so it is taken before the
      // implicit likes below join the examples the engine learns from.
      const explicitVoteCount = feedbackExamples.length;
      // A finished article is the strongest vote there is, so finished reads become implicit
      // likes: the engine learns their shape even when the reader never thumbed anything. They
      // share the example budget, never double up an explicit vote, and count from when they
      // were read.
      // Finished reads are likes with a different origin: the evidence sheet says "read to the
      // end" for these and "upvoted" for a thumb, so their ids are kept apart before they join
      // the pool the engine learns from.
      const finishedReadIds = new Set<string>();
      if (feedbackExamples.length < 40) {
        const readingPoolById = new Map<string, any>(candidatePool.map(item => [item.id, item]));
        const knownVoteIds = new Set(feedbackExamples.map(entry => entry.id));
        const finishedVotes = finishedLikeVotes(
          body.readingStats,
          readingPoolById,
          knownVoteIds,
          40 - feedbackExamples.length,
          digestNowMs,
        );
        finishedVotes.forEach(vote => finishedReadIds.add(vote.id));
        feedbackExamples.push(...finishedVotes);
      }

      // Downvoted articles are dropped outright. Interest-level "less" chips only down-weight
      // further below, because one broad chip must not be able to empty the digest.
      candidatePool = candidatePool.filter(item => !lessIds.includes(item.id));

      // Freshness: what the browser already showed, so a refresh never repeats itself.
      const recentlyShown = body.recentlyShown;
      const previousDigestIds = new Set<string>(body.previousDigestIds);
      // Saved, opened, voted and hidden pieces are already dealt with; a refresh must not hand
      // them back. The browser knows which ones those are, so it sends their ids.
      const actionedIds = new Set<string>(body.actionedIds);
      // Records written before per-story ids named a whole publication. They match no candidate
      // id, so they travel on their own and are compared against each story's legacy id.
      const legacyIds = new Set<string>(body.legacyIds);
      const shownIds = new Set(recentlyShown.map(entry => entry.id));
      const exposurePenalty = buildExposurePenalty(recentlyShown);

      // A refresh builds a genuinely new edition: actioned pieces never come back, and pieces
      // this browser already showed are skipped. If that leaves nothing, the honest answer is
      // an empty edition — never the same stories shuffled into a fresh-looking list. An
      // ordinary build may keep the cards on screen, but it still never reaches back to a story
      // the reader dealt with or saw in an earlier edition.
      const exclusions = {
        previousDigestIds: [...previousDigestIds],
        shownIds: [...shownIds],
        actionedIds: [...actionedIds],
      };
      candidatePool = wantsFreshDigest
        ? freshCandidates(candidatePool, exclusions)
        : rebuildCandidates(candidatePool, exclusions);

      if (legacyIds.size > 0) {
        candidatePool = candidatePool.filter(item => {
          const legacy = legacyStoryIdFor(String(item.url || ''), String(item.title || ''));
          return !legacy || !legacyIds.has(legacy);
        });
      }

      // Provider-free semantic ranking: votes change the digest even with no API key. The evidence
      // behind each score — which liked or disliked piece it matched — comes from the same pass,
      // so showing the reader why costs no extra comparison.
      const semanticMatches = localSemanticMatches(feedbackExamples, candidatePool, digestNowMs);
      const localScores = localSemanticScores(feedbackExamples, candidatePool, digestNowMs, semanticMatches);
      const semanticScores = new Map<string, number>(localScores);

      // Optional provider embeddings sharpen those scores; they never silently replace them. The
      // pool is in feed order, so the 80 the provider scores are the top of the built-in ranking,
      // not the first feeds read: the rest keep their built-in score.
      let providerSemanticMatches = 0;
      const semanticItems = providerCandidates(candidatePool, {
        seed,
        semanticScores: localScores,
        moreIds,
        moreTopics,
        lessTopics,
        readingStats,
        exposurePenalty,
        nowMs: digestNowMs,
      }, 80);
      const providerScoresById = new Map<string, number>();
      // Why the built-in matching stood in when a matching service was chosen, so Settings can
      // say it instead of leaving the reader to guess. Null when the service did the matching.
      let matchingFallbackReason: string | null = null;
      if (embeddingConfig.provider !== 'none' && feedbackExamples.length === 0) {
        matchingFallbackReason = 'No votes or finished reads yet, so there is nothing to compare new stories with.';
      } else if (embeddingConfig.provider !== 'none' && semanticItems.length === 0) {
        matchingFallbackReason = 'No stories were left in the pool to compare.';
      } else if (embeddingConfig.provider !== 'none') {
        try {
          const feedbackTexts = feedbackExamples.map(entry => composeVoteText(entry));
          const candidateTexts = semanticItems.map(item => composeSemanticText(item));
          const vectors = await embedSemanticTexts([...feedbackTexts, ...candidateTexts], embeddingConfig);
          const feedbackVectors = vectors.slice(0, feedbackExamples.length);
          const candidateVectors = vectors.slice(feedbackExamples.length);
          const providerScores = denseFeedbackScores(feedbackExamples, feedbackVectors, candidateVectors, digestNowMs);

          candidateVectors.forEach((vector, index) => {
            if (!vector) return;
            const providerScore = providerScores[index] || 0;
            const itemId = semanticItems[index]?.id;
            if (!itemId) return;
            const localScore = localScores.get(itemId) || 0;
            providerScoresById.set(itemId, providerScore);
            semanticScores.set(itemId, blendSemanticScores(providerScore, localScore));
            providerSemanticMatches += 1;
          });
        } catch (err: any) {
          matchingFallbackReason = `The matching service did not answer: ${String(err?.message || err).replace(/\s+/g, ' ').trim().slice(0, 200)}`;
          console.warn('[Curator] Provider embeddings unavailable, continuing with the built-in semantic engine:', err?.message || err);
        }
        if (!matchingFallbackReason && providerSemanticMatches === 0) {
          matchingFallbackReason = 'The matching service returned no usable matches.';
        }
      }

      const { scored: scoredPool, deprioritizedIds } = scoreCandidates(candidatePool, {
        seed,
        semanticScores,
        moreIds,
        moreTopics,
        lessTopics,
        readingStats,
        exposurePenalty,
      });

      // The evidence behind one card: the numbers the engine scored with, the pieces they came
      // from, and what the feed's own text did to the match. Built once per candidate and carried
      // with the card, so the reader can open it when a pick is questioned.
      const whyDetailFor = (entry: any): WhyDetail | undefined => {
        const id = String(entry?.id || '');
        if (!id) return undefined;
        const match = semanticMatches.get(id);
        const interest = String(entry._interest || '');
        const liked = moreIds.includes(id);
        // A card nothing explains yet — no vote compared with it, no topic matched — has no
        // evidence to show. Its note already says it is new, and that is the whole story.
        if (!match?.matched && !match?.avoided && !interest && !liked) return undefined;

        const whyMatch = (candidate?: SemanticMatch): WhyMatch | undefined => candidate ? {
          title: candidate.title,
          source: candidate.source,
          similarity: candidate.similarity,
          atMs: digestNowMs - candidate.ageMs,
          via: finishedReadIds.has(candidate.id) ? 'finished' : 'vote',
        } : undefined;

        const blended = semanticScores.get(id);
        const local = localScores.get(id);
        const provider = providerScoresById.get(id);
        const share = substanceShare(entry);
        return {
          similarity: typeof blended === 'number' && Number.isFinite(blended) ? blended : 0,
          score: Number(entry._semantic) || 0,
          local: typeof local === 'number' ? local : undefined,
          provider: typeof provider === 'number' ? provider : undefined,
          matched: whyMatch(match?.matched),
          avoided: whyMatch(match?.avoided),
          substance: share,
          discount: 1 - substanceFactor(share),
          interest: interest || undefined,
          liked,
          publishedAtMs: Number(entry.publishedAtMs) > 0 ? Number(entry.publishedAtMs) : undefined,
        };
      };

      // Assign a distinct editorial reason per card, in final ranked order. The reason travels with
      // the kind it was built from, so the front page can show the notes that say something its
      // own cards do not already print.
      // The note's bands are cut from the edition's own best match, so the strongest score in the
      // pool is measured once, before the cards are explained.
      const editionBestScore = scoredPool.reduce(
        (best: number, entry: any) => Math.max(best, Number(entry._semantic) || 0),
        0,
      );
      scoredPool.forEach((entry: any, index: number) => {
        const reason = whyReason(entry, index, {
          liked: moreIds.includes(entry.id),
          interest: String(entry._interest || ''),
          semanticScore: Number(entry._semantic) || 0,
          editionBestScore,
        });
        entry.why = reason.text;
        entry.whyKind = reason.kind;
        entry.whyDetail = whyDetailFor(entry);
      });

      let rankedItems = scoredPool.map(({ _score, _semantic, _interest, _less, ...rest }: any) => rest);

      // A story whose feed carried no text can only earn a place in the edition if its page can be
      // read: a paid post would otherwise take a slot behind a card with nothing in it. The stub
      // candidates near the top of the ranking are read here, before a slot is spent on them, and
      // the ones with nothing behind the summary are dropped from the pool. The reads land in the
      // same 24-hour cache the digest's own enrichment uses, so nothing is fetched twice.
      const stubCandidates = rankedItems.filter((item: any) => item.stub && item.url).slice(0, 8);
      if (stubCandidates.length > 0) {
        let nextStub = 0;
        await Promise.all(Array.from({ length: Math.min(3, stubCandidates.length) }, async () => {
          while (nextStub < stubCandidates.length) {
            const item = stubCandidates[nextStub++];
            const { text, video } = await fetchArticleBody(item.url);
            if (video && !item.video) item.video = video;
            // The extractor only returns a body it could find and that is not a paywall's face,
            // so anything it returns is readable; nothing means the page gave nothing.
            if (!text) {
              // A page with no article but a playable video is the video, so the piece keeps
              // its place in the edition rather than being dropped for having no prose.
              item.articleUnavailable = !item.video;
              continue;
            }
            item.fullText = foldLeadPicture(item, text);
            item.teaser = false;
            item.articleUnavailable = false;
            const words = text.split(/\s+/).filter(Boolean).length;
            item.readTime = `${Math.max(2, Math.round(words / 200))} min read`;
          }
        }));
        rankedItems = rankedItems.filter(keepsEditionPlace);
      }

      const distinctSources = new Set(
        rankedItems.map(item => item.source).filter((value): value is string => Boolean(value))
      ).size;
      const maxPerSource = maxPerSourceFor(itemCount, distinctSources);

      const semanticSummary = {
        feedbackExamples: explicitVoteCount,
        providerVectors: providerSemanticMatches,
        deprioritized: deprioritizedIds.size,
        localEngine: true,
        matchingBy: embeddingConfig.provider === 'none' || providerSemanticMatches === 0
          ? 'built-in' as const
          : 'provider' as const,
        matchingReason: matchingFallbackReason,
      };

      const feedReport = {
        attempted: runSources.length,
        // A feed counted as read answered this run, whether or not it had anything to publish.
        // The page needs both numbers to say a day was thin instead of inferring it from a short
        // edition (a small library is short every day, and that is not a quiet day).
        feedsRead: runSources.length - feedFailures.length,
        feedsWithNews,
        // The library the run drew on and the feeds it left for another day, so the page can say
        // "14 of your 40" instead of implying the whole library was read.
        sourcesInLibrary: clientSources.length > 0 ? clientSources.length : activeSources.length,
        skippedCount: sourcePlan.skipped.length,
        // The list is capped for the wire; failedCount carries the real number so the
        // "N of M feeds" line never under-reports a wide outage.
        failed: feedFailures.slice(0, 12),
        failedCount: feedFailures.length,
      };

      // 2. Curate using AI if requested and candidate pool is ready
      if (provider !== 'deterministic' && candidatePool.length >= 4) {
        // The engine's own order fills half the list; the rest is a spread down the pool, so the
        // model can choose a story the local ranking put well below the top.
        const candidatesForAi = modelCandidates(scoredPool)
          .map(({ item, idx }) => modelCandidateFor(item, idx, moreIds));

        const prompt = buildCurationPrompt({
          itemCount,
          serendipityDial,
          moreTopics,
          lessTopics,
          moreIds,
          lessIds,
          candidates: candidatesForAi,
        });

        let aiSelections: Array<{ idx: number; why: string; isOutOfBubble: boolean }> | null = null;

        if (provider === 'openai-compatible' && clientApiKey.trim() && clientBaseUrl && clientModel) {
          try {
            const parsed = await callOpenAICompatible({
              apiKey: clientApiKey.trim(),
              baseUrl: clientBaseUrl,
              model: clientModel,
            }, prompt);
            const list = Array.isArray(parsed) ? parsed : (parsed?.items || parsed?.selections || parsed?.digest);
            if (Array.isArray(list) && list.length > 0) aiSelections = list;
            else console.warn(curationFallbackLog({ stage: 'no-list', provider: 'openai-compatible' }));
          } catch (e: any) {
            aiCurationError = String(e?.message || e);
            console.warn('[Curator] OpenAI-compatible curation failed, falling back:', e.message);
          }
        } else if (provider === 'anthropic' && clientApiKey.trim()) {
          try {
            const parsed = await callAnthropic(clientApiKey.trim(), prompt, clientModel || 'claude-3-5-sonnet-20241022');
            const list = Array.isArray(parsed) ? parsed : (parsed?.items || parsed?.selections || parsed?.digest);
            if (Array.isArray(list) && list.length > 0) aiSelections = list;
            else console.warn(curationFallbackLog({ stage: 'no-list', provider: 'anthropic' }));
          } catch (e: any) {
            aiCurationError = String(e?.message || e);
            console.warn('[Curator] Anthropic curation failed, falling back:', e.message);
          }
        } else if (provider === 'gemini') {
          const activeAi = clientApiKey.trim()
            ? new GoogleGenAI({ apiKey: clientApiKey.trim(), httpOptions: { headers: { 'User-Agent': 'the-news-curator' } } })
            : ai;

          if (activeAi) {
            try {
              const geminiModel = clientModel || 'gemini-2.5-flash';
              const response = await activeAi.models.generateContent({
                model: geminiModel,
                contents: prompt,
                config: geminiJsonConfig(geminiModel) as any,
              });
              recordGeminiUsage(response);
              if (!response.text) throw new Error(emptyGeminiReason(response));
              const parsed = parseModelJson(response.text);
              const list = Array.isArray(parsed) ? parsed : (parsed?.items || parsed?.selections || parsed?.digest);
              if (Array.isArray(list) && list.length > 0) aiSelections = list;
              else console.warn(curationFallbackLog({ stage: 'no-list', provider: 'gemini' }));
            } catch (err: any) {
              aiCurationError = String(err?.message || err);
              console.warn('[Curator] Gemini curation failed:', err.message);
            }
          }
        }

        if (aiSelections && aiSelections.length > 0) {
          const chosenArticles: any[] = [];
          const usedIdx = new Set<number>();
          for (const sel of aiSelections) {
            const idx = Number(sel?.idx);
            const entry = scoredPool[idx];
            if (!entry || usedIdx.has(idx)) continue;
            usedIdx.add(idx);
            const { _score, _semantic, ...rest } = entry;
            // A card holds one short sentence, whatever the model sent.
            const modelNote = readModelNote(sel.why);
            chosenArticles.push({
              ...rest,
              why: modelNote || rest.why,
              // A note the model wrote is its own reason for the pick, not one of the engine's bands.
              whyKind: modelNote ? 'model' : rest.whyKind,
              isOutOfBubble: Boolean(sel.isOutOfBubble)
            });
          }

          const aiDigest = selectDiverse(rankedItems, itemCount, maxPerSource, chosenArticles);
          const requiredSelections = Math.min(itemCount, Math.max(1, candidatePool.length));
          if (chosenArticles.length === 0) {
            // A reply whose picks named no story in the pool built nothing; the edition below is
            // the built-in one and says so.
            aiCurationError = aiCurationError || 'The provider’s reply named no story the edition could use.';
            console.warn(curationFallbackLog({ stage: 'no-useful-story', provider }));
          } else if (aiDigest.length >= requiredSelections) {
            // The AI flag is set only here, where picks from the provider are in the edition.
            aiResolvedSelections = chosenArticles.length;
            const readableDigest = await buildReadableDigest(
              aiDigest,
              rankedItems,
              itemCount,
              maxPerSource,
              enrichSelectedArticles,
            );
            return res.json({
              digest: readableDigest,
              generatedByAI: true,
              semanticSummary: { ...semanticSummary, ...aiReportFor() },
              feedReport,
            });
          } else {
            aiCurationError = aiCurationError || 'The provider’s picks did not fill the edition.';
            console.warn(curationFallbackLog({
              stage: 'too-few-picks', provider, picked: chosenArticles.length, needed: requiredSelections,
            }));
          }
        }
      } else if (provider !== 'deterministic') {
        console.warn(curationFallbackLog({ stage: 'pool-too-small', provider, pool: candidatePool.length }));
      }

      const digest = buildDeterministicDigest(rankedItems, {
        itemCount,
        serendipityDial,
        maxPerSource,
        likedFeedback: feedbackExamples,
      });
      const readableDigest = await buildReadableDigest(
        digest,
        rankedItems,
        itemCount,
        maxPerSource,
        enrichSelectedArticles,
      );

      res.json({
        digest: readableDigest,
        generatedByAI: false,
        semanticSummary: { ...semanticSummary, ...aiReportFor() },
        feedReport,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to generate digest' });
    }
  });

  // The desk reads the fixed slate plus the reader's feeds and returns a coverage map. Leads, access
  // and gaps come from the feeds; the configured provider then labels framing, voice and "why it
  // matters". Without a usable provider the desk stays coverage-only rather than failing the build.
  app.post('/api/desk/build', rateLimit('desk-build', 12), requestBudget('Building the desk', 90_000), async (req, res) => {
    try {
      const body = parseDeskBuildBody(req.body);
      const slate = DESK_SLATE.map(source => ({ ...source, status: 'active' as const }));
      const clientSources = body.sources.filter(source => source.status !== 'failing');
      const requested = dedupeSources([...slate, ...clientSources]);
      const skipped = Math.max(0, requested.length - MAX_DESK_SOURCES);
      const sources = requested.slice(0, MAX_DESK_SOURCES);

      const results = await settleWithConcurrency(
        sources,
        DESK_READ_CONCURRENCY,
        source => fetchFeedWithStatus(source.feedUrl, source.title, source.folder, source.categories, { force: body.fresh }),
      );

      const items: any[] = [];
      const statuses: DeskFeedStatus[] = sources.map((source, index) => {
        const result = results[index];
        if (result.status === 'rejected') {
          return {
            id: source.id,
            title: source.title,
            feedUrl: source.feedUrl,
            ok: false,
            itemCount: 0,
            error: result.reason?.message || 'Feed request failed',
          };
        }
        const value = result.value;
        const ok = Array.isArray(value.items) && value.items.length > 0;
        if (ok) items.push(...value.items);
        return {
          id: source.id,
          title: source.title,
          feedUrl: source.feedUrl,
          ok,
          itemCount: ok ? value.items.length : 0,
          error: ok ? undefined : (value.error || 'This feed returned no articles.'),
        };
      });

      const built = buildDeskEdition({
        items,
        slate: DESK_SLATE,
        statuses,
        skipped,
        now: Date.now(),
        windowHours: 24,
        storyCount: 6,
      });

      const analysis = await analyzeDeskEdition(
        built.edition,
        items,
        // A reader's own key wins, and the deployment's edition key stands in when they asked for
        // a provider and brought none.
        providerSelection(
          { provider: body.provider, apiKey: body.apiKey, baseUrl: body.baseUrl, model: body.model },
          serverKeys.edition,
        ),
        ai,
      );
      const edition: DeskEdition = {
        ...analysis.edition,
        warnings: [...built.edition.warnings, ...analysis.warnings],
      };
      edition.meta.warningCount = edition.warnings.length;
      edition.meta.analysisStatus = analysis.status;
      if (analysis.reason) edition.meta.analysisReason = analysis.reason;

      res.json({
        success: true,
        edition,
        meta: { ...built.meta, analysis: edition.meta.analysis },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to build the desk' });
    }
  });

  // Calibration pool for the setup wizard: a spread of recent articles to vote on
  app.post('/api/calibrate', rateLimit('calibrate', 12), async (req, res) => {
    try {
      const { sources: clientSources, excludeIds } = req.body;
      const activeSources = Array.isArray(clientSources) && clientSources.length > 0
        ? clientSources.filter((s: any) => s.status !== 'failing')
        : DEFAULT_FEEDS;

      const seed = String(Date.now());
      const ordered = activeSources.length > 14
        ? [...activeSources].sort((a: any, b: any) =>
            stableJitter(seed, String(a.feedUrl || a.id || '')) -
            stableJitter(seed, String(b.feedUrl || b.id || ''))
          )
        : activeSources;

      const feedResults = await Promise.allSettled(
        ordered.slice(0, 14).map((s: any) => fetchFeedArticles(s.feedUrl, s.title, s.folder, s.categories))
      );

      const excluded = new Set<string>(
        Array.isArray(excludeIds) ? excludeIds.filter((id: any) => typeof id === 'string') : []
      );

      let pool: any[] = [];
      for (const result of feedResults) {
        if (result.status === 'fulfilled' && Array.isArray(result.value)) {
          pool.push(...result.value);
        }
      }

      const seen = new Set<string>();
      pool = pool
        .filter(item => {
          if (!item || !item.id || !item.title) return false;
          if (excluded.has(item.id) || seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        })
        .sort((a, b) => {
          const left = Number(a.publishedAtMs);
          const right = Number(b.publishedAtMs);
          return (Number.isFinite(right) ? right : 0) - (Number.isFinite(left) ? left : 0);
        });

      const perSource = new Map<string, number>();
      const candidates: any[] = [];
      for (const item of pool) {
        if (candidates.length >= 12) break;
        const key = item.source || 'Unknown';
        const used = perSource.get(key) || 0;
        if (used >= 2) continue;
        perSource.set(key, used + 1);
        candidates.push({
          id: item.id,
          title: item.title,
          source: item.source,
          sourceDescription: item.sourceDescription,
          folder: item.folder,
          categories: item.categories,
          summary: item.summary,
          readTime: item.readTime,
          url: item.url,
          fullText: String(item.fullText || '').slice(0, 1500),
          publishedAt: item.publishedAt,
          bannerImage: item.bannerImage,
          isOutOfBubble: false,
          why: 'Calibration sample',
        });
      }

      if (candidates.length === 0) {
        return res.status(404).json({ error: 'No live articles were available to calibrate with.' });
      }

      res.json({ candidates });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Could not build a calibration list' });
    }
  });

  // Comprehensive multi-source live feed stream endpoint
  // Adding a source now proves the URL serves a feed before the reader is told it worked. An
  // imported file is held to the same proof, so a subscription that was never read cannot land.
  app.post('/api/check-feed', rateLimit('check-feed', 30), async (req, res) => {
    const { feedUrl } = parseCheckFeedBody(req.body);
    if (!feedUrl) {
      res.status(400).json({ ok: false, error: 'No feed URL given' });
      return;
    }
    try {
      res.json({ feedUrl, ...(await readFeedForImport(feedUrl)) });
    } catch (error: any) {
      res.status(200).json({ ok: false, error: error?.message || 'That address could not be read' });
    }
  });

  // Folder suggestion for the manual add-source flow. It reuses the same directory signals
  // as source discovery: a known publication host wins, otherwise the title and host tokens
  // are scored against directory topics, titles and folders. The client prefers an exact
  // library host match first (OPML imports included), so this stays directory-only.
  // A title with one meaningful word is left alone: it names no subject, so only the
  // directory's own publication may answer for it.
  app.post('/api/suggest-folder', rateLimit('suggest-folder', 60), async (req, res) => {
    const { title, feedUrl } = parseSuggestFolderBody(req.body);
    if (!feedUrl && !title) {
      res.status(400).json({ error: 'A feed URL or title is required' });
      return;
    }
    const hostOf = (value: string): string => {
      try {
        return new URL(value).hostname.replace(/^www\./, '').toLowerCase();
      } catch {
        return '';
      }
    };
    const host = hostOf(feedUrl);
    if (host) {
      const known = discoveryDirectory.find(entry => hostOf(entry.siteUrl) === host);
      if (known) {
        res.json({ folder: known.folder, reason: 'known-publication', summary: known.summary });
        return;
      }
    }
    const hostWords = host ? host.split(/[^a-z0-9]+/).filter(token => token.length >= 2 && token !== 'com' && token !== 'org' && token !== 'net') : [];
    // Two words, at least, before a folder is named from the title: one word sits too close to
    // every subject to mean any of them ("test" landed in Food, "world" in Global Tech), and
    // matching them whole stops "test" counting through "tested" in a summary.
    const titleTokens = discoveryQueryTokens(title);
    if (titleTokens.length >= 2) {
      const tokens = Array.from(new Set([...titleTokens, ...discoveryQueryTokens(hostWords.join(' '))]));
      const ranked = discoveryDirectory
        .map(entry => ({ entry, score: scoreDiscoveryEntry(entry, tokens, true) }))
        .filter(row => row.score > 0)
        .sort((a, b) => b.score - a.score || a.entry.folder.localeCompare(b.entry.folder));
      if (ranked.length > 0) {
        res.json({ folder: ranked[0].entry.folder, reason: 'topic-match', summary: ranked[0].entry.summary });
        return;
      }
    }
    res.json({ folder: 'General', reason: 'default' });
  });

  // A piece saved before the cleaner kept inline links has only the link's words left in its
  // stored text, so the reader can ask for the article once more and replace that copy. The
  // extractor and its 24-hour cache are the ones curation already uses, so a story fetched for
  // the digest costs nothing here.
  app.post('/api/article-text', rateLimit('article-text', 60), async (req, res) => {
    const { url: target } = parseArticleTextBody(req.body);
    res.setHeader('Cache-Control', 'no-store');
    if (!target) {
      res.status(400).json({ error: 'A url is required' });
      return;
    }
    try {
      const { text, video } = await fetchArticleBody(target);
      res.json({ text: text || '', video: video || null });
    } catch {
      res.status(200).json({ text: '', video: null });
    }
  });

  // Read aloud in a Microsoft voice. These voices are free to use and need no key, so the route
  // asks for nothing but a passage. The phone's own voice is often the compact one; this one is
  // made here instead, so every device hears the same calm reader.
  app.post('/api/speech', rateLimit('speech', 120), async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.replace(/\s+/g, ' ').trim() : '';
    const requested = typeof req.body?.voice === 'string' ? req.body.voice.trim() : '';
    const voice = EDGE_VOICES.some(entry => entry.id === requested) ? requested : '';
    const rate = clampEdgeRate(req.body?.rate, 1);

    if (!text) {
      res.status(400).json({ error: 'A passage is required.' });
      return;
    }
    if (text.length > MAX_SPEECH_CHARS) {
      res.status(400).json({ error: 'That passage is too long to speak in one go.' });
      return;
    }
    if (!voice) {
      res.status(400).json({ error: 'That voice is not one of the offered voices.' });
      return;
    }

    const tts = new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 18_000 });
    // A voice that never answers ends the reply once, whether or not the audio had started.
    const failed = () => {
      tts.close();
      if (!res.headersSent) {
        res.status(502).json({ error: 'The online voice did not answer. Please try again.' });
        return;
      }
      res.destroy();
    };
    // The reader stopped or skipped: the sentence being made is not wanted any more.
    res.on('close', () => {
      if (!res.writableEnded) tts.close();
    });

    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(text, { rate });
      audioStream.on('error', failed);
      res.setHeader('Content-Type', 'audio/mpeg');
      // The same sentence from the same voice is the same clip, so the browser may keep it.
      res.setHeader('Cache-Control', 'private, max-age=3600');
      audioStream.pipe(res);
      audioStream.on('end', () => tts.close());
    } catch {
      failed();
    }
  });

  // The saved queue is upgraded in one pass, so a piece the reader never reopens still gets its
  // citations back. Each story runs through the same extractor and cache as the single-piece
  // route; four at a time keeps a long queue inside one request without hammering publishers.
  app.post('/api/article-texts', rateLimit('article-texts', 20), requestBudget('Refreshing saved pieces', 55_000), async (req, res) => {
    const { items: requested } = parseArticleTextsBody(req.body);
    const articles: Array<{ id: string; text: string }> = [];
    let nextIndex = 0;
    const workerCount = Math.min(4, requested.length);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (nextIndex < requested.length) {
        const entry = requested[nextIndex++];
        const { id, url: target } = entry;
        if (!id || !target) continue;
        let text = '';
        try {
          text = (await fetchArticleBody(target)).text || '';
        } catch {
          // A story that cannot be read now keeps its stored body and can be retried later.
        }
        articles.push({ id, text });
      }
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ articles });
  });

  // The same batch shape as the citations pass: the Saved queue sends the pieces that carry no
  // writer, four at a time through the guarded fetch, and gets back whoever the page names.
  app.post('/api/article-authors', rateLimit('article-authors', 20), requestBudget('Finding writers', 55_000), async (req, res) => {
    const { items: requested } = parseArticleAuthorsBody(req.body);
    const articles: Array<{ id: string; author: string }> = [];
    let nextIndex = 0;
    const workerCount = Math.min(4, requested.length);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (nextIndex < requested.length) {
        const entry = requested[nextIndex++];
        const { id, url: target, source } = entry;
        if (!id || !target) continue;
        let author = '';
        try {
          author = await fetchArticleAuthor(target, source);
        } catch {
          // A page that cannot be read now keeps the publication's credit and may be retried.
        }
        articles.push({ id, author });
      }
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ articles });
  });

  // Reads up to 60 feeds per request, so it is budgeted like the other multi-fetch routes.
  app.post('/api/feed-stream', rateLimit('feed-stream', 20), requestBudget('Reading the feeds', 55_000), async (req, res) => {
    try {
      const { sourceTitle, sourceId, sources: clientSources, refreshAll, force } = parseFeedStreamBody(req.body);
      const allSources = clientSources.length > 0 ? clientSources : DEFAULT_FEEDS;

      const requestedTitle = sourceTitle;
      const wantsOneSource = Boolean(requestedTitle) && requestedTitle.toLowerCase() !== 'all';
      // A refresh means "re-read the network", so it skips the five-minute feed cache.
      const refreshingEverything = refreshAll;
      const forceNetwork = refreshingEverything || force;

      let targetFeeds: FeedSourceCandidate[] = [];
      // When one source is on screen, narrow the response to it even if every feed was re-read.
      let visibleTitles: Set<string> | null = null;

      if (wantsOneSource) {
        const queryNorm = requestedTitle.toLowerCase();
        const matched = allSources.filter((s: any) =>
          (sourceId && String(s.id || '') === String(sourceId)) ||
          String(s.id || '') === requestedTitle ||
          String(s.title || '').toLowerCase() === queryNorm ||
          String(s.title || '').toLowerCase().includes(queryNorm) ||
          queryNorm.includes(String(s.title || '').toLowerCase())
        );
        if (matched.length > 0) {
          targetFeeds = refreshingEverything ? allSources.filter((s: any) => s?.feedUrl) : matched;
          if (refreshingEverything) {
            visibleTitles = new Set(matched.map((s: any) => String(s.title || '').toLowerCase()));
          }
        } else {
          const defMatch = DEFAULT_FEEDS.filter(s =>
            s.title.toLowerCase().includes(queryNorm) || queryNorm.includes(s.title.toLowerCase())
          );
          targetFeeds = defMatch.length > 0 ? defMatch : [{ title: requestedTitle, feedUrl: '', folder: 'Custom Feed' }];
        }
      } else if (refreshingEverything) {
        // Every watched feed: including the ones marked failing and any past the 24-feed slice
        // the plain stream draws from. A refresh is meant to re-read the whole library.
        targetFeeds = allSources.filter((s: any) => s?.feedUrl);
      } else {
        targetFeeds = allSources.filter((s: any) => s.status !== 'failing').slice(0, 24);
      }

      // The caller decides how long this list is; the server decides how much it will fetch. The
      // feeds over the ceiling are reported back, so a refresh can say what it did not read
      // instead of quietly returning a shorter stream.
      const offeredFeeds = targetFeeds.length;
      targetFeeds = targetFeeds.slice(0, MAX_STREAM_FEEDS);
      const skippedFeeds = Math.max(0, offeredFeeds - targetFeeds.length);

      const results = await settleWithConcurrency(
        targetFeeds,
        STREAM_READ_CONCURRENCY,
        f => fetchFeedWithStatus(f.feedUrl, f.title, f.folder, f.categories, { force: forceNetwork }),
      );

      let articles: any[] = [];
      // One row per feed, so the client can mark exactly the sources that answered.
      const feedResults = targetFeeds.map((feed, index) => {
        const result = results[index];
        const items = result.status === 'fulfilled' && Array.isArray(result.value.items) ? result.value.items : [];
        articles.push(...items);
        const error = result.status === 'rejected'
          ? (result.reason?.message || 'Feed could not be reached')
          : result.value.error;
        const ok = items.length > 0;
        return {
          id: feed.id,
          title: feed.title,
          feedUrl: feed.feedUrl,
          ok,
          itemCount: items.length,
          error: ok ? undefined : (error || 'This feed returned no articles.'),
        };
      });

      // The starter-library fallback only belongs to the "all feeds" stream: a single source
      // with nothing to show must not be filled with other publications' articles.
      if (articles.length === 0 && !refreshingEverything && !wantsOneSource) {
        const defResults = await Promise.allSettled(
          DEFAULT_FEEDS.slice(0, 4).map(f => fetchFeedArticles(f.feedUrl, f.title, f.folder))
        );
        for (const r of defResults) {
          if (r.status === 'fulfilled' && Array.isArray(r.value)) {
            articles.push(...r.value);
          }
        }
      }

      if (visibleTitles) {
        articles = articles.filter(article => visibleTitles!.has(String(article?.source || '').toLowerCase()));
      }

      // Every subscription lands in one list, so the same story can arrive twice: two
      // subscriptions to one publication, a feed that lists an item more than once, or the
      // same feed added under two addresses. One story, one entry.
      articles = deduplicateFeedArticles(articles);

      // Feeds arrive in parallel, so the merged list would otherwise be grouped by source
      // rather than the newest-first order the stream promises.
      articles.sort((a: any, b: any) => {
        const left = Number(a?.publishedAtMs);
        const right = Number(b?.publishedAtMs);
        return (Number.isFinite(right) ? right : 0) - (Number.isFinite(left) ? left : 0);
      });

      res.json({
        success: true,
        source: requestedTitle || 'all',
        total: articles.length,
        articles,
        sources: feedResults,
        skippedFeeds,
        // The ceiling the count was measured against, so the reader is told the real one.
        feedLimit: MAX_STREAM_FEEDS,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to retrieve feed stream' });
    }
  });

  // Helper utilities for RSS discovery and HTML-to-RSS investigation
  const fetchPageWithTimeout = (targetUrl: string, timeoutMs = 4500, maxBytes: number = MAX_PAGE_BYTES) =>
    fetchPublicPage(targetUrl, timeoutMs, maxBytes);

  const detectFeedFormat = (text: string, contentType: string): 'RSS 2.0' | 'Atom' | 'JSON Feed' | null => {
    const lowerCt = contentType.toLowerCase();
    const head = text.slice(0, 2000).toLowerCase();
    if (lowerCt.includes('feed+json') || (head.includes('https://jsonfeed.org/version') && head.includes('"items"'))) {
      return 'JSON Feed';
    }
    if (head.includes('<feed') && (head.includes('http://www.w3.org/2005/atom') || head.includes('<entry'))) {
      return 'Atom';
    }
    if (head.includes('<rss') || head.includes('<rdf:rdf') || (head.includes('<channel>') && head.includes('<item>'))) {
      return 'RSS 2.0';
    }
    return null;
  };

  const extractFeedTitles = (text: string, format: 'RSS 2.0' | 'Atom' | 'JSON Feed'): string[] => {
    try {
      if (format === 'JSON Feed') {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed.items)) {
          return parsed.items
            .slice(0, 3)
            .map((it: any) => String(it.title || it.content_text || '').trim())
            .filter(Boolean);
        }
        return [];
      }
      const tag = format === 'Atom' ? 'entry' : 'item';
      const itemRegex = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
      const titles: string[] = [];
      let m: RegExpExecArray | null;
      while ((m = itemRegex.exec(text)) !== null && titles.length < 3) {
        const titleMatch = m[1].match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
        if (titleMatch?.[1]) {
          const clean = titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
          if (clean) titles.push(clean);
        }
      }
      return titles;
    } catch {
      return [];
    }
  };

  const extractHtmlArticleCandidates = (html: string, baseUrl: string): Array<{ title: string; url: string }> => {
    const results: Array<{ title: string; url: string }> = [];
    const seenUrls = new Set<string>();
    const skipPattern = /\/(login|signin|signup|register|privacy|terms|cookie|about|contact|subscribe|pricing|search|tag|category|author)\b/i;

    // Prefer links inside <article> or heading tags (<h1>-<h4>)
    const blockRegex = /<(?:article|h1|h2|h3|h4)\b[^>]*>[\s\S]*?<\/(?:article|h1|h2|h3|h4)>/gi;
    const anchorRegex = /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi;

    const collectFromHtmlChunk = (chunk: string) => {
      let aMatch: RegExpExecArray | null;
      anchorRegex.lastIndex = 0;
      while ((aMatch = anchorRegex.exec(chunk)) !== null && results.length < 10) {
        const rawHref = (aMatch[1] ?? aMatch[2] ?? '').trim();
        const rawText = aMatch[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:') || rawHref.startsWith('mailto:')) continue;
        if (rawText.length < 18 || rawText.length > 180) continue;

        try {
          const resolved = new URL(rawHref, baseUrl).toString();
          if (skipPattern.test(resolved)) continue;
          if (resolved === baseUrl || resolved === baseUrl + '/') continue;
          if (seenUrls.has(resolved)) continue;
          seenUrls.add(resolved);
          results.push({ title: rawText, url: resolved });
        } catch {
          // ignore
        }
      }
    };

    let bMatch: RegExpExecArray | null;
    while ((bMatch = blockRegex.exec(html)) !== null && results.length < 10) {
      collectFromHtmlChunk(bMatch[0]);
    }

    if (results.length < 2) {
      collectFromHtmlChunk(html);
    }

    return results;
  };

  const investigateSourceForRss = async (candidate: {
    title: string;
    siteUrl: string;
    guessedFeedUrl?: string;
    folder?: string;
    summary?: string;
  }) => {
    const baseOutput = {
      title: candidate.title,
      siteUrl: candidate.siteUrl,
      folder: candidate.folder || 'Discovered',
      summary: candidate.summary || '',
    };

    let normalizedSiteUrl = candidate.siteUrl;
    try {
      const u = new URL(normalizedSiteUrl);
      normalizedSiteUrl = u.toString();
    } catch {
      return {
        ...baseOutput,
        rssStatus: 'unavailable' as const,
        canGenerateRss: false,
        feedUrl: null as string | null,
        feedFormat: null as string | null,
        sampleTitles: [] as string[],
        investigationNote: 'Invalid website URL returned from search.',
      };
    }

    // A podcast page names its show but has no feed to offer: the platforms publish episodes,
    // not RSS. The name is enough to ask the podcast directory, and whatever feed it names is
    // probed like any other address, so a guess that is wrong cannot add a feed with no stories.
    const findPodcastFeed = async (showName: string): Promise<string | null> => {
      try {
        usageDelta({ outboundRequests: 1 });
        const searchUrl = new URL('https://itunes.apple.com/search');
        searchUrl.searchParams.set('term', showName);
        searchUrl.searchParams.set('entity', 'podcast');
        searchUrl.searchParams.set('limit', '8');
        const page = await fetchPublicPage(searchUrl.toString(), 4000);
        if (!page.ok || !page.text) return null;
        const results = JSON.parse(page.text)?.results;
        if (!Array.isArray(results)) return null;
        const match = results.find((entry: any) =>
          typeof entry?.feedUrl === 'string' &&
          entry.feedUrl &&
          samePodcastName(showName, String(entry.collectionName || entry.trackName || ''))
        );
        return match ? String(match.feedUrl) : null;
      } catch {
        return null;
      }
    };

    const probeFeedUrl = async (urlToTest: string) => {
      try {
        const res = await fetchPageWithTimeout(urlToTest, 3500, MAX_FEED_BYTES);
        if (!res.ok) return null;
        const format = detectFeedFormat(res.text, res.contentType);
        if (!format) return null;
        return {
          feedUrl: res.url,
          format,
          sampleTitles: extractFeedTitles(res.text, format),
        };
      } catch {
        return null;
      }
    };

    // 1. Probe guessedFeedUrl if provided
    if (candidate.guessedFeedUrl) {
      const direct = await probeFeedUrl(candidate.guessedFeedUrl);
      if (direct) {
        return {
          ...baseOutput,
          rssStatus: 'native' as const,
          canGenerateRss: false,
          feedUrl: direct.feedUrl,
          feedFormat: direct.format,
          sampleTitles: direct.sampleTitles,
          investigationNote: `Verified native ${direct.format} feed.`,
        };
      }
    }

    // 2. Fetch site HTML to look for <link rel="alternate"> or inspect HTML structure
    let htmlRes: Awaited<ReturnType<typeof fetchPageWithTimeout>> | null = null;
    try {
      htmlRes = await fetchPageWithTimeout(normalizedSiteUrl, 4500);
      // In case siteUrl itself IS already a feed
      const directFormat = detectFeedFormat(htmlRes.text, htmlRes.contentType);
      if (htmlRes.ok && directFormat) {
        return {
          ...baseOutput,
          rssStatus: 'native' as const,
          canGenerateRss: false,
          feedUrl: htmlRes.url,
          feedFormat: directFormat,
          sampleTitles: extractFeedTitles(htmlRes.text, directFormat),
          investigationNote: `Verified native ${directFormat} feed.`,
        };
      }
    } catch {
      htmlRes = null;
    }

    if (htmlRes && htmlRes.ok) {
      const alternateFeeds = extractAlternateFeedsFromHtml(htmlRes.text, htmlRes.url);
      for (const altUrl of alternateFeeds.slice(0, 2)) {
        const verified = await probeFeedUrl(altUrl);
        if (verified) {
          return {
            ...baseOutput,
            rssStatus: 'native' as const,
            canGenerateRss: false,
            feedUrl: verified.feedUrl,
            feedFormat: verified.format,
            sampleTitles: verified.sampleTitles,
            investigationNote: `Native ${verified.format} feed discovered in page metadata.`,
          };
        }
      }
    }

    // 3. Probe the conventional feed paths, relative to the page that actually answered. A
    // site that redirects to www. or https. keeps its feed where it landed, and a section
    // address publishes below that section (/blog/feed), which an origin-only guess missed.
    const pageUrl = htmlRes?.url || normalizedSiteUrl;
    try {
      const probeResults = await Promise.all(commonFeedPathCandidates(pageUrl).map(p => probeFeedUrl(p)));
      const foundStandard = probeResults.find(Boolean);
      if (foundStandard) {
        return {
          ...baseOutput,
          rssStatus: 'native' as const,
          canGenerateRss: false,
          feedUrl: foundStandard.feedUrl,
          feedFormat: foundStandard.format,
          sampleTitles: foundStandard.sampleTitles,
          investigationNote: `Native ${foundStandard.format} feed found at standard endpoint.`,
        };
      }
    } catch {
      // ignore
    }

    // 4. A podcast platform publishes episodes, not RSS, so the page offers no feed — but it does
    // name the show. An Apple Podcasts page carries the show's own feed address in its data, and a
    // page that names itself a series can be asked of the podcast directory by name. Either feed
    // is probed like any other address, so a wrong answer cannot add a source with no stories.
    if (htmlRes?.ok) {
      const pageDataFeed = applePodcastFeedUrl(htmlRes.text, htmlRes.url);
      const showName = pageDataFeed ? '' : (podcastSeriesName(htmlRes.text) || '');
      const podcastFeed = pageDataFeed || (showName ? await findPodcastFeed(showName) : null);
      const verified = podcastFeed ? await probeFeedUrl(podcastFeed) : null;
      if (verified) {
        return {
          ...baseOutput,
          rssStatus: 'native' as const,
          canGenerateRss: false,
          feedUrl: verified.feedUrl,
          feedFormat: verified.format,
          sampleTitles: verified.sampleTitles,
          investigationNote: showName
            ? `Native ${verified.format} feed found in the podcast directory for “${showName}”.`
            : `Native ${verified.format} feed named in the page's own podcast data.`,
        };
      }
    }

    // 5. Evaluate whether an RSS feed can be generated from the HTML page
    if (!htmlRes) {
      return {
        ...baseOutput,
        rssStatus: 'unreachable' as const,
        canGenerateRss: false,
        feedUrl: null,
        feedFormat: null,
        sampleTitles: [],
        investigationNote: 'Site timed out or could not be reached to check for RSS generation.',
      };
    }

    const bodyLower = htmlRes.text.toLowerCase();
    const isBlocked =
      htmlRes.status === 401 ||
      htmlRes.status === 403 ||
      htmlRes.status === 429 ||
      bodyLower.includes('cf-browser-verification') ||
      bodyLower.includes('attention required! | cloudflare') ||
      bodyLower.includes('just a moment...');

    if (isBlocked) {
      return {
        ...baseOutput,
        rssStatus: 'blocked' as const,
        canGenerateRss: false,
        feedUrl: null,
        feedFormat: null,
        sampleTitles: [],
        investigationNote: `No native feed found; site blocks automated HTML reading (HTTP ${htmlRes.status}), so an RSS feed cannot be generated.`,
      };
    }

    const articleCandidates = extractHtmlArticleCandidates(htmlRes.text, htmlRes.url);
    if (articleCandidates.length >= 2) {
      const generatedFeedUrl = `/api/generated-feed?url=${encodeURIComponent(htmlRes.url)}&title=${encodeURIComponent(candidate.title)}`;
      return {
        ...baseOutput,
        rssStatus: 'generatable' as const,
        canGenerateRss: true,
        feedUrl: generatedFeedUrl,
        feedFormat: 'Generated RSS 2.0',
        sampleTitles: articleCandidates.slice(0, 3).map(a => a.title),
        investigationNote: `No native RSS found, but ${articleCandidates.length} structured HTML articles are accessible — an RSS feed can be generated.`,
      };
    }

    const isSpaShell =
      (bodyLower.includes('<div id="root"></div>') || bodyLower.includes('<div id="app"></div>') || bodyLower.includes('__next_data__')) &&
      articleCandidates.length === 0;

    return {
      ...baseOutput,
      rssStatus: 'unavailable' as const,
      canGenerateRss: false,
      feedUrl: null,
      feedFormat: null,
      sampleTitles: [],
      investigationNote: isSpaShell
        ? 'No native feed found; page requires client-side JavaScript rendering, so an HTML-to-RSS feed cannot be generated.'
        : 'No native feed found and no structured article links were detected on this page.',
    };
  };

  // The Add Source form takes the address a reader has in hand, which is usually the
  // publication's page rather than its feed. Source discovery already answers exactly this
  // question — the address itself when it is a feed, the feeds the page advertises, then the
  // conventional paths — so the form asks it here instead of repeating the ladder. The feed
  // found is read once before the answer, so the form never adds an address that carries no
  // stories. A page with no feed is a plain answer, not an error: nothing is added.
  app.post('/api/resolve-feed', rateLimit('resolve-feed', 12), async (req, res) => {
    const { url } = parseResolveFeedBody(req.body);
    const requested = ensureHttpProtocol(url);
    if (!requested) {
      res.status(400).json({ ok: false, error: 'No address given' });
      return;
    }
    try {
      const investigation = await investigateSourceForRss({ title: '', siteUrl: requested });
      if (investigation.rssStatus !== 'native' || !investigation.feedUrl) {
        res.json({ ok: false, error: 'No RSS or Atom feed was found at that address' });
        return;
      }
      const proof = await readFeedForImport(investigation.feedUrl);
      if (!proof.ok) {
        res.json({ ok: false, error: proof.error || 'That feed carried no readable stories' });
        return;
      }
      res.json({ ok: true, feedUrl: investigation.feedUrl, itemCount: proof.itemCount });
    } catch (error: any) {
      res.status(200).json({ ok: false, error: error?.message || 'That address could not be read' });
    }
  });

  // Curator's own publication directory, used when no search key is available. Each entry names the
  // subjects it covers so a query can be matched against it: the old list answered every search with
  // the same five names, because a query only matched when it appeared word for word in one record.
  interface DirectoryEntry {
    title: string;
    siteUrl: string;
    folder: string;
    summary: string;
    topics: string[];
  }
  const discoveryDirectory: DirectoryEntry[] = [
    { title: 'Stratechery', siteUrl: 'https://stratechery.com', folder: 'Tech & Strategy', summary: 'Ben Thompson on the business, strategy and impact of technology.', topics: ['tech', 'strategy', 'business', 'platforms', 'semiconductors'] },
    { title: 'Marginal Revolution', siteUrl: 'https://marginalrevolution.com', folder: 'Economics', summary: 'Tyler Cowen and Alex Tabarrok on economics, growth and culture.', topics: ['economics', 'growth', 'markets', 'policy', 'books'] },
    { title: 'Dan Luu', siteUrl: 'https://danluu.com', folder: 'Engineering', summary: 'Data-heavy essays on software, hardware and engineering practice.', topics: ['engineering', 'software', 'performance', 'hardware', 'careers'] },
    { title: 'Simon Willison', siteUrl: 'https://simonwillison.net', folder: 'Software & AI', summary: 'Notes on large language models and the craft of building software with them.', topics: ['ai', 'llms', 'software', 'python', 'tools'] },
    { title: 'Ars Technica', siteUrl: 'https://arstechnica.com', folder: 'Tech & Policy', summary: 'Deep reporting on technology, science and the policies that shape them.', topics: ['tech', 'science', 'policy', 'security', 'space'] },
    { title: 'A List Apart', siteUrl: 'https://alistapart.com', folder: 'Design & Code', summary: 'Long-form essays on web design, content and the craft of the web.', topics: ['design', 'web', 'css', 'accessibility', 'writing'] },
    { title: 'Smashing Magazine', siteUrl: 'https://www.smashingmagazine.com', folder: 'Design & Code', summary: 'Practical articles on design, front-end development and user experience.', topics: ['design', 'frontend', 'ux', 'css', 'accessibility'] },
    { title: 'Aeon', siteUrl: 'https://aeon.co', folder: 'Philosophy & Culture', summary: 'Essays on philosophy, psychology, society and the sciences.', topics: ['philosophy', 'psychology', 'science', 'culture', 'essays'] },
    { title: 'Noema', siteUrl: 'https://www.noemamag.com', folder: 'Ideas', summary: 'A magazine about the transformations shaping the twenty-first century.', topics: ['ideas', 'technology', 'climate', 'philosophy', 'society'] },
    { title: 'The Point', siteUrl: 'https://thepointmag.com', folder: 'Philosophy & Culture', summary: 'Essays where philosophy meets ordinary life.', topics: ['philosophy', 'culture', 'essays', 'psychology'] },
    { title: 'The Marginalian', siteUrl: 'https://www.themarginalian.org', folder: 'Culture', summary: 'Maria Popova on literature, science and the search for meaning.', topics: ['culture', 'books', 'science', 'philosophy', 'poetry'] },
    { title: '3 Quarks Daily', siteUrl: 'https://3quarksdaily.com', folder: 'Ideas', summary: 'A daily digest of essays across science, art and philosophy.', topics: ['ideas', 'science', 'art', 'philosophy'] },
    { title: 'Rest of World', siteUrl: 'https://restofworld.org', folder: 'Global Tech', summary: 'Reporting on the impact of technology outside the Western bubble.', topics: ['global', 'tech', 'startups', 'labour', 'asia', 'africa'] },
    { title: 'Quanta Magazine', siteUrl: 'https://www.quantamagazine.org', folder: 'Science', summary: 'Mathematics, physics, biology and computer science from the research front.', topics: ['science', 'maths', 'physics', 'biology', 'research'] },
    { title: 'Nautilus', siteUrl: 'https://nautil.us', folder: 'Science & Culture', summary: 'Science writing with a literary bent.', topics: ['science', 'culture', 'nature', 'mind'] },
    { title: 'The Conversation', siteUrl: 'https://theconversation.com', folder: 'Research', summary: 'Academics writing for the public about their own research.', topics: ['research', 'science', 'academia', 'explainer', 'health'] },
    { title: 'Science-Based Medicine', siteUrl: 'https://sciencebasedmedicine.org', folder: 'Health', summary: 'Evidence and scepticism about medicine and health claims.', topics: ['health', 'medicine', 'scepticism', 'science'] },
    { title: 'Works in Progress', siteUrl: 'https://worksinprogress.co', folder: 'Policy & Progress', summary: 'Essays on progress, building things and the policy that blocks them.', topics: ['progress', 'policy', 'housing', 'energy', 'economics'] },
    { title: 'Noahpinion', siteUrl: 'https://www.noahpinion.blog', folder: 'Economics', summary: 'Noah Smith on macroeconomics, technology and political economy.', topics: ['economics', 'macro', 'technology', 'politics'] },
    { title: 'ProMarket', siteUrl: 'https://www.promarket.org', folder: 'Economics & Policy', summary: 'The Stigler Center on markets, competition and regulation.', topics: ['economics', 'competition', 'regulation', 'policy'] },
    { title: 'Global Inequality', siteUrl: 'https://glineq.blogspot.com', folder: 'Economics', summary: 'Branko Milanovic on inequality, history and political economy.', topics: ['economics', 'inequality', 'history'] },
    { title: 'Chris Blattman', siteUrl: 'https://chrisblattman.com', folder: 'Global Development', summary: 'Development, conflict and policy, read through the evidence.', topics: ['development', 'conflict', 'policy', 'africa', 'economics'] },
    { title: 'Lawfare', siteUrl: 'https://www.lawfaremedia.org', folder: 'Law & Policy', summary: 'Analysis of law, national security and the courts.', topics: ['law', 'policy', 'security', 'courts', 'government'] },
    { title: 'Tech Policy Press', siteUrl: 'https://www.techpolicy.press', folder: 'Tech Policy', summary: 'Reporting and commentary on technology policy and its consequences.', topics: ['policy', 'platforms', 'privacy', 'regulation', 'ai'] },
    { title: 'EFF Deeplinks', siteUrl: 'https://www.eff.org/deeplinks', folder: 'Privacy & Rights', summary: 'The Electronic Frontier Foundation on surveillance, privacy and digital rights.', topics: ['privacy', 'rights', 'surveillance', 'security', 'law'] },
    { title: 'ProPublica', siteUrl: 'https://www.propublica.org', folder: 'Investigations', summary: 'Investigative journalism in the public interest.', topics: ['investigation', 'politics', 'health', 'justice'] },
    { title: 'Carbon Brief', siteUrl: 'https://www.carbonbrief.org', folder: 'Climate', summary: 'Science, policy and data on climate change.', topics: ['climate', 'energy', 'environment', 'policy', 'science'] },
    { title: 'Inside Climate News', siteUrl: 'https://insideclimatenews.org', folder: 'Climate', summary: 'Investigative reporting on climate, energy and the environment.', topics: ['climate', 'investigation', 'energy', 'environment'] },
    { title: 'The Public Domain Review', siteUrl: 'https://publicdomainreview.org', folder: 'History & Art', summary: 'Curious works from the history of art, literature and ideas.', topics: ['history', 'art', 'literature', 'archive', 'books'] },
    { title: 'History Today', siteUrl: 'https://www.historytoday.com', folder: 'History', summary: 'History written for readers who want the long view.', topics: ['history', 'politics', 'culture', 'war'] },
    { title: 'Literary Hub', siteUrl: 'https://lithub.com', folder: 'Books', summary: 'News, criticism and essays about books and writers.', topics: ['books', 'literature', 'writing', 'criticism'] },
    { title: 'Public Books', siteUrl: 'https://www.publicbooks.org', folder: 'Books & Ideas', summary: 'Scholars writing about books, culture and public life.', topics: ['books', 'academia', 'culture', 'criticism'] },
    { title: 'Colossal', siteUrl: 'https://www.thisiscolossal.com', folder: 'Art & Design', summary: 'Contemporary art, craft and visual culture from around the world.', topics: ['art', 'craft', 'design', 'photography'] },
    { title: 'Strange Horizons', siteUrl: 'https://strangehorizons.com', folder: 'Fiction', summary: 'Speculative fiction, poetry and criticism.', topics: ['fiction', 'scifi', 'poetry', 'criticism'] },
    { title: 'Import AI', siteUrl: 'https://importai.substack.com', folder: 'AI', summary: "Jack Clark's weekly briefing on AI research, policy and industry.", topics: ['ai', 'research', 'policy', 'industry'] },
    { title: 'Interconnects', siteUrl: 'https://www.interconnects.ai', folder: 'AI', summary: 'Nathan Lambert on open models, training and evaluation.', topics: ['ai', 'models', 'training', 'evaluation'] },
    { title: 'Julia Evans', siteUrl: 'https://jvns.ca', folder: 'Engineering', summary: 'Zines and essays that explain how computers actually work.', topics: ['engineering', 'systems', 'networking', 'debugging'] },
    { title: 'Rachel by the Bay', siteUrl: 'https://rachelbythebay.com/w/', folder: 'Engineering', summary: 'Blunt field notes on running large systems.', topics: ['engineering', 'systems', 'operations', 'careers'] },
    { title: 'Daring Fireball', siteUrl: 'https://daringfireball.net', folder: 'Apple & Tech', summary: 'John Gruber on Apple, products and the press.', topics: ['apple', 'products', 'tech', 'media'] },
    { title: 'Farnam Street', siteUrl: 'https://fs.blog', folder: 'Thinking & Learning', summary: 'Mental models, decision-making and learning how to learn.', topics: ['thinking', 'learning', 'books', 'decision', 'productivity'] },
    { title: 'Ness Labs', siteUrl: 'https://nesslabs.com', folder: 'Mind & Productivity', summary: 'Evidence-based notes on thinking, habits and creative work.', topics: ['productivity', 'habits', 'neuroscience', 'creativity'] },
    { title: 'Smitten Kitchen', siteUrl: 'https://smittenkitchen.com', folder: 'Food', summary: 'Home cooking, tested and written up in detail.', topics: ['food', 'recipes', 'cooking', 'baking'] },
    { title: 'Serious Eats', siteUrl: 'https://www.seriouseats.com', folder: 'Food', summary: 'Food science and rigorously tested recipes.', topics: ['food', 'recipes', 'science', 'technique'] },
    { title: 'David Lebovitz', siteUrl: 'https://www.davidlebovitz.com', folder: 'Food', summary: 'A pastry chef on cooking, baking and living in Paris.', topics: ['food', 'baking', 'paris', 'recipes'] },
  ];

  // Curator's own one-liner for a known publication, used when the feed and the site carry
  // no usable blurb of their own. A missing blurb hides the line, but a broken one — Hugo's
  // title-less "Recent content on" — must never reach the page, and the parsers above
  // already report such cases as missing.
  const directorySummaryForSiteUrl = (url: string): string => {
    // Hosts, not origins: a feed that still links its site over plain http names the same
    // publication the directory lists under https.
    const hostOf = (value: string): string => {
      try {
        return new URL(value).hostname.replace(/^www\./, '').toLowerCase();
      } catch {
        return '';
      }
    };
    const host = hostOf(url);
    if (!host) return '';
    const match = discoveryDirectory.find(entry => hostOf(entry.siteUrl) === host);
    return match ? match.summary : '';
  };

  // Words too common to say what a search is about; they would match half the directory,
  // and a bare preposition names no subject either — "of" landed in Global Tech.
  const discoveryStopWords = new Set([
    'the', 'and', 'for', 'with', 'about', 'from', 'into', 'that', 'this', 'any', 'all', 'new',
    'of', 'in', 'on', 'to', 'at', 'by', 'or',
    'best', 'good', 'great', 'top', 'some', 'more', 'most', 'publications', 'publication', 'blog',
    'blogs', 'newsletter', 'newsletters', 'site', 'sites', 'writer', 'writers', 'writing', 'find',
    'independent', 'quality',
  ]);
  const discoveryQueryTokens = (query: string): string[] => Array.from(new Set(
    query.toLowerCase().split(/[^a-z0-9]+/).filter(token => token.length >= 2 && !discoveryStopWords.has(token)),
  ));
  // Two words match when they are equal or when one begins the other, so "econ" finds "economics"
  // and "psychology" finds "psychology" without a stemming library. A folder suggestion asks
  // for whole words instead: there a prefix match let "test" land in Food through a summary's
  // "tested", which the reader never wrote.
  const discoveryTokenMatches = (token: string, word: string): boolean =>
    word === token ||
    (token.length >= 4 && word.startsWith(token)) ||
    (word.length >= 4 && token.startsWith(word));
  const discoveryWholeWordMatches = (token: string, word: string): boolean => token === word;
  const scoreDiscoveryEntry = (entry: DirectoryEntry, tokens: string[], wholeWords = false): number => {
    const matches = wholeWords ? discoveryWholeWordMatches : discoveryTokenMatches;
    const titleWords = entry.title.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const folderWords = entry.folder.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const summaryWords = entry.summary.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    let score = 0;
    for (const token of tokens) {
      if (entry.topics.some(topic => matches(token, topic))) score += 3;
      if (titleWords.some(word => matches(token, word))) score += 4;
      if (folderWords.some(word => matches(token, word))) score += 2;
      if (summaryWords.some(word => matches(token, word))) score += 1;
    }
    return score;
  };

  // Google Search Grounding + RSS Feed Investigation endpoint. The budget is the slowest the
  // route may answer: a grounded Gemini call fits in seconds, but Apify's actor can spend a
  // minute starting up, and the RSS probes run after whichever search answered.
  app.post('/api/discover-sources', rateLimit('discover-sources', 6), requestBudget('Source discovery', 100_000), async (req, res) => {
    const cancellation = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) cancellation.abort();
    });

    try {
      const { query, apiKey: clientApiKey, existing } = parseDiscoverSourcesBody(req.body);
      if (!query) {
        return res.status(400).json({ error: 'Search terms are required.' });
      }

      // What the reader already follows, by host, so a search never offers the same publications
      // again: rediscovering the five feeds in the library is what made the screen feel stuck.
      const discoveryHostOf = (url: string): string => {
        try {
          return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
        } catch {
          return '';
        }
      };
      const excludedHosts = new Set<string>();
      for (const feedUrl of existing) {
        const host = discoveryHostOf(feedUrl);
        if (host) excludedHosts.add(host);
      }

      const trimmedClientKey = clientApiKey;

      // Only a caller-supplied key may spend on discovery: this route is public and every
      // grounded search bills the key it runs on. The operator's key is opt-in via
      // ALLOW_SERVER_KEY=1; without a key the curated directory answers instead.
      const discoveryAi = trimmedClientKey
        ? new GoogleGenAI({ apiKey: trimmedClientKey, httpOptions: { headers: { 'User-Agent': 'the-news-curator' } } })
        : ALLOW_SERVER_KEY
          ? ai
          : null;

      const prompt = `Use Google Search to find 5 to 6 high-quality independent publications, blogs, newsletters, or editorial websites relevant to this search topic: "${query.trim()}".

Focus on thoughtful writing and recurring publications (not social media profiles, shopping pages, or encyclopedias).

Return a JSON array (wrapped in \`\`\`json ... \`\`\`) where each object has:
- "title": publication or blog name
- "siteUrl": full homepage or section URL (https://...)
- "guessedFeedUrl": likely RSS or Atom feed URL if known, otherwise empty string ""
- "folder": short 1-2 word topic folder name (e.g. "Economics", "History", "AI & Tech")
- "summary": one concise plain-English sentence describing what the publication writes about.`;

      let rawText = '';
      let groundingChunks: Array<{ title: string; uri: string }> = [];
      let webSearchQueries: string[] = [];
      let parsedCandidates: Array<{
        title: string;
        siteUrl: string;
        guessedFeedUrl?: string;
        folder?: string;
        summary?: string;
      }> = [];
      // True when the directory knew the search but every publication it matched is already in the
      // reader's library, which needs saying: it is not the same as a search that found nothing.
      let allMatchesAlreadyFollowed = false;

      if (discoveryAi) {
        try {
          const response = await discoveryAi.models.generateContent({
            model: process.env.GEMINI_DISCOVERY_MODEL || 'gemini-2.5-flash',
            contents: prompt,
            config: {
              tools: [{ googleSearch: {} }],
              abortSignal: cancellation.signal,
            },
          });
          recordGeminiUsage(response);

          rawText = response.text || '';
          const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
          groundingChunks = (groundingMetadata?.groundingChunks || [])
            .map((c: any) => ({
              title: c?.web?.title || '',
              uri: c?.web?.uri || '',
            }))
            .filter((c: { title: string; uri: string }) => Boolean(c.uri));

          webSearchQueries = groundingMetadata?.webSearchQueries || [];

          try {
            const fencedMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
            const jsonCandidate = fencedMatch ? fencedMatch[1] : rawText;
            const arrayMatch = jsonCandidate.match(/\[[\s\S]*\]/);
            if (arrayMatch) {
              const parsed = JSON.parse(arrayMatch[0]);
              if (Array.isArray(parsed)) {
                parsedCandidates = parsed.filter(
                  (item: any) => item && typeof item.title === 'string' && typeof item.siteUrl === 'string'
                );
              }
            }
          } catch {
            // Fallback to grounding chunks if model output wasn't cleanly structured JSON
          }

          if (parsedCandidates.length === 0 && groundingChunks.length > 0) {
            const seenOrigins = new Set<string>();
            for (const chunk of groundingChunks) {
              try {
                const origin = new URL(chunk.uri).origin;
                if (seenOrigins.has(origin)) continue;
                seenOrigins.add(origin);
                parsedCandidates.push({
                  title: chunk.title || origin.replace(/^https?:\/\/(www\.)?/, ''),
                  siteUrl: chunk.uri,
                  folder: query.trim().slice(0, 24),
                  summary: 'Discovered via Google Search grounding.',
                });
                if (parsedCandidates.length >= 6) break;
              } catch {
                // ignore
              }
            }
          }
        } catch {
          if (cancellation.signal.aborted) return;
          console.warn('[Curator] Search grounding AI call unavailable, using curated directory.');
        }
      }
      if (cancellation.signal.aborted) return;

      // Which search answered, so the screen can say so: a grounded Gemini call, Apify's Google
      // Search actor, or the built-in directory.
      let discoveryVia: 'gemini' | 'apify' | 'directory' =
        discoveryAi && parsedCandidates.length > 0 ? 'gemini' : 'directory';

      // Apify's Google Search actor is the second way out to the open web. It needs no key from
      // the reader — the deployment owns the token — and it answers with the same kind of
      // candidate (a publication and a sentence about it), so the RSS investigation below is
      // unchanged. It runs only when nothing cheaper already answered, and only while the day's
      // shared allowance lasts.
      const apifyToken = (process.env.APIFY_TOKEN || '').trim();
      if (parsedCandidates.length === 0 && apifyToken && takeApifySearchAllowance()) {
        try {
          const dataset = await postProviderJson(
            apifySearchUrl(apifyToken),
            {},
            apifySearchInput(query),
            APIFY_SEARCH_TIMEOUT_MS,
            cancellation.signal,
          );
          const found = apifyCandidatesFromDataset(dataset);
          if (found.length > 0) {
            parsedCandidates = found.map(candidate => ({
              ...candidate,
              folder: query.trim().slice(0, 24),
            }));
            discoveryVia = 'apify';
          }
        } catch (err: any) {
          if (cancellation.signal.aborted) return;
          console.warn('[Curator] Apify search unavailable, using the curated directory:', err?.message || err);
        }
      }
      if (cancellation.signal.aborted) return;

      // A grounded search can name a publication the reader already follows, which would only
      // repeat what is already in the library.
      parsedCandidates = parsedCandidates.filter(candidate =>
        !excludedHosts.has(discoveryHostOf(candidate.siteUrl)) &&
        !(candidate.guessedFeedUrl && excludedHosts.has(discoveryHostOf(candidate.guessedFeedUrl))));

      // Without a search key the reader picks from Curator's own directory. The query decides which
      // publications come back — the same five names for every search is not a search — and a query
      // the directory knows nothing about answers with nothing, which the screen says plainly.
      if (parsedCandidates.length === 0) {
        const tokens = discoveryQueryTokens(query);
        const matches = discoveryDirectory
          .map(entry => ({ entry, score: scoreDiscoveryEntry(entry, tokens) }))
          .filter(row => row.score > 0)
          .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
        const fresh = matches.filter(row => !excludedHosts.has(discoveryHostOf(row.entry.siteUrl)));
        allMatchesAlreadyFollowed = matches.length > 0 && fresh.length === 0;
        parsedCandidates = fresh.slice(0, 6).map(({ entry }) => ({
          title: entry.title,
          siteUrl: entry.siteUrl,
          folder: entry.folder,
          summary: entry.summary,
        }));
      }

      // Deduplicate by origin and cap at 6 candidates for snappy parallel investigation
      const uniqueCandidates: typeof parsedCandidates = [];
      const seenDomains = new Set<string>();
      for (const cand of parsedCandidates) {
        try {
          const host = new URL(cand.siteUrl).hostname.replace(/^www\./, '').toLowerCase();
          if (seenDomains.has(host)) continue;
          seenDomains.add(host);
          uniqueCandidates.push(cand);
          if (uniqueCandidates.length >= 6) break;
        } catch {
          // skip malformed urls
        }
      }

      if (cancellation.signal.aborted) return;
      const investigated = await Promise.all(
        uniqueCandidates.map(cand => investigateSourceForRss(cand))
      );
      if (cancellation.signal.aborted) return;

      res.json({
        query: query.trim(),
        // Which search answered. `aiAssisted` stays for clients that predate `discoveryVia`:
        // anything that reached the web is not the built-in directory.
        aiAssisted: discoveryVia !== 'directory',
        discoveryVia,
        allMatchesAlreadyFollowed,
        webSearchQueries,
        groundingLinks: groundingChunks.slice(0, 8),
        results: investigated,
      });
    } catch (err: any) {
      if (cancellation.signal.aborted) return;
      console.warn('Discover sources notice:', err?.message || err);
      res.status(500).json({ error: err?.message || 'Failed to search for sources.' });
    }
  });

  // Generated HTML-to-RSS 2.0 endpoint for sites without native RSS
  // Fetches a page for anyone who asks, so it carries the same per-client budget as the other
  // one-page readers. The page fetch itself gives up after five seconds.
  app.get('/api/generated-feed', rateLimit('generated-feed', 20), requestBudget('Generating the feed', 20_000), async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '').trim();
      const feedTitle = String(req.query.title || 'Generated News Curator Feed').trim();
      if (!targetUrl) {
        return res.status(400).send('Missing url parameter');
      }

      const page = await fetchPageWithTimeout(targetUrl, 5000);
      if (!page.ok) {
        return res.status(502).send(`Upstream site returned HTTP ${page.status}`);
      }

      const articles = extractHtmlArticleCandidates(page.text, page.url);
      const escapeXml = (s: string) =>
        s
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&apos;');

      const nowRfc822 = new Date().toUTCString();
      const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(feedTitle)}</title>
    <link>${escapeXml(page.url)}</link>
    <description>Generated RSS feed extracted from ${escapeXml(page.url)}</description>
    <lastBuildDate>${nowRfc822}</lastBuildDate>
    ${articles
      .map(
        a => `<item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(a.url)}</link>
      <guid isPermaLink="true">${escapeXml(a.url)}</guid>
    </item>`
      )
      .join('\n    ')}
  </channel>
</rss>`;

      res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
      res.send(rssXml);
    } catch (err: any) {
      const status = err instanceof BlockedUrlError ? 400 : 500;
      res.status(status).send(err?.message || 'Failed to generate RSS feed');
    }
  });

  if (production) {
    // Serve the client built by `npm run build` instead of mounting the dev middleware
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  } else {
    // Vite middleware for development (HMR disabled in cloud iframe to prevent WebSocket closed errors).
    // The build tool is loaded here rather than with the rest of the imports: a container serves
    // the built bundle and never mounts Vite, so importing it eagerly kept a bundler and its
    // native compiler resident in a 512Mi container for the sake of a branch it never takes.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
      }
    });
    app.use(vite.middlewares);
  }

  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log('[Curator] Serving Curator; build identity is available at /api/version.');
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
