/**
 * A three-way merge of text by lines, for a note that was edited in this tab and also changed on disk since it was last read.
 * `base` is what this tab last read or saved, `ours` is what is in the editor, `theirs` is what is on disk now.
 *
 * Changes that touch different parts of the note are combined. If both sides changed the same lines (or lines right next to each
 * other) differently, nothing is merged and null is returned, so the caller can ask. The merge is deliberately cautious: when in
 * doubt it gives up rather than guess.
 */

interface Hunk {
  /** First base line replaced, and the line after the last one (so s === e is an insertion). */
  s: number;
  e: number;
  lines: string[];
}

/** The longest comparison worked out. Beyond this the merge gives up instead of freezing a phone. */
const MAX_CELLS = 4_000_000;

/** What changed between two lists of lines, as replacements of runs of the first. Null if it is too big to compare. */
function hunks(a: string[], b: string[]): Hunk[] | null {
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let ea = a.length;
  let eb = b.length;
  while (ea > p && eb > p && a[ea - 1] === b[eb - 1]) {
    ea--;
    eb--;
  }
  const n = ea - p;
  const m = eb - p;
  if (n === 0 && m === 0) return [];
  if (n === 0 || m === 0) return [{ s: p, e: ea, lines: b.slice(p, eb) }];
  if ((n + 1) * (m + 1) > MAX_CELLS) return null;
  // Length of the longest common run of lines from here on, for every pair of positions in the middle.
  const w = m + 1;
  const t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = a[p + i] === b[p + j] ? (t[(i + 1) * w + j + 1] as number) + 1 : Math.max(t[(i + 1) * w + j] as number, t[i * w + j + 1] as number);
    }
  }
  const out: Hunk[] = [];
  let i = 0;
  let j = 0;
  let open: Hunk | undefined;
  const close = (): void => {
    if (open) out.push(open);
    open = undefined;
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[p + i] === b[p + j]) {
      close();
      i++;
      j++;
    } else if (j < m && (i === n || (t[i * w + j + 1] as number) >= (t[(i + 1) * w + j] as number))) {
      open ??= { s: p + i, e: p + i, lines: [] };
      open.lines.push(b[p + j] as string);
      j++;
    } else {
      open ??= { s: p + i, e: p + i, lines: [] };
      open.e = p + i + 1;
      i++;
    }
  }
  close();
  return out;
}

const same = (x: Hunk, y: Hunk): boolean => x.s === y.s && x.e === y.e && x.lines.length === y.lines.length && x.lines.every((l, k) => l === y.lines[k]);

/** The merged text, or null if the two sets of changes overlap, touch, or are too large to compare. */
export function merge3(base: string, ours: string, theirs: string): string | null {
  if (ours === theirs) return ours;
  if (ours === base) return theirs;
  if (theirs === base) return ours;
  const b = base.split('\n');
  const mine = hunks(b, ours.split('\n'));
  const other = hunks(b, theirs.split('\n'));
  if (!mine || !other) return null;
  const all = [...mine.map((h) => ({ h, mine: true })), ...other.map((h) => ({ h, mine: false }))].sort((x, y) => x.h.s - y.h.s || x.h.e - y.h.e);
  const out: string[] = [];
  let at = 0;
  let last: { h: Hunk; mine: boolean } | undefined;
  for (const cur of all) {
    if (last && cur.mine !== last.mine && cur.h.s <= last.h.e) {
      // Both sides changed this spot. Fine only if they changed it the same way.
      if (same(cur.h, last.h)) continue;
      return null;
    }
    out.push(...b.slice(at, cur.h.s), ...cur.h.lines);
    at = cur.h.e;
    last = cur;
  }
  out.push(...b.slice(at));
  return out.join('\n');
}
