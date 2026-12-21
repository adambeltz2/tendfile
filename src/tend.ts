import type { VaultIndex } from './index';
import { frontmatterText, setFrontmatterField, setProjects, addFrontmatterListItem } from './frontmatter';
import { fieldOf, listOf } from './fields';
import type { VaultStorage } from './storage';
import type { ChangeResult } from './writeback';

/**
 * Tending: saying what a note is and how it relates, for one note or many. It writes only the metadata chosen (`type`,
 * `project`, tags) through the same guarded edit as filing, and never moves or renames anything. A folder is only a handy
 * way to pick many notes; once a note says what it is, the folder is irrelevant.
 */
export interface TendOptions {
  /** A `type:` value. Written only for notes that have none, so tending never overwrites what a note already says. `task` also adds `status: todo` when there is none. */
  type?: string;
  project?: string;
  tags?: string[];
  /** Names added to `people:` (written as given, never twice). */
  people?: string[];
}

/**
 * The note's text after saying what it is from its Properties: `type:` is written (replacing the one it has, or filling the
 * empty one), and a task also gets `status: todo` when it has none, since a task note needs both. Nothing else changes.
 * A value that is not a plain word is refused (the text comes back as it was).
 */
export function retypeText(text: string, type: string): string {
  const t = type.trim().toLowerCase();
  if (!/^[a-z][a-z0-9-]*$/.test(t)) return text;
  let next = setFrontmatterField(text, 'type', t);
  if (t === 'task' && !/^status\s*:/m.test(frontmatterText(next) ?? '')) next = setFrontmatterField(next, 'status', 'todo');
  return next;
}

/** The text of one note after tending, worked out from its text and written nowhere. */
export function tendText(text: string, opts: TendOptions, existing: { type?: string; projects: string[] }): { changed: boolean; next: string } {
  let next = text;
  const type = (opts.type ?? '').trim().toLowerCase();
  if (type && /^[a-z][a-z0-9-]*$/.test(type) && !(existing.type ?? '').trim()) {
    next = setFrontmatterField(next, 'type', type);
    // A task note needs a status as well as the type, or Tasks would still not list it.
    if (type === 'task' && !/^status\s*:/m.test(frontmatterText(next) ?? '')) next = setFrontmatterField(next, 'status', 'todo');
  }
  if (opts.project && !existing.projects.some((x) => x.toLowerCase() === opts.project?.toLowerCase()))
    next = setProjects(next, [...existing.projects, opts.project]);
  for (const t of opts.tags ?? []) {
    const tag = t.replace(/^#/, '').trim().replace(/\s+/g, '-');
    if (tag) next = addFrontmatterListItem(next, 'tags', tag);
  }
  for (const p of opts.people ?? []) {
    const name = p.replace(/^@/, '').trim();
    if (name) next = addFrontmatterListItem(next, 'people', name);
  }
  return { changed: next !== text, next };
}

export interface TendPlanItem {
  path: string;
  title: string;
  /** The first line that changes, before and after, as the readout will show it. */
  before: string;
  after: string;
  /** How many lines are added. */
  added: number;
}

/**
 * Tend one note: write what changes (and only that) and refresh the index. The write is guarded by the modified time, so a
 * note that changed on disk raises `ConflictError` instead of being overwritten.
 */
export async function tendNote(storage: VaultStorage, index: VaultIndex, path: string, opts: TendOptions): Promise<ChangeResult> {
  const stat = await storage.stat(path);
  const text = await storage.read(path);
  const note = index.notes.get(path);
  const { changed, next } = note
    ? tendText(text, opts, { type: note.type, projects: listOf(fieldOf(note.frontmatter, 'project')?.value) })
    : { changed: false, next: text };
  if (changed) await index.refreshFile(path, { text: next, entry: await storage.write(path, next, stat.mtime) });
  else await index.refreshFile(path);
  const a = text.split('\n');
  const b = next.split('\n');
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  return { path, line: s + 1, before: a[s] ?? '', after: b[s] ?? '', written: changed };
}

/** What tending these notes would change. Reads each file and writes nothing. Only the first `limit` are worked out in full. */
export async function planTend(
  storage: VaultStorage,
  index: VaultIndex,
  paths: string[],
  opts: TendOptions,
  limit = 5,
): Promise<{ items: TendPlanItem[]; total: number }> {
  const items: TendPlanItem[] = [];
  for (const path of paths.slice(0, limit)) {
    const note = index.notes.get(path);
    if (!note) continue;
    const text = await storage.read(path);
    const { changed, next } = tendText(text, opts, { type: note.type, projects: listOf(fieldOf(note.frontmatter, 'project')?.value) });
    if (!changed) continue;
    const a = text.split('\n');
    const b = next.split('\n');
    let s = 0;
    while (s < a.length && s < b.length && a[s] === b[s]) s++;
    items.push({ path, title: note.title, before: a[s] ?? '', after: b[s] ?? '', added: b.length - a.length });
  }
  return { items, total: paths.length };
}

/**
 * Tend many notes. Each write is guarded on its own: a note that changed on disk is skipped and reported, and the rest are
 * still done. Returns what changed for each note written, so the readout can show the exact lines.
 */
export async function tendMany(
  storage: VaultStorage,
  index: VaultIndex,
  paths: string[],
  opts: TendOptions,
): Promise<{ done: ChangeResult[]; skipped: { path: string; reason: string }[] }> {
  const done: ChangeResult[] = [];
  const skipped: { path: string; reason: string }[] = [];
  for (const path of paths) {
    try {
      const r = await tendNote(storage, index, path, opts);
      if (r.written) done.push(r);
    } catch (e) {
      skipped.push({ path, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  return { done, skipped };
}
