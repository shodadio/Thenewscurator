// The list of stories a reader has read. It is a memory of what was read, not an archive: the
// whole key is rewritten on every change, so it is capped to the newest entries rather than
// growing one record per story for as long as the reader keeps reading.
//
// The ids are short, so the cap is generous: 400 covers a story a day for a year of reading
// without being a list any device has to rewrite quickly.

export const READ_ARTICLES_LIMIT = 400;

// The newest entries, without duplicates or blanks. A stored list that arrived damaged (or from
// before the cap existed) is repaired here rather than carried forward.
export function capReadArticles(ids: readonly string[], limit: number = READ_ARTICLES_LIMIT): string[] {
  const kept: string[] = [];
  for (const id of ids) {
    if (typeof id !== 'string' || !id || kept.includes(id)) continue;
    kept.push(id);
  }
  const bounded = Math.max(0, limit);
  return kept.length > bounded ? kept.slice(kept.length - bounded) : kept;
}

// One read, appended in place. The same list comes back for a story already read or an empty id,
// so a repeated scroll tick does not re-render the screen.
export function addReadArticle(ids: readonly string[], id: string, limit: number = READ_ARTICLES_LIMIT): string[] {
  if (!id || ids.includes(id)) return ids as string[];
  return capReadArticles([...ids, id], limit);
}
