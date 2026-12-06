// Two tabs save into the same two browser keys. Nothing listened for the other tab's write, so
// whichever tab wrote next replaced the other's saved story and it was simply gone.
//
// The rule here is a union by id: the local copy wins where both tabs hold the same story (it is
// the one being read here, bodies included), and a story only the other tab has is kept. The
// honest trade-off: a story unsaved in the other tab can need a second unsave here, which is
// better than a saved piece disappearing unbidden.

interface Identified {
  id: string;
}

function mergeById<T extends Identified>(local: readonly T[], incoming: readonly T[]): T[] {
  const known = new Set(local.map(entry => entry?.id).filter(Boolean));
  const added: T[] = [];
  for (const entry of incoming) {
    if (!entry?.id || known.has(entry.id)) continue;
    known.add(entry.id);
    added.push(entry);
  }
  // The same list back means no state change, so a repeated write cannot keep re-rendering.
  return added.length === 0 ? local as T[] : [...local, ...added];
}

export function mergeSavedStories<T extends Identified>(local: readonly T[], incoming: readonly T[]): T[] {
  return mergeById(local, incoming);
}

export function mergeSavedIds(local: readonly string[], incoming: readonly string[]): string[] {
  const known = new Set(local);
  const added: string[] = [];
  for (const id of incoming) {
    if (typeof id !== 'string' || !id || known.has(id)) continue;
    known.add(id);
    added.push(id);
  }
  return added.length === 0 ? local as string[] : [...local, ...added];
}

// What the other tab wrote is input like any other: a damaged value leaves this tab's memory
// alone rather than emptying it.
export function readSavedIds(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((id): id is string => typeof id === 'string' && Boolean(id));
  } catch {
    return null;
  }
}

export function readSavedStories<T>(raw: string | null, read: (value: unknown) => T | null): T[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.map(read).filter((entry): entry is T => entry !== null);
  } catch {
    return null;
  }
}
