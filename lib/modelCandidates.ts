// Which stories the curation model is allowed to see. It used to be the local engine's own top 30,
// so the model could only reorder a shortlist the engine had already decided: a story the engine
// ranked 31st was invisible even when it was the best fit for the reader. This picks half the
// slots from the engine's order and the rest as an even spread down the whole pool, so the model
// can disagree with the engine without being handed thousands of stories to read.

export const MODEL_CANDIDATE_LIMIT = 40;

export interface ModelCandidateSlot<T> {
  // The item's index in the pool, which is what the model answers with and the server resolves.
  idx: number;
  item: T;
}

// Half the list is the engine's own order; the other half steps evenly through what is left.
// A pool no larger than the limit travels whole and untouched.
export function modelCandidates<T>(pool: T[], limit: number = MODEL_CANDIDATE_LIMIT): Array<ModelCandidateSlot<T>> {
  if (limit <= 0 || pool.length === 0) return [];
  if (pool.length <= limit) return pool.map((item, idx) => ({ idx, item }));

  const keep = Math.min(Math.ceil(limit / 2), pool.length);
  const chosen: Array<ModelCandidateSlot<T>> = [];
  for (let idx = 0; idx < keep; idx += 1) chosen.push({ idx, item: pool[idx] });

  const rest = pool.length - keep;
  const remaining = limit - keep;
  if (remaining > 0 && rest > 0) {
    const stride = rest / remaining;
    const taken = new Set(chosen.map(entry => entry.idx));
    for (let slot = 0; slot < remaining; slot += 1) {
      const idx = keep + Math.min(rest - 1, Math.floor(slot * stride));
      if (taken.has(idx)) continue;
      taken.add(idx);
      chosen.push({ idx, item: pool[idx] });
    }
  }
  return chosen;
}

export interface ModelCandidateSource {
  id?: unknown;
  title?: unknown;
  source?: unknown;
  folder?: unknown;
  categories?: unknown;
  summary?: unknown;
  readTime?: unknown;
  _interest?: unknown;
  _less?: unknown;
  _semantic?: unknown;
}

// One story as the model reads it: the fields it reasons with, and the index it answers with.
export function modelCandidateFor(item: ModelCandidateSource, idx: number, likedIds: string[]) {
  const id = String(item.id ?? '');
  const semantic = Number(item._semantic);
  return {
    idx,
    id,
    title: item.title,
    source: item.source,
    folder: item.folder,
    categories: item.categories,
    summary: item.summary,
    readTime: item.readTime,
    isLiked: likedIds.includes(id),
    matchesPreferredTopic: Boolean(item._interest),
    matchesLessTopic: Boolean(item._less),
    semanticScore: Number((Number.isFinite(semantic) ? semantic : 0).toFixed(3)),
  };
}
