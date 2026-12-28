/**
 * Finding text inside one note. Plain text, not a pattern: what you type is what is looked for, so a `.` or `(` in the box means
 * itself. Reading only.
 */

export interface Match {
  from: number;
  to: number;
}

/** The most matches kept, so a one-letter search in a huge note stays quick. */
export const MAX_MATCHES = 5000;

/** Every place `query` appears in `text`, left to right and not overlapping. An empty query finds nothing. */
export function findAll(text: string, query: string, caseSensitive = false): { matches: Match[]; capped: boolean } {
  const out: Match[] = [];
  if (!query) return { matches: out, capped: false };
  const hay = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  // Lower-casing can change a text's length (a few letters expand); fall back to a careful search then.
  if (hay.length !== text.length) return findAllSlow(text, query, caseSensitive);
  let i = hay.indexOf(needle);
  while (i >= 0) {
    if (out.length >= MAX_MATCHES) return { matches: out, capped: true };
    out.push({ from: i, to: i + needle.length });
    i = hay.indexOf(needle, i + needle.length);
  }
  return { matches: out, capped: false };
}

function findAllSlow(text: string, query: string, caseSensitive: boolean): { matches: Match[]; capped: boolean } {
  const out: Match[] = [];
  const q = caseSensitive ? query : query.toLowerCase();
  let i = 0;
  while (i < text.length) {
    const slice = caseSensitive ? text.slice(i, i + query.length) : text.slice(i, i + query.length).toLowerCase();
    if (slice === q) {
      if (out.length >= MAX_MATCHES) return { matches: out, capped: true };
      out.push({ from: i, to: i + query.length });
      i += query.length;
    } else i++;
  }
  return { matches: out, capped: false };
}

/** The match to go to from a position: the first one that starts at or after it (or the one before it, going back), wrapping round. -1 if there are none. */
export function matchFrom(matches: Match[], pos: number, backwards = false): number {
  if (!matches.length) return -1;
  if (!backwards) {
    const i = matches.findIndex((m) => m.from >= pos);
    return i < 0 ? 0 : i;
  }
  for (let i = matches.length - 1; i >= 0; i--) if ((matches[i] as Match).to <= pos) return i;
  return matches.length - 1;
}
