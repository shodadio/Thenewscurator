// Everything about a source icon that does not need the network: which names to try, which
// declarations on a page to believe, how big the bytes actually are, and which attempt wins.
// The server keeps the fetchers; the decisions live here, where a test can reach them.

export interface SourceIcon {
  body: Buffer;
  type: string;
}

// Cards draw a source icon at about 36 pixels, which is 72 device pixels on a retina screen.
// A 16×16 favicon has to be upscaled to get there, which is what left some cards looking
// blurry, so an icon is only taken as-is when it clears this edge. A format we cannot measure
// (WebP, say) is kept rather than guessed at.
export const ICON_SHARP_EDGE = 64;

// The proxy answers on the app's own address, so what it hands back is decided here and not by
// whoever the link pointed at: pictures only, named by their own bytes, and served with headers
// that leave the browser no room to interpret them as anything else.
export const ICON_RESPONSE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
};

const ascii = (body: Buffer, start: number, end: number): string => body.subarray(start, end).toString('ascii');

/**
 * The type an icon is served as, read from its first bytes. Anything else — an HTML page, an SVG,
 * a script, a format nobody listed — is not an icon, and null says so.
 */
export const sniffIconType = (body: Buffer): string | null => {
  if (body.length >= 24 && body[0] === 0x89 && ascii(body, 1, 4) === 'PNG') return 'image/png';
  // An .ico starts with a zero reserved word and a type of one, image or cursor.
  if (body.length >= 22 && body.readUInt16LE(0) === 0 && body.readUInt16LE(2) === 1) return 'image/x-icon';
  if (body.length >= 10 && /^GIF8[79]a$/.test(ascii(body, 0, 6))) return 'image/gif';
  if (body.length >= 4 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return 'image/jpeg';
  if (body.length >= 12 && ascii(body, 0, 4) === 'RIFF' && ascii(body, 8, 12) === 'WEBP') return 'image/webp';
  return null;
};

// A two-label suffix is only the registrable domain in the common case. Under a country suffix
// like co.uk or com.au it is just "co.uk", which no site answers for: feeds.bbci.co.uk would be
// asked for as co.uk and every BBC circle fell back to its initials. Those suffixes keep three.
const SECOND_LEVEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'net.uk', 'ltd.uk', 'plc.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'id.au',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'co.za', 'org.za', 'co.in', 'net.in', 'org.in',
  'com.br', 'com.mx', 'com.tr', 'com.sg', 'com.hk', 'com.tw', 'co.kr', 'co.il',
]);

export const faviconHostCandidates = (domain: string): string[] => {
  const labels = domain.split('.');
  if (labels.length <= 2) return [domain];
  const keep = SECOND_LEVEL_SUFFIXES.has(labels.slice(-2).join('.')) ? 3 : 2;
  if (labels.length <= keep) return [domain];
  const parent = labels.slice(-keep).join('.');
  return [domain, parent];
};

// A real hostname: dot-separated labels and an alphabetic TLD. Rejects '..', 'localhost'
// and anything path-like before it can reach the upstream fetch.
export const isFaviconDomain = (domain: string): boolean =>
  /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain);

export const iconEdge = (body: Buffer): number => {
  if (body.length >= 24 && body.subarray(1, 4).toString('ascii') === 'PNG') {
    return Math.min(body.readUInt32BE(16), body.readUInt32BE(20));
  }
  // An .ico is a directory of several sizes; the largest is the one a browser picks.
  if (body.length >= 22 && body.readUInt16LE(0) === 0 && body.readUInt16LE(2) === 1) {
    const count = body.readUInt16LE(4);
    let largest = 0;
    for (let index = 0; index < count && 6 + index * 16 + 2 <= body.length; index += 1) {
      const width = body[6 + index * 16] || 256;
      const height = body[6 + index * 16 + 1] || 256;
      largest = Math.max(largest, Math.min(width, height));
    }
    return largest;
  }
  if (body.length >= 10 && /^GIF8[79]a$/.test(body.subarray(0, 6).toString('ascii'))) {
    return Math.min(body.readUInt16LE(6), body.readUInt16LE(8));
  }
  if (body.length >= 4 && body[0] === 0xff && body[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < body.length) {
      if (body[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = body[offset + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return Math.min(body.readUInt16BE(offset + 7), body.readUInt16BE(offset + 5));
      }
      offset += 2 + body.readUInt16BE(offset + 2);
    }
  }
  return Number.POSITIVE_INFINITY;
};

// A site that ships a 16×16 favicon usually still declares a bigger one — an apple-touch-icon
// or a 192-pixel PNG — on its own home page. Reading those declarations is what makes the
// card sharp without asking a third party for a logo.
export const parseIconLinks = (html: string, baseUrl: string): string[] => {
  const scored: Array<{ href: string; score: number }> = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const rel = (/(?:\brel\s*=\s*["']([^"']*)["'])/i.exec(tag)?.[1] || '').toLowerCase();
    const href = /(?:\bhref\s*=\s*["']([^"']+)["'])/i.exec(tag)?.[1];
    if (!href || !/\b(?:apple-touch-icon|icon)\b/.test(rel)) continue;
    let resolved: URL;
    try {
      resolved = new URL(href.replace(/&amp;/gi, '&'), baseUrl);
    } catch {
      continue;
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
    const sizes = /\bsizes\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] || '';
    let score = Math.max(0, ...[...sizes.matchAll(/(\d+)\s*[x×]\s*(\d+)/gi)].map(match => Number(match[1])));
    if (/apple-touch-icon/.test(rel)) score = Math.max(score, /precomposed/.test(rel) ? 150 : 180);
    if (/\.svg(?:[?#]|$)/i.test(resolved.pathname)) score = Math.max(score, 120);
    scored.push({ href: resolved.toString(), score });
  }
  return scored.sort((a, b) => b.score - a.score).map(entry => entry.href);
};

export interface WebAppManifest {
  icons?: Array<{ src?: unknown; sizes?: unknown; type?: unknown }>;
}

// Plenty of sites keep their real sizes in the web app manifest, which the page only links to.
export const parseManifestIconLinks = (manifest: WebAppManifest, baseUrl: string): string[] => {
  if (!Array.isArray(manifest?.icons)) return [];
  const scored: Array<{ href: string; score: number }> = [];
  for (const icon of manifest.icons) {
    const src = typeof icon?.src === 'string' ? icon.src : '';
    if (!src) continue;
    let resolved: URL;
    try {
      resolved = new URL(src, baseUrl);
    } catch {
      continue;
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
    const declared = Math.max(0, ...[...String(icon.sizes || '').matchAll(/(\d+)\s*[x×]\s*(\d+)/gi)].map(match => Number(match[1])));
    const scalable = /svg/i.test(String(icon.type || '')) || /\.svg(?:[?#]|$)/i.test(resolved.pathname);
    scored.push({ href: resolved.toString(), score: declared || (scalable ? 512 : 0) });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 3).map(entry => entry.href);
};

// Cheapest source first, and only a sharp icon stops the search: Google's service hands
// back whatever size the site actually has, so a 16×16 answer is a reason to look at the
// site's own declared icons rather than a reason to stop. Nothing sharp exists? A small
// icon still beats bare initials.
export const pickIcon = async (attempts: Array<() => Promise<SourceIcon | null>>): Promise<SourceIcon | null> => {
  let fallback: SourceIcon | null = null;
  let fallbackEdge = -1;
  for (const attempt of attempts) {
    const next = await attempt();
    if (!next) continue;
    const edge = iconEdge(next.body);
    if (edge > fallbackEdge) {
      fallback = next;
      fallbackEdge = edge;
    }
    if (edge >= ICON_SHARP_EDGE) return next;
  }
  return fallback;
};
