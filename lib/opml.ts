// OPML import parsing, lifted out of the route so the tag scanner and folder stack can be
// tested without an HTTP server.

import { normalizeFeedUrl } from './sourceDedupe';

export interface OpmlSource {
  id: string;
  title: string;
  feedUrl: string;
  folder: string;
  categories: string[];
  status: 'active' | 'failing';
  failingReason?: string;
}

export interface OpmlFailure {
  title: string;
  reason: string;
}

export interface OpmlParseResult {
  sources: OpmlSource[];
  failures: OpmlFailure[];
  foundAnyOutline: boolean;
}

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

// One pass, so a title written as "&amp;lt;" keeps its literal "&lt;" instead of being decoded a
// second time by the next replacement.
const decodeXml = (str: string) =>
  str.replace(
    /&(?:#(x[0-9a-f]+|[0-9]+)|(amp|lt|gt|quot|apos));/gi,
    (entity, numeric: string | undefined, named: string | undefined) => {
      if (named) return NAMED_ENTITIES[named.toLowerCase()] ?? entity;
      const digits = numeric as string;
      const codePoint = digits[0].toLowerCase() === 'x'
        ? parseInt(digits.slice(1), 16)
        : parseInt(digits, 10);
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff &&
        !(codePoint >= 0xd800 && codePoint <= 0xdfff)
        ? String.fromCodePoint(codePoint)
        : entity;
    },
  );

// A tag's attributes are read in one pass: one matcher for the whole tag instead of a fresh
// RegExp per name looked up, and a value that contains an '=' cannot spill into the next one.
const readAttributes = (tag: string): Record<string, string> => {
  const attributes: Record<string, string> = {};
  const afterName = tag.search(/\s/);
  if (afterName === -1) return attributes;

  const attributeText = tag.slice(afterName);
  const attribute = /([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attribute.exec(attributeText)) !== null) {
    const name = match[1].toLowerCase();
    const value = decodeXml((match[2] ?? match[3]).trim());
    if (attributes[name] === undefined) attributes[name] = value;
    // A namespace prefix says nothing about the attribute: opml:xmlUrl is an xmlUrl. A file that
    // prefixes its tags usually prefixes its attributes too, and losing the address would drop
    // the feed without a word.
    const local = name.slice(name.lastIndexOf(':') + 1);
    if (local !== name && attributes[local] === undefined) attributes[local] = value;
  }
  return attributes;
};

// Curator exports carry their own category labels. Anything else that is not a clean list of
// labels falls back to the folder the feed sits in.
const readCategories = (value: string | undefined, folder: string): string[] => {
  if (value === undefined) return [folder];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [folder];
    const cleaned = parsed
      .filter((entry: unknown): entry is string => typeof entry === 'string')
      .map(entry => entry.replace(/\s+/g, ' ').trim().slice(0, 40))
      .filter(Boolean);
    return cleaned.filter(
      (entry, index) => cleaned.findIndex(other => other.toLowerCase() === entry.toLowerCase()) === index,
    );
  } catch {
    return [folder];
  }
};

export function parseOpmlText(opmlText: string): OpmlParseResult {
  const sources: OpmlSource[] = [];
  const failures: OpmlFailure[] = [];
  const seenUrls = new Set<string>();
  const folderStack: string[] = [];
  let foundAnyOutline = false;

  // The scan tests one position at a time. Sticky matchers anchor there without copying the rest
  // of the document, which a slice per '<' would do.
  const closingOutline = /<\/(?:[\w.-]+:)?outline\s*>/iy;
  const openingOutline = /<(?:[\w.-]+:)?outline(?=[\s/>])/iy;

  const currentFolder = () => folderStack[folderStack.length - 1] || 'Uncategorized';

  const addSource = (feedUrl: string, title: string, folder: string, categories: string[]) => {
    // The library, the add form and this import share one notion of feed identity, so a file that
    // names the same publication twice — another scheme, a leading www., a trailing slash — adds
    // it once. An outline the parser refuses is reported rather than read, so the two libraries
    // cannot disagree about what counts as the same feed.
    const identity = normalizeFeedUrl(feedUrl);
    if (seenUrls.has(identity)) return;
    seenUrls.add(identity);

    let isValidUrl = false;
    try {
      const parsed = new URL(feedUrl);
      isValidUrl = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      isValidUrl = false;
    }

    const source: OpmlSource = {
      id: 'src_' + Math.random().toString(36).substring(2, 9),
      title,
      feedUrl,
      folder,
      categories,
      status: 'active',
    };

    if (!isValidUrl) {
      source.status = 'failing';
      source.failingReason = 'Invalid feed URL format';
      failures.push({ title, reason: 'Invalid feed URL format' });
    }
    sources.push(source);
  };

  const addOutline = (tag: string) => {
    const attributes = readAttributes(tag);
    const title = attributes.title || attributes.text || '';
    const xmlUrl = attributes.xmlurl;

    if (xmlUrl !== undefined) {
      if (!xmlUrl) {
        failures.push({ title: title || 'Unnamed feed', reason: 'Missing feed URL' });
        return;
      }
      const folder = folderStack.length > 0 ? currentFolder() : attributes.category || 'Uncategorized';
      addSource(xmlUrl, title || xmlUrl, folder, readCategories(attributes.curatorcategories, folder));
      return;
    }

    if (!/\/>$/.test(tag)) {
      // Container folder (e.g. <outline text="Economics" title="Economics">). A wrapper that only
      // names the file itself does not add a level.
      const isRootWrapper =
        !title ||
        title.toLowerCase() === 'subscriptions' ||
        title.toLowerCase() === 'feeds';
      folderStack.push(isRootWrapper ? currentFolder() : title);
      return;
    }

    if (attributes.type?.toLowerCase() === 'rss') {
      // Self-closing RSS outline without xmlUrl
      failures.push({ title: title || 'Unnamed feed', reason: 'Missing xmlUrl attribute' });
    }
  };

  // Scan outline tags without treating a '>' inside a quoted attribute as the end of a tag.
  let cursor = 0;
  while ((cursor = opmlText.indexOf('<', cursor)) !== -1) {
    if (opmlText.startsWith('<!--', cursor)) {
      const commentEnd = opmlText.indexOf('-->', cursor + 4);
      cursor = commentEnd === -1 ? opmlText.length : commentEnd + 3;
      continue;
    }
    if (opmlText.startsWith('<![CDATA[', cursor)) {
      const cdataEnd = opmlText.indexOf(']]>', cursor + 9);
      cursor = cdataEnd === -1 ? opmlText.length : cdataEnd + 3;
      continue;
    }
    if (opmlText.startsWith('<!', cursor) || opmlText.startsWith('<?', cursor)) {
      const declarationEnd = opmlText.indexOf('>', cursor + 2);
      cursor = declarationEnd === -1 ? opmlText.length : declarationEnd + 1;
      continue;
    }

    closingOutline.lastIndex = cursor;
    const closingTag = closingOutline.exec(opmlText);
    if (closingTag) {
      foundAnyOutline = true;
      if (folderStack.length > 0) folderStack.pop();
      cursor += closingTag[0].length;
      continue;
    }

    openingOutline.lastIndex = cursor;
    const openingTag = openingOutline.exec(opmlText);
    if (!openingTag) {
      cursor += 1;
      continue;
    }

    let end = cursor + openingTag[0].length;
    let quote: string | null = null;
    for (; end < opmlText.length; end += 1) {
      const char = opmlText[end];
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        break;
      }
    }
    if (end >= opmlText.length) break;

    foundAnyOutline = true;
    addOutline(opmlText.slice(cursor, end + 1));
    cursor = end + 1;
  }

  return { sources, failures, foundAnyOutline };
}
