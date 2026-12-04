// The other outlets that carried a story, as rows a reader can open. The edition keeps one card
// per event and names the second reporter on it; this is what sits behind that line. A row is only
// worth showing if it goes somewhere, and Curator has no text for these reports, so each one is a
// door to the publisher rather than a second reading view.

import { webUrlHref } from './readerProse';

export interface StoryAngle {
  id?: unknown;
  title?: unknown;
  source?: unknown;
  url?: unknown;
  publishedAtMs?: unknown;
}

export interface StoryReport {
  id: string;
  title: string;
  source: string;
  url: string;
  publishedAtMs: number;
}

// A widely covered event can fold in a dozen outlets. The sheet lists as many as a reader will
// scan; the line on the card counts these rows, so the count is never larger than the list.
export const OTHER_REPORTS_LIMIT = 8;

/**
 * The reports worth opening for one story: one row per outlet, never the card's own outlet, and
 * never a row that cannot be reached. Order follows the edition's own discovery of the reports,
 * so the same edition always produces the same list.
 */
export function otherReports(
  lead: { source?: unknown },
  angles?: StoryAngle[] | null,
): StoryReport[] {
  const leadOutlet = String(lead?.source || '').trim().toLowerCase();
  const seen = new Set<string>();
  const rows: StoryReport[] = [];

  for (const angle of angles || []) {
    if (!angle || typeof angle !== 'object') continue;
    const source = String(angle.source || '').trim();
    const url = webUrlHref(typeof angle.url === 'string' ? angle.url : undefined);
    if (!source || !url) continue;
    const key = source.toLowerCase();
    if (key === leadOutlet || seen.has(key)) continue;
    seen.add(key);
    const publishedAtMs = Number(angle.publishedAtMs);
    rows.push({
      id: String(angle.id || url),
      title: String(angle.title || '').trim(),
      source,
      url,
      publishedAtMs: Number.isFinite(publishedAtMs) && publishedAtMs > 0 ? publishedAtMs : 0,
    });
    if (rows.length >= OTHER_REPORTS_LIMIT) break;
  }

  return rows;
}
