import { addMissingColonSpaces } from './fmfix';
import { planLinkFixes, type LinkFix } from './fixes';
import type { VaultIndex } from './index';
import { isIgnored } from './health';
import type { Note } from './parse';
import type { VaultStorage } from './storage';
import type { ChangeResult } from './writeback';

/**
 * The advice-only Vault health checks, each worked out from the notes already in memory and only when the screen is open (they are not
 * part of the count on the navigation badge). Nothing here changes a file. The one fix (`fixFrontmatterSpaces`) and the fix-all for
 * missing pictures (`planEmbedFixes`) are separate, guarded and shown as exact lines first.
 */

/** The text of a note after its frontmatter. */
export function bodyOf(text: string): string {
  const lines = text.split('\n');
  if ((lines[0] ?? '').replace(/\r$/, '') !== '---') return text;
  for (let i = 1; i < lines.length; i++) {
    const t = (lines[i] ?? '').replace(/\r$/, '');
    if (t === '---' || t === '...') return lines.slice(i + 1).join('\n');
  }
  return text;
}

/**
 * A note with nothing in it: no body, or only headings and blank lines, and no link, picture or task. A folder's `index`, a task note
 * (its title is its content), and a note that says `health: ignore` are not listed.
 */
export function emptyNotes(index: VaultIndex): string[] {
  const out: string[] = [];
  for (const n of index.notes.values()) {
    if (isIgnored(n) || n.fileTask || n.name.toLowerCase() === 'index') continue;
    if (n.links.length || n.embeds.length || n.tasks.length || n.followups.length) continue;
    if (
      bodyOf(n.text)
        .split('\n')
        .some((l) => l.trim() && !/^#{1,6}(\s|$)/.test(l.trim()))
    )
      continue;
    out.push(n.path);
  }
  return out.sort();
}

/** Notes whose whole file is byte for byte the same as another's, in groups, skipping empty ones (those are in `emptyNotes`). */
export function sameContent(index: VaultIndex): string[][] {
  const by = new Map<string, Note[]>();
  for (const n of index.notes.values()) {
    if (isIgnored(n) || !n.text.trim()) continue;
    const list = by.get(n.hash);
    if (list) list.push(n);
    else by.set(n.hash, [n]);
  }
  return [...by.values()]
    .filter((g) => g.length > 1 && g.every((n) => n.text === (g[0] as Note).text))
    .map((g) => g.map((n) => n.path).sort())
    .sort((a, b) => (a[0] as string).localeCompare(b[0] as string));
}

export interface BrokenFrontmatter {
  path: string;
  message: string;
  /** The lines that only miss the space after the colon, which can be fixed in one click. */
  fixLines: number[];
}

/** Notes whose frontmatter cannot be read as YAML: the note opens and reads as plain text, but its fields are ignored. */
export function brokenFrontmatter(index: VaultIndex): BrokenFrontmatter[] {
  const out: BrokenFrontmatter[] = [];
  for (const n of index.notes.values()) {
    if (!n.frontmatterError || isIgnored(n)) continue;
    out.push({ path: n.path, message: n.frontmatterError, fixLines: n.frontmatterFixLines ?? [] });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Add the missing space after a colon in a note's frontmatter (`series:Weekly` becomes `series: Weekly`), guarded by the file's modified time. */
export async function fixFrontmatterSpaces(storage: VaultStorage, index: VaultIndex, path: string): Promise<ChangeResult> {
  const stat = await storage.stat(path);
  const text = await storage.read(path);
  const next = addMissingColonSpaces(text);
  if (next === text) return { path, line: 1, before: '', after: '', written: false };
  const a = text.split('\n');
  const b = next.split('\n');
  const at = a.findIndex((l, i) => l !== b[i]);
  await storage.write(path, next, stat.mtime);
  await index.refreshFile(path);
  return { path, line: at + 1, before: (a[at] ?? '').replace(/\r$/, ''), after: (b[at] ?? '').replace(/\r$/, ''), written: true };
}

/** Notes that use both kinds of line ending. The app keeps whichever a file uses and never converts it, so this is only to tell you. */
export function mixedLineEndings(index: VaultIndex): string[] {
  const out: string[] = [];
  for (const n of index.notes.values()) {
    if (isIgnored(n) || !n.text.includes('\r\n')) continue;
    if (/(^|[^\r])\n/.test(n.text)) out.push(n.path);
  }
  return out.sort();
}

export interface OldTask {
  id: string;
  path: string;
  line: number;
  title: string;
  created: string;
  days: number;
}

const DAY = 86400000;
const dayNumber = (iso: string): number => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);

/** Open tasks that say they were added more than `days` days ago, oldest first. A task with no created date is not counted. */
export function oldOpenTasks(index: VaultIndex, today: string, days = 90): OldTask[] {
  const now = dayNumber(today);
  const out: OldTask[] = [];
  for (const t of index.tasks()) {
    if (t.done || !t.created) continue;
    const age = now - dayNumber(t.created);
    if (Number.isFinite(age) && age > days) out.push({ id: t.id, path: t.path, line: t.line, title: t.title, created: t.created, days: age });
  }
  return out.sort((a, b) => b.days - a.days || a.id.localeCompare(b.id));
}

/** The safe fixes for missing pictures and files: each that has exactly one unused file of the same name, as the exact line before and after. */
export function planEmbedFixes(index: VaultIndex, missing: { from: string; line: number; target: string; suggestionPath?: string }[]): LinkFix[] {
  return planLinkFixes(
    index,
    missing.map((m) => ({ ...m, kind: 'md' as const })),
  );
}
