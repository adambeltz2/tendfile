/** The searches pinned to Home. A search is just its query text; the notes it finds are worked out each time, so nothing here can go stale. */
export const MAX_SAVED = 8;

/** A query with its runs of spaces collapsed and its ends trimmed, which is how it is stored and compared. */
export const cleanQuery = (q: string): string => q.replace(/\s+/g, ' ').trim();

/** The stored list, read tolerantly: anything that is not a list of non-empty strings is ignored, repeats are dropped, and only the first few are kept. */
export function parseSaved(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const q = cleanQuery(x);
    if (q && !out.includes(q)) out.push(q);
  }
  return out.slice(0, MAX_SAVED);
}

export const isSaved = (list: string[], q: string): boolean => list.includes(cleanQuery(q));

/** The list with this search added at the end. The same list comes back when it is empty, already there, or the list is full. */
export function pinSearch(list: string[], q: string): string[] {
  const c = cleanQuery(q);
  if (!c || list.includes(c) || list.length >= MAX_SAVED) return list;
  return [...list, c];
}

export const unpinSearch = (list: string[], q: string): string[] => list.filter((x) => x !== cleanQuery(q));

/** The list with the search at `i` moved one place earlier (-1) or later (1). */
export function moveSearch(list: string[], i: number, by: -1 | 1): string[] {
  const j = i + by;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j] as string, out[i] as string];
  return out;
}
