// A feed body can carry a playable video — an <iframe> on a video host, a <video> element, an
// item enclosure of type video — and a channel feed can carry nothing but a link to the video's
// own page. All of it used to be thrown away: the body cleaner deletes players before the reader
// sees the text, which left at best a poster frame and a stray "Watch on Aeon" line where the
// video had been. This module finds that video once, while the feed is being parsed, and keeps
// one address the reader can actually play.
//
// "Playable" is deliberately narrow. A frame is a page inside our page, so only video hosts known
// to allow it are kept — YouTube and Vimeo through their no-tracking hosts, and Brightcove, whose
// player page is built to be framed — and every other <iframe> is ignored rather than framed. A
// file has to be a format a browser plays without a plugin. Every address has to be https, because
// a plain-http video is blocked as mixed content on the page that would show it, and a player that
// silently fails is worse than no player.
//
// A third source is a page that never names its video in markup at all. Al Jazeera carries no frame
// and a <video> element with no address, and its player exists only in the page's structured data,
// where a VideoObject points at the Brightcove frame. That is read too, or such a piece would show
// the video's duration as prose and nothing to play.
//
// A fourth source is a page that will not hand the video over at all. BBC's video pages carry no
// frame and no file, and the address of the film is only ever assembled by the site's own script,
// so nothing in what the app is given can be played. Such a page is shown as what it honestly is:
// the still, how long the video runs, and a link to the publisher — never as its pictures dressed
// up as prose.

import { decodeEntities } from './markup';

export type VideoKind = 'file' | 'embed' | 'watch';

export interface VideoEmbed {
  // The address the reader hands to a <video> element or to an iframe. A 'watch' video has no
  // player here: its address is the publisher's own page, and the reader links out to it.
  url: string;
  kind: VideoKind;
  // A still the publisher shipped with the video; most embeds have none of their own.
  poster?: string;
  // How long the video runs, as the page states it (an ISO 8601 span such as "PT53S"). Only a
  // page that cannot be played states this, because there it is all the reader has to go on.
  duration?: string;
}

// The formats iOS Safari and the desktop browsers play without a plugin. HLS (.m3u8) is included
// because Safari plays it in a plain <video> element; elsewhere it degrades to a link.
const VIDEO_FILE = /\.(?:mp4|m4v|webm|ogv|ogg|mov|m3u8)(?:$)/i;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const SHORT_YOUTUBE_HOSTS = new Set(['youtu.be', 'www.youtu.be']);
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);
const BRIGHTCOVE_HOSTS = new Set(['players.brightcove.net']);

// YouTube ids are always eleven characters of this alphabet; anything else in the address is a
// playlist, a channel or a search, none of which is a video.
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PATH_IDS = new Set(['embed', 'shorts', 'live', 'v', 'e']);
const VIMEO_ID = /^\d{6,12}$/;
// An unlisted Vimeo video is playable only with the hash the publisher's own page carries.
const VIMEO_HASH = /^[0-9a-f]{6,16}$/i;
// A Brightcove player address is an account, a player name and a numeric video id; the account is
// numeric in practice but may carry letters, so both are allowed and everything else is refused.
const BRIGHTCOVE_ACCOUNT = /^[A-Za-z0-9]{1,32}$/;
const BRIGHTCOVE_PLAYER = /^[A-Za-z0-9_-]{1,64}$/;
const BRIGHTCOVE_ID = /^\d{1,20}$/;

// A stored embed must name one of the hosts this module itself builds addresses for; anything else
// is a link, not a player, whatever the save says.
const STORED_EMBED = /^https:\/\/(?:www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]+|player\.vimeo\.com\/video\/\d+(?:\?[^\s]*)?|players\.brightcove\.net\/[A-Za-z0-9]{1,32}\/[A-Za-z0-9_-]{1,64}\/index\.html\?videoId=\d{1,20})$/i;

const attributeOf = (tag: string, name: string): string => {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return match ? match[1].trim() : '';
};

// An address is only kept when it is one the page can load: absolute, and https.
function resolveHttpsUrl(raw: string, baseUrl = ''): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const resolved = new URL(trimmed, baseUrl || undefined);
    return resolved.protocol === 'https:' ? resolved.toString() : '';
  } catch {
    return '';
  }
}

function youtubeIdFrom(parsed: URL): string {
  const queryId = parsed.searchParams.get('v') || '';
  if (parsed.pathname.replace(/\/+$/, '') === '/watch' && YOUTUBE_ID.test(queryId)) return queryId;
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && YOUTUBE_PATH_IDS.has(parts[0].toLowerCase()) && YOUTUBE_ID.test(parts[1])) {
    return parts[1];
  }
  return '';
}

// The player the address names, rebuilt from its parts so no other parameter travels into a frame
// that would then be playing under someone else's settings.
function brightcoveUrlFrom(parsed: URL): string {
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length !== 3 || parts[2].toLowerCase() !== 'index.html') return '';
  const [account, player] = parts;
  const videoId = parsed.searchParams.get('videoId') || '';
  if (!BRIGHTCOVE_ACCOUNT.test(account) || !BRIGHTCOVE_PLAYER.test(player) || !BRIGHTCOVE_ID.test(videoId)) {
    return '';
  }
  return `https://players.brightcove.net/${account}/${player}/index.html?videoId=${videoId}`;
}

function vimeoUrlFrom(parsed: URL): string {
  const parts = parsed.pathname.split('/').filter(Boolean);
  const candidate = parts[0]?.toLowerCase() === 'video' ? parts[1] : parts[0];
  if (!candidate || !VIMEO_ID.test(candidate)) return '';
  const hash = parsed.searchParams.get('h') || '';
  // `dnt=1` is Vimeo's own "do not track": the player still works and the reader is not profiled
  // before they press play.
  return `https://player.vimeo.com/video/${candidate}?dnt=1${VIMEO_HASH.test(hash) ? `&h=${hash}` : ''}`;
}

/**
 * The one playable address behind a URL, or null when the address is not a video we can show.
 * A watch link, a short link and an embed link all collapse to the embed address, so the same
 * video found twice in one feed is stored once.
 */
export function videoEmbedFromUrl(rawUrl: string, baseUrl = ''): VideoEmbed | null {
  const absolute = resolveHttpsUrl(rawUrl, baseUrl);
  if (!absolute) return null;
  let parsed: URL;
  try {
    parsed = new URL(absolute);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) {
    const id = youtubeIdFrom(parsed);
    return id ? { url: `https://www.youtube-nocookie.com/embed/${id}`, kind: 'embed' } : null;
  }
  if (SHORT_YOUTUBE_HOSTS.has(host)) {
    const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
    return YOUTUBE_ID.test(id) ? { url: `https://www.youtube-nocookie.com/embed/${id}`, kind: 'embed' } : null;
  }
  if (VIMEO_HOSTS.has(host)) {
    const url = vimeoUrlFrom(parsed);
    return url ? { url, kind: 'embed' } : null;
  }
  if (BRIGHTCOVE_HOSTS.has(host)) {
    const url = brightcoveUrlFrom(parsed);
    return url ? { url, kind: 'embed' } : null;
  }
  return VIDEO_FILE.test(parsed.pathname) ? { url: absolute, kind: 'file' } : null;
}

/**
 * The first playable video inside a piece of markup: a player the publisher embedded, or a video
 * file the page hands over directly. The poster a <video> element carries comes with it, so the
 * reader can draw a still instead of a black rectangle.
 */
export function findVideoEmbed(html: string, baseUrl = ''): VideoEmbed | null {
  if (!html) return null;

  // Atom feeds and some RSS items hand their HTML over escaped, so a player arrives as
  // "&lt;iframe …&gt;" and none of the tags below would match. Decoding the whole block first
  // also fixes the addresses at the same time: a player's "?a=1&amp;b=2" is one parameter, not
  // two, and an undecoded one would be passed on to the frame half-encoded.
  const markup = decodeEntities(html);

  // A framed player is the publisher's own choice of video, so it outranks a bare file.
  const iframeTags = /<iframe\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = iframeTags.exec(markup)) !== null) {
    // A player whose frame holds a placeholder until the reader scrolls to it names the real
    // address in a data attribute, so both are tried.
    for (const source of [attributeOf(match[0], 'src'), attributeOf(match[0], 'data-src')]) {
      const video = videoEmbedFromUrl(source, baseUrl);
      if (video && video.kind === 'embed') return video;
    }
  }

  // A <video> names its file in its own `src` or in a <source> child, and may carry a poster.
  const players = /<video\b[^>]*>([\s\S]*?)<\/video\s*>/gi;
  while ((match = players.exec(markup)) !== null) {
    const opening = match[0].slice(0, match[0].indexOf('>') + 1);
    const innerSource = match[1].match(/<source\b[^>]*>/i)?.[0] || '';
    const source = attributeOf(opening, 'src') || attributeOf(innerSource, 'src');
    const video = videoEmbedFromUrl(source, baseUrl);
    if (!video) continue;
    const poster = resolveHttpsUrl(attributeOf(opening, 'poster'), baseUrl);
    return poster ? { ...video, poster } : video;
  }

  // A feed that ships the <source> without the element around it still names a video.
  const sources = /<source\b[^>]*>/gi;
  while ((match = sources.exec(markup)) !== null) {
    const video = videoEmbedFromUrl(attributeOf(match[0], 'src'), baseUrl);
    if (video) return video;
  }

  return null;
}

// The video objects inside one parsed JSON-LD document. A page hands over a single object, an
// array of them, or a @graph holding the whole site's metadata, so the few keys that can carry a
// video are followed rather than the object's shape being assumed.
function structuredVideoNodes(value: unknown, found: Record<string, unknown>[] = [], depth = 0): Record<string, unknown>[] {
  if (depth > 6 || !value) return found;
  if (Array.isArray(value)) {
    for (const entry of value) structuredVideoNodes(entry, found, depth + 1);
    return found;
  }
  if (typeof value !== 'object') return found;
  const record = value as Record<string, unknown>;
  const types = Array.isArray(record['@type']) ? record['@type'] : [record['@type']];
  if (types.some(type => String(type).toLowerCase() === 'videoobject')) found.push(record);
  for (const key of ['@graph', 'mainEntity', 'video', 'associatedMedia']) {
    if (key in record) structuredVideoNodes(record[key], found, depth + 1);
  }
  return found;
}

// Structured data names an address as a string, as an object, or as a list of either.
function addressFrom(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const address = addressFrom(entry);
      if (address) return address;
    }
    return '';
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return addressFrom(record.url) || addressFrom(record['@id']) || addressFrom(record['@url']);
  }
  return '';
}

const JSON_LD_SCRIPT = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi;

/**
 * The video a page advertises rather than renders. Al Jazeera is the case this exists for: no frame
 * in its markup, a <video> element with no address, and a VideoObject in its structured data naming
 * the Brightcove player that actually plays the piece. Only an address this module already plays is
 * kept, so this adds a place to find a video, not a wider set of hosts to frame.
 */
// The video objects a page's structured data names, in the order it names them.
function structuredVideoObjects(html: string): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  for (const script of html.match(JSON_LD_SCRIPT) || []) {
    // The element wrapper and any comment markers are not JSON; what is inside them is.
    const body = script
      .replace(/^[\s\S]*?>/, '')
      .replace(/<\/script\s*>$/i, '')
      .replace(/^\s*<!--/, '')
      .replace(/-->\s*$/, '');
    try {
      structuredVideoNodes(JSON.parse(body), nodes);
    } catch {
      // A page with malformed metadata still has markup, and markup is read before this.
    }
  }
  return nodes;
}

export function findStructuredVideo(html: string, baseUrl = ''): VideoEmbed | null {
  if (!html) return null;
  for (const node of structuredVideoObjects(html)) {
    const video = videoEmbedFromUrl(addressFrom(node.embedUrl), baseUrl) ||
      videoEmbedFromUrl(addressFrom(node.contentUrl), baseUrl);
    if (!video) continue;
    const poster = resolveHttpsUrl(addressFrom(node.thumbnailUrl), baseUrl);
    return poster ? { ...video, poster } : video;
  }
  return null;
}

// The page address a story is read at, without the fragment: a feed appends tracking parameters
// to its link, and they are the publisher's business, not the reader's.
function pageAddressOf(pageUrl: string): string {
  try {
    const parsed = new URL(pageUrl);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

// How wide a rendition is, when the address names it: "…/ace/standard/1920/…" is a 1920-pixel
// still, and the number in the path is the only thing that says so.
function renditionWidth(url: string): number {
  try {
    for (const segment of new URL(url).pathname.split('/')) {
      if (/^\d{3,4}$/.test(segment)) return Number(segment);
    }
  } catch {
    // An address that will not parse names no width, and is not worth drawing either.
  }
  return 0;
}

// A video page lists the same still at several sizes; the widest is the one worth showing.
function widestThumbnail(value: unknown, baseUrl: string): string {
  const addresses = Array.isArray(value) ? value : [value];
  const usable = addresses
    .map(entry => resolveHttpsUrl(typeof entry === 'string' ? entry : '', baseUrl))
    .filter(Boolean);
  if (usable.length === 0) return '';
  return usable.reduce(
    (widest, address) => (renditionWidth(address) > renditionWidth(widest) ? address : widest),
    usable[0],
  );
}

// A page that is the video: BBC's /news/videos/… and the /watch/ or /video/ pages of other
// publishers. An article that merely mentions a video is not one, and keeps its own prose.
const VIDEO_PAGE_PATH = /\/(?:videos?|watch|player)\//i;

/**
 * The video a page will not hand over. BBC's video pages are the case this exists for: no frame and
 * no file — the player is drawn by the site's own script after the page loads, so the address of
 * the film never appears in anything the app is given. Its metadata still says a video is here and
 * how long it runs, which is enough for the reader to show the still, the length and a way to the
 * publisher, instead of showing the video's own pictures as though they were the article.
 *
 * Only a page whose own address is a video page is read this way, and only when it names nothing
 * the app can play: a playable video always wins.
 */
export function findVideoPage(html: string, pageUrl = ''): VideoEmbed | null {
  if (!html) return null;
  const page = resolveHttpsUrl(pageUrl);
  if (!page) return null;
  let parsed: URL;
  try {
    parsed = new URL(page);
  } catch {
    return null;
  }
  if (!VIDEO_PAGE_PATH.test(parsed.pathname)) return null;
  if (findVideoEmbed(html, page) || findStructuredVideo(html, page)) return null;

  const url = pageAddressOf(page);
  if (!url) return null;
  for (const node of structuredVideoObjects(html)) {
    const duration = typeof node.duration === 'string' ? node.duration.trim() : '';
    // Without a length the card would be a bare picture with no reason to be one
    if (!videoDurationLabel(duration)) continue;
    const poster = widestThumbnail(node.thumbnailUrl, page);
    return poster ? { url, kind: 'watch', poster, duration } : { url, kind: 'watch', duration };
  }
  return null;
}

/**
 * How long a video runs, in words: "53 sec", "1 min 4 sec", "2 hr". A span this cannot read says
 * nothing at all, rather than guessing a length the page never gave.
 */
export function videoDurationLabel(duration?: string): string {
  const match = /^P(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)$/i.exec((duration || '').trim());
  if (!match) return '';
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Math.round(Number(match[3] || 0));
  const parts: string[] = [];
  if (hours) parts.push(`${hours} hr`);
  if (minutes) parts.push(`${minutes} min`);
  // Under an hour the seconds matter; over it they are noise beside the minutes
  if (seconds && !hours) parts.push(`${seconds} sec`);
  return parts.join(' ');
}

/** The publication a watch link leads to, as its address names it: "bbc.co.uk". */
export function videoHostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/**
 * The page a reader lands on when the player cannot be shown inside the reader: the video's own
 * page on its host, which is what "watch this video" means outside an app.
 */
export function videoWatchUrl(video: VideoEmbed): string {
  // A file is its own address, and a watch page is the publisher's page minus the player
  if (video.kind !== 'embed') return video.url;
  const youtube = video.url.match(/^https:\/\/www\.youtube-nocookie\.com\/embed\/([A-Za-z0-9_-]{11})/i);
  if (youtube) return `https://www.youtube.com/watch?v=${youtube[1]}`;
  const vimeo = video.url.match(/^https:\/\/player\.vimeo\.com\/video\/(\d+)/i);
  if (vimeo) return `https://vimeo.com/${vimeo[1]}`;
  return video.url;
}

/**
 * A stored or received video, checked before the screen trusts it. Anything written by an older
 * build, a damaged save or a hand-edited backup is read as no video at all.
 */
export function readVideoEmbed(value: unknown): VideoEmbed | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const kind: VideoKind | null =
    record.kind === 'embed' ? 'embed'
      : record.kind === 'file' ? 'file'
        : record.kind === 'watch' ? 'watch'
          : null;
  const url = typeof record.url === 'string' ? record.url.trim() : '';
  if (!kind || !/^https:\/\//i.test(url)) return null;
  // The embed host is fixed by the parser, so a stored link to anywhere else is not trusted.
  if (kind === 'embed' && !STORED_EMBED.test(url)) return null;
  const poster = typeof record.poster === 'string' ? record.poster.trim() : '';
  const read: VideoEmbed = /^https:\/\//i.test(poster) ? { url, kind, poster } : { url, kind };
  // A length is only worth keeping when it can still be said in words
  const duration = typeof record.duration === 'string' ? record.duration.trim() : '';
  return videoDurationLabel(duration) ? { ...read, duration } : read;
}
