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
