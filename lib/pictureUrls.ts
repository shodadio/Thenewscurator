// A feed writes an ampersand in an address as an XML entity ("…?width=700&amp;quality=85").
// Left in a signed picture URL, the entity breaks the signature and the publisher's CDN refuses
// it, so a story stored before the parser decoded the address shows a broken frame. Such a
// story is repaired the first time it is read and stamped with the version that repaired it:
// a later load leaves a stamped address alone, because decoding one twice would corrupt an
// address that legitimately contains the text "&amp;".
//
// A feed also hands over a resized copy of its lead picture and names the size in the address
// ("…/ace/standard/240/…jpg"). Drawn across the edition's column, that is a 240-pixel picture
// stretched three times its size — the fuzzy frame a reader sees. The same picture is served at
// the wider renditions the publication makes, so the lead asks for one of those instead.

import { decodeUrl } from './markup';
import { parseImageBlock } from './readerProse';

// Version 1 decoded the XML entity in an address. Version 2 also asks for the lead-size
// rendition of a thumbnail whose address names its own size.
export const PICTURE_CLEANER_VERSION = 2;

// The edition and the reader draw a lead picture across a 48rem column, so 1024 covers it at one
// device pixel per CSS pixel with headroom for the second.
export const LEAD_PICTURE_WIDTH = 1024;
// A rendition no wider than this cannot fill that column even on a phone, which is why it is
// worth asking for a wider one.
const SMALL_PICTURE_WIDTH = 640;

export interface StoredPicture {
  bannerImage?: string;
  pictureCleanerVersion?: number;
}

/** A picture address out of a feed or from storage, with the XML entity decoded. */
export const decodePictureUrl = (raw: unknown): string =>
  typeof raw === 'string' ? decodeUrl(raw) : '';

/**
 * The lead-size rendition of an address that names its own width, or the address unchanged.
 *
 * Only an address with no query string is touched: a query can carry the signature that makes
 * the address work at all, and editing one of those is what hid pictures before. `declaredWidth`
 * is the size the feed stated for this picture; when it is given, the number in the address has
 * to agree with it, so a path segment that merely looks like a size (a year, an id) is left alone.
 */
export function leadPictureUrl(raw: string, declaredWidth?: number): string {
  if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw)) return '';
  if (raw.includes('?')) return raw;
  const parts = raw.split('/');
  for (let index = 0; index < parts.length; index += 1) {
    const segment = parts[index];
    if (!/^\d{3,4}$/.test(segment)) continue;
    const width = Number(segment);
    if (!(width > 0) || width > SMALL_PICTURE_WIDTH) continue;
    if (declaredWidth !== undefined && Number.isFinite(declaredWidth) && declaredWidth !== width) continue;
    parts[index] = String(LEAD_PICTURE_WIDTH);
    return parts.join('/');
  }
  return raw;
}

// ---- One picture, many addresses ---------------------------------------------
// A publisher serves the same photograph at several renditions and names the rendition in the
// address: a path segment ("…/standard/240/…"), a compound one ("…/resize/599x399!/…") or a query
// ("?width=140"). Two addresses that differ only in that number are one picture, which is what the
// reader needs to know twice: to draw a photo once, and to lead with its best copy.

// The widths publishers actually serve: a segment holding one of these is the rendition, not an id.
// A list rather than any three or four digit run, because an id that happens to be "1234" must stay
// part of the picture's identity — treating it as a size would fold two different photographs into
// one. A width missing from this list costs nothing but the fix; a wrong match would hide a picture.
const RENDITION_WIDTHS = new Set([
  100, 120, 140, 150, 160, 180, 200, 220, 240, 250, 260, 300, 320, 336, 350, 360, 375, 400, 420,
  440, 460, 480, 500, 512, 540, 560, 576, 600, 620, 624, 640, 650, 660, 680, 700, 720, 750, 760,
  768, 780, 800, 840, 880, 900, 920, 960, 976, 1000, 1024, 1080, 1100, 1120, 1200, 1240, 1280,
  1320, 1400, 1440, 1500, 1536, 1600, 1700, 1800, 1920, 2000, 2048,
  // The largest copy a page offers is not a column width but a 4K panel, a laptop's retina
  // resolution or the publisher's own biggest asset — the BBC writes `standard/3840` in the src of
  // a figure while its feed hands over `standard/240` of the same file. Both are renditions of one
  // photograph; leaving these out made the page's copy look like a second picture, so the reader
  // drew the same image above the byline and again at the top of the text.
  2160, 2400, 2432, 2560, 2732, 2880, 3000, 3200, 3440, 3600, 3840, 4000, 4096, 4320, 4800,
  5120, 5760, 7680,
]);

// A compound segment ("599x399!") is a rendition written with its height; no id has that shape.
const COMPOUND_SIZE_SEGMENT = /^(\d{2,5})x\d{2,5}!?$/i;

// The widest copy a page serves, for the size slot rule below.
const WIDEST_RENDITION = 7680;

// The word a publisher puts in front of a rendition's width. A page that renders its column at
// whatever width the layout gives it names a size no list can hold — the BBC writes
// `standard/812`, then `standard/936`, then `standard/1408` for one photograph — so the number
// after one of these words is read as the rendition. A year, an article id or a hash sits after
// no such word, which is what keeps it part of the picture's identity.
const RENDITION_SLOT_WORDS = new Set([
  'standard', 'news', 'ace', 'resize', 'resized', 'width', 'w', 'size', 'thumb', 'thumbnail',
  'crop', 'small', 'medium', 'large',
]);

// A number in a size slot is a width, not a date: `/news/2024/12/…` names a year and a month.
const looksLikeAYear = (number: number): boolean => number >= 1900 && number <= 2100;

/**
 * The width a path segment names for a rendition, or 0 when the segment is not a rendition.
 *
 * `before` is the segment in front of it: the only way to tell a size slot from an id.
 */
const segmentWidth = (segment: string, before = ''): number => {
  const compound = segment.match(COMPOUND_SIZE_SEGMENT);
  if (compound) return Number(compound[1]);
  if (!/^\d{1,5}$/.test(segment)) return 0;
  const width = Number(segment);
  if (RENDITION_WIDTHS.has(width)) return width;
  if (width >= 100 && width <= WIDEST_RENDITION && !looksLikeAYear(width) &&
    RENDITION_SLOT_WORDS.has(before.toLowerCase())) return width;
  return 0;
};

// A resizing proxy does not serve the file at its own address: it names the real picture inside the
// query ("…/resize/1024x683!/quality/90/?url=https%3A%2F%2Fassets.apnews.com%2F…"). Two renditions of
// one photograph then disagree on the proxy's own path — a hash per rendition, its own crop — while
// pointing at the same file, which is why an AP lead and the AP body repeated one another. The
// identity of such an address is the identity of the file it names.
const EMBEDDED_PICTURE_FIELD = /[?&](?:url|src|image)=([^&#]+)/i;

/** The address a proxy names for the file it serves, or nothing when it names none. */
const embeddedPicture = (raw: string): string => {
  let value = raw.match(EMBEDDED_PICTURE_FIELD)?.[1] ?? '';
  // The named address is percent-encoded, and occasionally encoded twice.
  for (let pass = 0; pass < 3 && value && !/^https?:\/\//i.test(value); pass += 1) {
    try {
      value = decodeURIComponent(value);
    } catch {
      return '';
    }
  }
  return /^https?:\/\//i.test(value) ? value : '';
};

/** A picture's identity: its host and path, with the rendition's size taken out. */
export function pictureIdentity(raw: string, depth = 0): string {
  if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw.trim())) return '';
  const address = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  // A proxy's own path says nothing about the photograph; the file it names does. A depth stops an
  // address that names itself from being followed for ever.
  const named = depth < 2 ? embeddedPicture(address) : '';
  if (named && named !== address) {
    const inner = pictureIdentity(named, depth + 1);
    if (inner) return inner;
  }
  const kept: string[] = [];
  let before = '';
  for (const segment of parsed.pathname.split('/')) {
    if (!segment) continue;
    if (segmentWidth(segment, before) === 0) kept.push(segment);
    before = segment;
  }
  return `${parsed.host.toLowerCase()}/${kept.join('/')}`;
}

/**
 * True when two addresses are one photograph.
 *
 * Equal identities are one picture. Some resizing CDNs serve another site's files from their own
 * host, keeping the origin's address as the path: Fox News draws a body picture from
 * `a57.foxnews.com/static.foxnews.com/…/photo.jpg` while the story's lead is
 * `static.foxnews.com/…/photo.jpg`. That is two hosts and one file, and the longer address ends
 * with the shorter one, so that is the second comparison. Nothing else is loosened: two different
 * files still differ, which is what keeps a page's second photograph on the page.
 */
export function samePicture(first: string, second: string): boolean {
  const left = pictureIdentity(first);
  const right = pictureIdentity(second);
  if (!left || !right) return false;
  return left === right || left.endsWith(`/${right}`) || right.endsWith(`/${left}`);
}

/** The width an address names for its own copy, or 0 when it names none. */
export function declaredPictureWidth(raw: string): number {
  if (typeof raw !== 'string') return 0;
  const query = raw.match(/[?&](?:width|w)=(\d+)/i);
  if (query) return Number(query[1]);
  let path = raw;
  try {
    path = new URL(raw).pathname;
  } catch {
    path = raw.split(/[?#]/)[0];
  }
  let before = '';
  for (const segment of path.split('/')) {
    if (!segment) continue;
    const width = segmentWidth(segment, before);
    if (width > 0) return width;
    before = segment;
  }
  return 0;
}

/**
 * The story led by the largest copy of its lead picture that it holds, with the body no longer
 * repeating it.
 *
 * A feed hands over one rendition and the page the app reads for the full body hands over another,
 * usually the bigger one, kept as a figure. Left alone the reader draws the same photograph twice —
 * small above the byline, large in the text — so the lead takes the bigger copy and the body gives
 * it up. A story whose body holds no copy of its lead is returned unchanged.
 */
export function withBiggestLeadPicture<T extends { bannerImage?: string; fullText?: string }>(item: T): T {
  const lead = typeof item.bannerImage === 'string' ? item.bannerImage.trim() : '';
  const body = typeof item.fullText === 'string' ? item.fullText : '';
  if (!lead || !body) return item;
  const identity = pictureIdentity(lead);
  if (!identity) return item;

  let best = lead;
  let bestWidth = declaredPictureWidth(lead);
  let repeated = false;
  const kept: string[] = [];
  for (const paragraph of body.split(/\n{2,}/)) {
    const picture = parseImageBlock(paragraph);
    if (!picture || !samePicture(lead, picture.url)) {
      kept.push(paragraph);
      continue;
    }
    repeated = true;
    // A copy takes the slot only when it can fill the reader's column: a small inline rendition
    // is no upgrade on the publisher's own file, and a bigger one still has to beat what the lead
    // states for itself.
    const width = declaredPictureWidth(picture.url);
    if (width >= LEAD_PICTURE_WIDTH && width > bestWidth) {
      best = picture.url;
      bestWidth = width;
    }
  }
  if (!repeated) return item;
  return {
    ...item,
    ...(best !== lead ? { bannerImage: best } : {}),
    fullText: kept.join('\n\n'),
  };
}

/** The story with its picture address decoded and stamped, or unchanged when it is current. */
export function withPictureDecoded<T extends object>(
  item: T,
): T & { pictureCleanerVersion: number } {
  const stored = item as StoredPicture;
  const version = Number(stored.pictureCleanerVersion);
  if (Number.isFinite(version) && version >= PICTURE_CLEANER_VERSION) {
    return item as T & { pictureCleanerVersion: number };
  }
  // A version 1 story already had its address decoded. Decoding it again would corrupt an
  // address that legitimately holds the text of the entity, so only the lead-size rule is new.
  const decoded = Number.isFinite(version) && version >= 1
    ? (typeof stored.bannerImage === 'string' ? stored.bannerImage : '')
    : decodePictureUrl(stored.bannerImage);
  const bannerImage = decoded ? leadPictureUrl(decoded) : '';
  return {
    ...item,
    ...(bannerImage ? { bannerImage } : {}),
    pictureCleanerVersion: PICTURE_CLEANER_VERSION,
  };
}
