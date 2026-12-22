import { fieldOf, listOf } from './fields';
import { attachmentPlan, fileResolver, importAttachments, retargetFileLinks } from './import-attachments';
import type { VaultIndex } from './index';
import { applyMove, cleanFolder, planMove } from './move';
import type { ListOptions, VaultStorage } from './storage';
import { planTend, tendNote, type TendOptions } from './tend';
import { peopleNames, projectNames, tagNames, valueNames } from './vocabulary';
import type { ChangeResult } from './writeback';

/**
 * Bringing a pile of notes in from somewhere else (SilverBullet, say), with a person or a tool deciding what each one is.
 * The decisions are written down first, in a manifest: one row per note with its type, project, tags, people and the folder it
 * should end up in. The manifest is checked against what the vault already uses (nothing is written), then applied through
 * the same guarded edits the app uses to tend and move a note: the smallest change to the front matter, links that would
 * break are rewritten, history follows a move, and a note that changed on disk is skipped. The folder only says where the
 * notes sit now (the staging folder) and where they go; what a note is comes from the metadata written into it.
 */

export type Confidence = 'high' | 'medium' | 'low';

export interface ImportEntry {
  /** The note, as a path in the vault (inside the staging folder to start with). */
  path: string;
  type?: string;
  project?: string;
  tags?: string[];
  people?: string[];
  /** Where to move it. Empty leaves it where it is. */
  folder?: string;
  confidence?: Confidence;
  reason?: string;
}

const TYPE = /^[a-z][a-z0-9-]*$/;
const CONFIDENCE = new Set(['high', 'medium', 'low']);
/** Types the app has built-in behaviour for, always allowed without a warning. */
const BUILT_IN_TYPES = ['note', 'person', 'meeting', 'topic', 'task', 'journal', 'project'];

const word = (s: string): string => s.trim().toLowerCase().replace(/^[#@]/, '').replace(/\s+/g, '-');

/** Read a manifest. An empty string, an empty list or a missing key all mean "no decision". Every problem is reported at once. */
export function parseManifest(json: string): ImportEntry[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (e) {
    throw new Error(`The manifest is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const rows = Array.isArray(data) ? data : (data as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(rows)) throw new Error('The manifest must be a list of rows (or an object with an "entries" list).');
  const problems: string[] = [];
  const seen = new Set<string>();
  const out: ImportEntry[] = [];
  rows.forEach((raw, i) => {
    const at = `row ${i + 1}`;
    if (!raw || typeof raw !== 'object') return void problems.push(`${at} is not an object`);
    const r = raw as Record<string, unknown>;
    const path = typeof r.path === 'string' ? r.path.trim() : '';
    if (!path || path.startsWith('/') || path.split('/').some((p) => p === '..' || p === '.')) return void problems.push(`${at} has no usable path`);
    if (seen.has(path.toLowerCase())) return void problems.push(`${path} appears twice`);
    seen.add(path.toLowerCase());
    const entry: ImportEntry = { path };
    const text = (k: string): string | undefined => (typeof r[k] === 'string' && (r[k] as string).trim() ? (r[k] as string).trim() : undefined);
    const list = (k: string): string[] | undefined => {
      const v = r[k];
      if (v === undefined || v === null || v === '') return undefined;
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
        problems.push(`${path}: ${k} must be a list of text`);
        return undefined;
      }
      const items = v.map((x) => (x as string).trim()).filter(Boolean);
      return items.length ? items : undefined;
    };
    const type = text('type')?.toLowerCase();
    if (type) {
      if (!TYPE.test(type)) problems.push(`${path}: type "${type}" must be one lower-case word`);
      else entry.type = type;
    }
    const project = text('project');
    if (project) entry.project = project;
    const tags = list('tags');
    if (tags) entry.tags = tags.map((t) => t.replace(/^#/, '').replace(/\s+/g, '-'));
    const people = list('people');
    if (people) entry.people = people.map((p) => p.replace(/^@/, ''));
    const folder = text('folder');
    if (folder) {
      try {
        const clean = cleanFolder(folder);
        if (clean) entry.folder = clean;
      } catch (e) {
        problems.push(`${path}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const conf = text('confidence')?.toLowerCase();
    if (conf) {
      if (CONFIDENCE.has(conf)) entry.confidence = conf as Confidence;
      else problems.push(`${path}: confidence must be high, medium or low`);
    }
    const reason = text('reason');
    if (reason) entry.reason = reason;
    out.push(entry);
  });
  if (problems.length) throw new Error(`The manifest has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n- ${problems.join('\n- ')}`);
  return out;
}

/** A storage that does not show a folder, so an index built on it is "the vault as it was before the import". */
export class HideFolder implements VaultStorage {
  private prefix: string;
  constructor(
    private inner: VaultStorage,
    folder: string,
  ) {
    this.prefix = `${folder.replace(/\/+$/, '')}/`;
  }
  async list(opts?: ListOptions): Promise<import('./storage').FileEntry[]> {
    return (await this.inner.list(opts)).filter((f) => !f.path.startsWith(this.prefix));
  }
  stat: VaultStorage['stat'] = (p) => this.inner.stat(p);
  read: VaultStorage['read'] = (p) => this.inner.read(p);
  listDir: VaultStorage['listDir'] = (d) => this.inner.listDir(d);
  remove: VaultStorage['remove'] = (p, m) => this.inner.remove(p, m);
  create: VaultStorage['create'] = (p, c) => this.inner.create(p, c);
  readBinary: VaultStorage['readBinary'] = (p) => this.inner.readBinary(p);
  createBinary: VaultStorage['createBinary'] = (p, b) => this.inner.createBinary(p, b);
  write: VaultStorage['write'] = (p, c, m) => this.inner.write(p, c, m);
  createFolder: VaultStorage['createFolder'] = (p) => this.inner.createFolder(p);
}

/** The notes inside a folder (and its sub-folders), in path order. The folder only selects them; it gives them no meaning. */
export function notesIn(index: VaultIndex, folder: string): string[] {
  const prefix = `${folder.replace(/\/+$/, '')}/`;
  return [...index.notes.keys()].filter((p) => p.startsWith(prefix)).sort((a, b) => a.localeCompare(b));
}

/** What the vault already uses, as Markdown that can be handed to the person or tool deciding the rows. */
export function taxonomyReport(index: VaultIndex): string {
  const lines: string[] = ['# What the vault already uses', ''];
  const types = valueNames(index, 'type');
  lines.push('## Types', '', ...types.map((t) => `- ${t.name} (${t.count})`), '');
  const tags = tagNames(index);
  lines.push(`## Tags (${tags.length}; most used first)`, '', ...tags.slice(0, 200).map((t) => `- ${t.name} (${t.count})`));
  if (tags.length > 200) lines.push(`- … and ${tags.length - 200} more`);
  lines.push('');
  lines.push('## Projects', '', ...projectNames(index).map((p) => `- ${p.name}`), '');
  const people = peopleNames(index);
  lines.push(`## People (${people.length}; lower case, dashes for spaces)`, '', ...people.slice(0, 200).map((p) => `- ${p.name} (${p.count})`), '');
  const byFolder = new Map<string, string[]>();
  for (const n of index.notes.values()) {
    const dir = n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : '(top level)';
    byFolder.set(dir, [...(byFolder.get(dir) ?? []), n.title]);
  }
  lines.push(
    '## Folders (where notes of each kind sit today)',
    '',
    ...[...byFolder]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([d, titles]) => `- ${d}: ${titles.length} notes, for example ${titles.slice(0, 3).join('; ')}`),
    '',
  );
  return lines.join('\n');
}

/** A manifest with one empty row for each note, to be filled in. The title is only there to help; it is ignored on reading. */
export function manifestTemplate(index: VaultIndex, paths: string[]): object[] {
  return paths.map((path) => ({
    path,
    title: index.notes.get(path)?.title ?? '',
    type: '',
    project: '',
    tags: [],
    people: [],
    folder: '',
    confidence: '',
    reason: '',
  }));
}

export interface EntryCheck {
  path: string;
  /** Why this row cannot be applied. */
  problems: string[];
  /** Worth a look, but not a reason to stop. */
  warnings: string[];
  /** Tags, projects, people and types the vault does not use yet. */
  newTerms: { kind: 'type' | 'tag' | 'project' | 'person'; name: string }[];
  /** The first line the tending changes, before and after. */
  edit?: { before: string; after: string; lines: number };
  /** Files the note points at that are copied to the attachments folder, and links to files that are not in the vault. */
  attachments?: { copy: number; missing: string[] };
  /** Where the note would move, and how many links in other notes are rewritten when it does. */
  move?: { to: string; links: number };
}

const tendOptions = (e: ImportEntry): TendOptions => ({ type: e.type, project: e.project, tags: e.tags, people: e.people });
const hasTending = (e: ImportEntry): boolean => !!(e.type || e.project || e.tags?.length || e.people?.length);

/**
 * What applying each row would do, checked against `vocab` (an index of the vault without the notes being imported) and against
 * `index` (the whole vault). Reads files and writes nothing.
 */
export async function checkEntries(
  storage: VaultStorage,
  index: VaultIndex,
  vocab: VaultIndex,
  entries: ImportEntry[],
  staging?: string,
): Promise<EntryCheck[]> {
  const resolve = staging ? fileResolver(index, staging) : undefined;
  const known = {
    type: new Set([...BUILT_IN_TYPES, ...valueNames(vocab, 'type').map((x) => x.name.toLowerCase())]),
    tag: new Set(tagNames(vocab).map((x) => word(x.name))),
    project: new Set(projectNames(vocab).map((x) => x.name.toLowerCase())),
    person: new Set(peopleNames(vocab).map((x) => word(x.name))),
  };
  const out: EntryCheck[] = [];
  for (const e of entries) {
    const c: EntryCheck = { path: e.path, problems: [], warnings: [], newTerms: [] };
    out.push(c);
    const note = index.notes.get(e.path);
    if (!note) {
      c.problems.push('not found in the vault (already moved, or the path is wrong)');
      continue;
    }
    if (e.confidence === 'low') c.warnings.push('low confidence: skipped unless low-confidence rows are included');
    const fresh = (kind: 'type' | 'tag' | 'project' | 'person', name: string, key: string): void => {
      if (!known[kind].has(key)) c.newTerms.push({ kind, name });
    };
    if (e.type) fresh('type', e.type, e.type);
    if (e.project) fresh('project', e.project, e.project.toLowerCase());
    for (const t of e.tags ?? []) fresh('tag', t, word(t));
    for (const p of e.people ?? []) fresh('person', p, word(p));
    if (note.type && e.type && note.type !== e.type) c.warnings.push(`already says type: ${note.type}, which is kept`);
    const had = listOf(fieldOf(note.frontmatter, 'project')?.value);
    if (e.project && had.length && !had.some((p) => p.toLowerCase() === e.project?.toLowerCase()))
      c.warnings.push(`already in project ${had.join(', ')}; ${e.project} is added`);
    if ([...index.notes.values()].some((n) => n.path !== e.path && n.name.toLowerCase() === note.name.toLowerCase()))
      c.warnings.push(`another note is also named "${note.name}", so links by name to it are ambiguous`);
    if (resolve) {
      const found = attachmentPlan(e.path, await storage.read(e.path), resolve);
      const files = new Set(found.found.filter((f) => !f.file.startsWith('_attachments/')).map((f) => f.file));
      if (files.size || found.missing.length) c.attachments = { copy: files.size, missing: [...new Set(found.missing)] };
      for (const m of c.attachments?.missing ?? []) c.warnings.push(`points at ${m}, which is not in the vault, so it is left as it is`);
    }
    if (hasTending(e)) {
      const plan = await planTend(storage, index, [e.path], tendOptions(e), 1);
      const item = plan.items[0];
      if (item) c.edit = { before: item.before, after: item.after, lines: item.added };
    }
    if (e.folder) {
      try {
        const plan = planMove(index, e.path, e.folder);
        c.move = { to: plan.to, links: plan.inbound.length + plan.outbound.length };
        for (const w of plan.warnings) c.warnings.push(w);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg !== 'It is already in that folder.') c.problems.push(msg);
      }
    }
  }
  // Two rows moving to the same place would collide with each other.
  const target = new Map<string, string>();
  for (const c of out) {
    if (!c.move) continue;
    const key = c.move.to.toLowerCase();
    const other = target.get(key);
    if (other) c.problems.push(`${other} is also moving to ${c.move.to}`);
    else target.set(key, c.path);
  }
  return out;
}

export interface ApplyOptions {
  /** Also apply rows marked low confidence. */
  includeLow?: boolean;
  /** Stop after this many rows have been applied. */
  limit?: number;
  /** The staging folder. Given, the files the notes point at are copied to the attachments folder first; `attachments: false` turns that off. */
  staging?: string;
  attachments?: boolean;
}

export interface ApplyReport {
  applied: { path: string; to?: string; changes: ChangeResult[] }[];
  skipped: { path: string; reason: string }[];
}

/**
 * Apply the rows: tend each note (type, project, tags, people), then move it to its folder with the links that would break
 * rewritten. Each row is done on its own, so one that cannot be (a note that changed on disk, a name already taken) is reported
 * and the rest go on. Run it again after a failure: a row already done changes nothing.
 */
export async function applyEntries(storage: VaultStorage, index: VaultIndex, entries: ImportEntry[], opts: ApplyOptions = {}): Promise<ApplyReport> {
  const report: ApplyReport = { applied: [], skipped: [] };
  const copies = new Map<string, string>();
  for (const e of entries) {
    if (opts.limit !== undefined && report.applied.length >= opts.limit) break;
    if (e.confidence === 'low' && !opts.includeLow) {
      report.skipped.push({ path: e.path, reason: 'low confidence' });
      continue;
    }
    if (!index.notes.has(e.path)) {
      report.skipped.push({ path: e.path, reason: 'not found in the vault (already moved, or the path is wrong)' });
      continue;
    }
    try {
      const changes: ChangeResult[] = [];
      if (hasTending(e)) {
        const r = await tendNote(storage, index, e.path, tendOptions(e));
        if (r.written) changes.push(r);
      }
      // Files first, while the note is still where its links are written from; the move then keeps them pointing right.
      if (opts.staging && opts.attachments !== false)
        changes.push(...(await importAttachments(storage, index, e.path, fileResolver(index, opts.staging), copies)));
      let to: string | undefined;
      if (e.folder) {
        try {
          const plan = planMove(index, e.path, e.folder);
          const done = await applyMove(storage, index, plan, new Set(plan.inbound.map((x) => x.id)));
          changes.push(...done.changes);
          to = done.to;
          if (opts.staging && opts.attachments !== false) changes.push(...(await retargetFileLinks(storage, index, e.path, done.to)));
        } catch (err) {
          if (!(err instanceof Error) || err.message !== 'It is already in that folder.') throw err;
        }
      }
      report.applied.push({ path: e.path, to, changes });
    } catch (err) {
      report.skipped.push({ path: e.path, reason: err instanceof Error ? err.message : String(err) });
    }
  }
  return report;
}
