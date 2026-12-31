import { applyBulk, type FileEdit } from './bulk';
import { mapFrontmatterListItems } from './frontmatter';
import type { VaultIndex } from './index';
import type { VaultStorage } from './storage';
import { tagCounts } from './vocabulary';

/**
 * Looking after the tags of a vault: rename one, merge several into one, delete one, and spot tags that look alike. A tag lives
 * in two places in a note, the `tags:` list in the front matter and `#tag` words in the text, and a change touches both. It
 * is worked out first and shown as the lines that would change; nothing is written until it is applied, and the same edits
 * reversed give Undo. A tag is not case sensitive here, so `#Launch` and `#launch` are one tag; a rename writes the new
 * spelling wherever any spelling of the old one stands.
 */

/** A tag as it is kept: no `#`, spaces as `-`, lower case. */
export const normTag = (s: string): string => s.trim().replace(/^#+/, '').trim().replace(/\s+/g, '-').toLowerCase();

/**
 * `nested` renames the tags under each one renamed as well: with `a` becoming `x`, `a/b` becomes `x/b` and `a/b/c` becomes `x/b/c`. A tag is
 * nested by a `/` in its name, and only the tags that are written somewhere in the notes are touched.
 */
export type TagChange = { kind: 'rename'; from: string[]; to: string; nested?: boolean } | { kind: 'delete'; tags: string[] };

/** The tags in the vault that sit under any of these (`a/b` is under `a`), without the ones named themselves, in name order. */
export function nestedTags(index: VaultIndex, under: readonly string[]): string[] {
  const roots = under.map(normTag).filter(Boolean);
  const named = new Set(roots);
  return tagCounts(index)
    .map((r) => r.tag)
    .filter((t) => !named.has(t) && roots.some((r) => t.startsWith(`${r}/`)))
    .sort();
}

/** Why a change cannot be made, or null. */
export function checkTagChange(c: TagChange): string | null {
  if (c.kind === 'delete') return c.tags.length ? null : 'Pick a tag.';
  if (!c.from.length) return 'Pick a tag.';
  const to = normTag(c.to);
  if (!to) return 'Type the new tag.';
  if (!/^[\w/-]*[A-Za-z_][\w/-]*$/.test(to)) return 'A tag is letters, digits, - _ and /, with at least one letter.';
  return null;
}

const FENCE = /^\s*(```|~~~)/;
const TAG = /(^|\s)#([\w/-]*[A-Za-z_][\w/-]*)(?![\w/-]|:\d)/g;

/** The note's text with the tags changed: `from` (lower case) becomes `to`, or is taken away when `to` is null. Anything else is left exactly as it was. */
export function retagText(text: string, from: ReadonlySet<string>, to: string | null | ((tag: string) => string | null)): string {
  const target = (tag: string): string | null => (typeof to === 'function' ? to(tag) : to);
  let out = mapFrontmatterListItems(text, 'tags', (item) => {
    const n = normTag(item);
    return from.has(n) ? target(n) : item;
  });
  const lines = out.split('\n');
  let i = 0;
  if ((lines[0] ?? '').replace(/\r$/, '') === '---') {
    const close = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\r?$/.test(l));
    if (close > 0) i = close + 1;
  }
  let fence = false;
  for (; i < lines.length; i++) {
    const line = lines[i] as string;
    if (FENCE.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence || !line.includes('#')) continue;
    // Words in `code` are not tags.
    const codeSpans: [number, number][] = [];
    for (const m of line.matchAll(/`[^`]*`/g)) codeSpans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
    const inCode = (p: number): boolean => codeSpans.some(([a, b]) => p >= a && p < b);
    let result = '';
    let last = 0;
    for (const m of line.matchAll(TAG)) {
      const lead = m[1] ?? '';
      const at = (m.index ?? 0) + lead.length;
      if (inCode(at) || !from.has((m[2] ?? '').toLowerCase())) continue;
      const next = target((m[2] ?? '').toLowerCase());
      if (next !== null) {
        result += line.slice(last, at) + `#${next}`;
        last = at + 1 + (m[2] ?? '').length;
      } else {
        // The word goes, and one space with it (the one before it, or the one after if it starts the line).
        const start = lead ? at - 1 : at;
        const end = at + 1 + (m[2] ?? '').length;
        const after = lead || line[end] !== ' ' ? 0 : 1;
        result += line.slice(last, start);
        last = end + after;
      }
    }
    if (last > 0) lines[i] = result + line.slice(last);
  }
  out = lines.join('\n');
  return out;
}

/** The notes a change touches, with the lines before and after, worked out from the files now. Writes nothing. */
export async function planTagChange(storage: VaultStorage, index: VaultIndex, c: TagChange): Promise<FileEdit[]> {
  const bad = checkTagChange(c);
  if (bad) throw new Error(bad);
  const named = (c.kind === 'rename' ? c.from : c.tags).map(normTag);
  const nested = c.kind === 'rename' && c.nested ? nestedTags(index, named) : [];
  const from = new Set([...named, ...nested]);
  const dest = c.kind === 'rename' ? normTag(c.to) : null;
  // A tag under a renamed one keeps the rest of its name: `a/b` under `a` going to `x` becomes `x/b`.
  const roots = [...named].sort((a, b) => b.length - a.length);
  const to =
    dest === null
      ? null
      : (tag: string): string => {
          const root = roots.find((r) => tag === r || tag.startsWith(`${r}/`));
          return root && tag !== root ? `${dest}${tag.slice(root.length)}` : dest;
        };
  const edits: FileEdit[] = [];
  const paths = [...index.notes.values()]
    .filter((n) => n.tags.some((t) => from.has(t)))
    .map((n) => n.path)
    .sort();
  for (const path of paths) {
    const before = await storage.read(path);
    const after = retagText(before, from, to);
    if (after === before) continue;
    const a = before.split('\n');
    const b = after.split('\n');
    let s = 0;
    while (s < a.length && s < b.length && a[s] === b[s]) s++;
    let changed = 0;
    for (let n = 0; n < Math.max(a.length, b.length); n++) if (a[n] !== b[n]) changed++;
    edits.push({ path, before, after, tasks: changed, line: s + 1, was: (a[s] ?? '').replace(/\r$/, ''), now: (b[s] ?? '').replace(/\r$/, '') });
  }
  return edits;
}

/** Write the planned edits (or, with 'back', undo them). A note that changed since the plan stops everything after it, and nothing is overwritten. */
export const applyTagChange = applyBulk;

export interface TagRow {
  tag: string;
  /** Notes (and task notes) that carry it. */
  count: number;
}

/** Every tag with how many notes use it, most used first. */
export function tagRows(index: VaultIndex): TagRow[] {
  return tagCounts(index);
}

/** What makes two tags look alike: lower case with the separators and a plural `s` taken away (`Launch-Plan`, `launch_plan` and `launchplans`). */
export const likeness = (tag: string): string => tag.replace(/[-_/\s]+/g, '').replace(/(?<=[a-z]{3,})(?:es|s)$/, '');

/** Groups of two or more tags that look alike, the most used tag first in each, and the groups with most notes first. */
export function lookAlikes(rows: TagRow[]): TagRow[][] {
  const by = new Map<string, TagRow[]>();
  for (const r of rows) {
    const k = likeness(r.tag);
    if (!k) continue;
    by.set(k, [...(by.get(k) ?? []), r]);
  }
  return [...by.values()]
    .filter((g) => g.length > 1)
    .map((g) => [...g].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)))
    .sort((a, b) => b.reduce((n, r) => n + r.count, 0) - a.reduce((n, r) => n + r.count, 0));
}
