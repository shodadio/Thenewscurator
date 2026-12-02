// A feed writes an ampersand in an address as an XML entity ("…?width=700&amp;quality=85").
// Left in a signed picture URL, the entity breaks the signature and the publisher's CDN refuses
// it, so a story stored before the parser decoded the address shows a broken frame. Such a
// story is repaired the first time it is read and stamped with the version that repaired it:
// a later load leaves a stamped address alone, because decoding one twice would corrupt an
// address that legitimately contains the text "&amp;".

import { decodeUrl } from './markup';

export const PICTURE_CLEANER_VERSION = 1;

export interface StoredPicture {
  bannerImage?: string;
  pictureCleanerVersion?: number;
}

/** A picture address out of a feed or from storage, with the XML entity decoded. */
export const decodePictureUrl = (raw: unknown): string =>
  typeof raw === 'string' ? decodeUrl(raw) : '';

/** The story with its picture address decoded and stamped, or unchanged when it is current. */
export function withPictureDecoded<T extends StoredPicture>(item: T): T {
  if (!item || typeof item !== 'object') return item;
  const version = Number(item.pictureCleanerVersion);
  if (Number.isFinite(version) && version >= PICTURE_CLEANER_VERSION) return item;
  const bannerImage = decodePictureUrl(item.bannerImage);
  return {
    ...item,
    ...(bannerImage ? { bannerImage } : {}),
    pictureCleanerVersion: PICTURE_CLEANER_VERSION,
  };
}
