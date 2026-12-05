import { normalizeCategoryLabels } from './sourceLabels';

// Anything the app files a category on: a listed source, or a piece that carries its own copy.
export interface CategoryCarrier {
  categories?: unknown;
  folder?: string;
}

const keyOf = (label: string): string => label.replace(/\s+/g, ' ').trim().toLowerCase();

// How many feeds carry each category, keyed by the label's lowercase form so a chip and a count
// can never disagree about case. One feed counting the same label twice still counts once.
export const feedCountsByCategory = (sources: CategoryCarrier[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const source of sources) {
    const seen = new Set<string>();
    for (const label of normalizeCategoryLabels(source.categories, source.folder)) {
      const key = keyOf(label);
      if (seen.has(key)) continue;
      seen.add(key);
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return counts;
};

// Take one category off every feed that carries it, and say how many feeds lost it. A category
// nothing carries comes back with the list untouched, so a caller can skip the write.
export const withoutCategoryEverywhere = <T extends CategoryCarrier>(
  sources: T[],
  category: string,
): { sources: T[]; removedFrom: number } => {
  const target = keyOf(category);
  if (!target) return { sources, removedFrom: 0 };
  let removedFrom = 0;
  const next = sources.map(source => {
    const categories = normalizeCategoryLabels(source.categories, source.folder);
    if (!categories.some(label => keyOf(label) === target)) return source;
    removedFrom += 1;
    return { ...source, categories: categories.filter(label => keyOf(label) !== target) };
  });
  return { sources: next, removedFrom };
};
