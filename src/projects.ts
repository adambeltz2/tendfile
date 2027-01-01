import { normalizeDate } from './fields';
import { setFrontmatterField } from './frontmatter';
import { dirname, type TaskItem, type VaultIndex } from './index';
import type { Note } from './parse';
import { byPriority } from './priority';
import { daysBetween } from './meetings';
import { addDays, notStarted } from './query';
import { localDateOf } from './dates';
import type { VaultStorage } from './storage';
import type { ChangeResult } from './writeback';

/**
 * Projects, as the first Notebook app had them: a note with `active` or `sortOrder` in its
 * frontmatter (or `type: project`). Active projects are numbered 1 to N in sortOrder.
 */
export interface Project {
  path: string;
  title: string;
  active: boolean;
  sortOrder?: number;
  /** 1 to N across active projects, in sort order. */
  number?: number;
  preview: string;
  openTasks: number;
  followups: number;
}

function isProject(n: Note): boolean {
  const fm = n.frontmatter;
  return fm.active !== undefined || fm.sortOrder !== undefined || n.type === 'project';
}

function isActive(n: Note): boolean {
  const a = n.frontmatter.active;
  return !(a === false || String(a).toLowerCase() === 'false');
}

const slug = (v: unknown): string =>
  String(v)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** What a `project:` search value points at: a note belongs by its own `project:`, a task also by `+name` on its line. */
export interface ProjectScope {
  note(path: string): boolean;
  task(t: { path: string; projects?: string[] }): boolean;
}

/**
 * The notes and tasks of the project (or projects) a search value names: the title, folder or file name, case and punctuation
 * aside. It is the same rule as the project page, so a meeting that says `project: Website relaunch` is found wherever it sits.
 * A value that names no project matches only notes that say `project:` with that name.
 */
export function projectScope(index: VaultIndex, value: string): ProjectScope {
  const want = slug(value.replace(/"/g, ''));
  const paths = new Set<string>();
  for (const [path, list] of scopes(index)) {
    const n = index.notes.get(path);
    if (n && projectNames(n).has(want)) for (const x of list) paths.add(x.path);
  }
  for (const x of index.notes.values()) if (namedProjects(x).includes(want)) paths.add(x.path);
  return {
    note: (path) => paths.has(path),
    task: (t) => paths.has(t.path) || (t.projects ?? []).some((v) => slug(v) === want),
  };
}

/**
 * The folder a note is the front page of, or '' when it is not one: a note called `index` (how projects were first made) or named after its
 * own folder (`projects/site/site.md`, how they are made now). Both read the same, so a vault can hold both.
 */
export function folderNoteDir(path: string): string {
  const dir = dirname(path);
  if (!dir) return '';
  const file = (path.split('/').pop() ?? path).replace(/\.md$/i, '').toLowerCase();
  return file === 'index' || file === (dir.split('/').pop() ?? '').toLowerCase() ? dir : '';
}

/** The names a note's `project:` value can use to point at a project: its title, folder (for an `index` note), file name and aliases. */
function projectNames(n: Note): Set<string> {
  const dir = dirname(n.path);
  return new Set([n.title, n.name, n.name.toLowerCase() === 'index' && dir ? (dir.split('/').pop() as string) : '', ...n.aliases].map(slug).filter(Boolean));
}

/**
 * The names that stop pointing at a project note when it is renamed to `newPath`: what its file name (or its folder, for an `index` note) used to
 * be, if nothing else still answers to it. Renaming writes these as `aliases`, so the notes that say `project: <old name>` stay in the project.
 */
export function namesLostInRename(n: Note, newPath: string): string[] {
  if (!isProject(n)) return [];
  const newName = (newPath.split('/').pop() ?? newPath).replace(/\.md$/i, '');
  const newDir = dirname(newPath);
  const still = new Set(
    [n.title, newName, newName.toLowerCase() === 'index' && newDir ? (newDir.split('/').pop() as string) : '', ...n.aliases].map(slug).filter(Boolean),
  );
  const old = projectNames(n);
  const candidates = [n.name.toLowerCase() === 'index' ? (dirname(n.path).split('/').pop() ?? '') : n.name];
  return candidates.filter((c) => c && slug(c) !== 'index' && old.has(slug(c)) && !still.has(slug(c)));
}

/** The projects a note names in its `project:` value, as slugs. A parsed note never changes (an edit makes a new one), so this is worked out once per note. */
const slugCache = new WeakMap<Note, string[]>();
function namedProjects(x: Note): string[] {
  let hit = slugCache.get(x);
  if (!hit) {
    const v = x.frontmatter.project;
    hit = v === undefined || isProject(x) ? [] : (Array.isArray(v) ? v : [v]).map(slug);
    slugCache.set(x, hit);
  }
  return hit;
}

/** What a project covers by itself: itself and the notes that name it in `project:`. Where a note sits decides nothing. */
function scopeOwn(index: VaultIndex, n: Note): Map<string, Note> {
  const names = projectNames(n);
  const out = new Map<string, Note>([[n.path, n]]);
  for (const x of index.notes.values()) if (namedProjects(x).some((v) => names.has(v))) out.set(x.path, x);
  return out;
}

/**
 * What every project covers by itself, worked out in one pass over the notes (asking `scopeOwn` once per project
 * reads every note once per project, which is slow in a big folder). The same rule: a project covers the notes whose
 * `project:` names it, wherever they sit.
 */
function ownScopes(index: VaultIndex): Map<string, Map<string, Note>> {
  const out = new Map<string, Map<string, Note>>();
  const byName = new Map<string, string[]>();
  for (const n of index.notes.values()) {
    if (!isProject(n)) continue;
    out.set(n.path, new Map([[n.path, n]]));
    for (const nm of projectNames(n)) byName.set(nm, [...(byName.get(nm) ?? []), n.path]);
  }
  for (const x of index.notes.values()) {
    for (const nm of namedProjects(x)) for (const pp of byName.get(nm) ?? []) out.get(pp)?.set(x.path, x);
  }
  return out;
}

/** What every project covers, worked out once per change to the index (the hub asks once per project). */
const scopeCache = new WeakMap<VaultIndex, { version: number; map: Map<string, Note[]> }>();
function scopes(index: VaultIndex): Map<string, Note[]> {
  const hit = scopeCache.get(index);
  if (hit?.version === index.version) return hit.map;
  const map = new Map<string, Note[]>();
  for (const [path, m] of ownScopes(index)) map.set(path, [...m.values()]);
  scopeCache.set(index, { version: index.version, map });
  return map;
}

/**
 * The notes a project covers: itself and every note whose `project:` names it, wherever it sits.
 */
function scope(index: VaultIndex, n: Note): Note[] {
  const list = scopes(index).get(n.path);
  // A note that is not a project has no entry: it covers itself and the notes that name it.
  return list ? [...list] : [...scopeOwn(index, n).values()]; // a copy, so a caller cannot change the shared list
}

const plusCache = new WeakMap<VaultIndex, { version: number; byProject: Map<string, TaskItem[]>; titles: Map<string, string[]> }>();

/**
 * Tasks that name a project with `+name` on their line. A task belongs to the project it names even when it sits in some other note (a
 * meeting in `meetings/`, say). `byProject` holds the ones the project does not already cover through their note; `titles` has, for every
 * such task, the titles of the projects it names. The name must be the project's title, folder or file name (case and punctuation aside).
 */
function plusData(index: VaultIndex): { byProject: Map<string, TaskItem[]>; titles: Map<string, string[]> } {
  const hit = plusCache.get(index);
  if (hit?.version === index.version) return hit;
  const byProject = new Map<string, TaskItem[]>();
  const titles = new Map<string, string[]>();
  const tasks = index.tasks().filter((t) => t.projects?.length);
  if (tasks.length) {
    const byName = new Map<string, Note[]>();
    for (const n of index.notes.values()) if (isProject(n)) for (const nm of projectNames(n)) byName.set(nm, [...(byName.get(nm) ?? []), n]);
    const covers = new Map<string, Set<string>>();
    const covered = (p: Note): Set<string> => {
      let s = covers.get(p.path);
      if (!s) covers.set(p.path, (s = new Set(scope(index, p).map((n) => n.path))));
      return s;
    };
    for (const t of tasks) {
      for (const name of t.projects ?? []) {
        for (const p of byName.get(slug(name)) ?? []) {
          titles.set(t.id, [...new Set([...(titles.get(t.id) ?? []), p.title])]);
          if (!covered(p).has(t.path)) byProject.set(p.path, [...(byProject.get(p.path) ?? []), t]);
        }
      }
    }
  }
  const data = { version: index.version, byProject, titles };
  plusCache.set(index, data);
  return data;
}

/** The tasks that name this project with `+name` but sit in notes it does not cover. */
export function plusTasks(index: VaultIndex, projectPath: string): TaskItem[] {
  return plusData(index).byProject.get(projectPath) ?? [];
}

/** The titles of the projects a task names with `+name` (none for a task that does not, or names one that does not exist). */
export function plusProjectTitles(index: VaultIndex, taskId: string): string[] {
  return plusData(index).titles.get(taskId) ?? [];
}

/** Not a real project: the hub opened on this path shows every task from every note, in or out of a project. */
export const ALL_PROJECTS = '*';

/** The notes a project covers: itself and the notes whose `project:` names it. */
export function projectNotes(index: VaultIndex, path: string): Note[] {
  if (path === ALL_PROJECTS) return [...index.notes.values()];
  const me = index.notes.get(path);
  return me ? scope(index, me) : [];
}

/** Every project, numbered and ordered. Worked out once per change to the index (it is asked for on most renders), and handed out as copies. */
const listCache = new WeakMap<VaultIndex, { version: number; list: Project[] }>();
export function listProjects(index: VaultIndex): Project[] {
  let hit = listCache.get(index);
  if (hit?.version !== index.version) {
    hit = { version: index.version, list: buildProjects(index) };
    listCache.set(index, hit);
  }
  return hit.list.map((p) => ({ ...p }));
}

function buildProjects(index: VaultIndex): Project[] {
  const out: Project[] = [];
  const covers = scopes(index);
  for (const n of index.notes.values()) {
    if (!isProject(n)) continue;
    const covered = covers.get(n.path) ?? [n];
    const order = Number(n.frontmatter.sortOrder);
    out.push({
      path: n.path,
      title: n.title,
      active: isActive(n),
      sortOrder: n.frontmatter.sortOrder !== undefined && Number.isFinite(order) ? order : undefined,
      preview: n.preview,
      openTasks: covered.reduce((c, x) => c + x.tasks.filter((t) => t.state === ' ').length + (x.fileTask && !x.fileTask.done ? 1 : 0), 0),
      followups: covered.reduce((c, x) => c + x.followups.length, 0),
    });
  }
  const byOrder = (a: Project, b: Project): number =>
    Number(b.active) - Number(a.active) || (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity) || a.title.localeCompare(b.title);
  out.sort(byOrder);
  let k = 0;
  for (const p of out) if (p.active) p.number = ++k;
  return out;
}

/** How a project is going, in four numbers, for the strip on its card. */
export interface ProjectHealth {
  open: number;
  /** Open tasks due before today. */
  overdue: number;
  /** Tasks finished in the last `HEALTH_DAYS` days, by the day they say they were done (`done:`/`completed:`). */
  closedRecently: number;
  /** Days since the project's own note was last changed on disk; undefined if that is not known. */
  quietDays?: number;
}

export const HEALTH_DAYS = 14;

/**
 * Health of every project, as of `today`. Counts what each project's card counts (its own note and the notes that name it). Worked out
 * only when the Projects screen is open, not on every change to the index.
 */
export function projectHealth(index: VaultIndex, today: string): Map<string, ProjectHealth> {
  const since = addDays(today, -HEALTH_DAYS);
  const covers = scopes(index);
  const out = new Map<string, ProjectHealth>();
  for (const n of index.notes.values()) {
    if (!isProject(n)) continue;
    const h: ProjectHealth = { open: 0, overdue: 0, closedRecently: 0 };
    for (const x of covers.get(n.path) ?? [n]) {
      for (const t of x.tasks) {
        if (t.state === ' ') {
          h.open++;
          if (t.due && t.due < today) h.overdue++;
        } else if (t.completed && t.completed >= since && t.completed <= today) h.closedRecently++;
      }
      const f = x.fileTask;
      if (!f) continue;
      if (!f.done) {
        h.open++;
        if (f.due && f.due < today) h.overdue++;
      } else if (f.completed && f.completed >= since && f.completed <= today) h.closedRecently++;
    }
    if (n.mtime > 0) h.quietDays = Math.max(0, daysBetween(localDateOf(n.mtime), today));
    out.set(n.path, h);
  }
  return out;
}

/** The notes and open tasks that belong to a project. */
export function projectContents(index: VaultIndex, path: string): { notes: Note[]; tasks: TaskItem[] } {
  const me = index.notes.get(path);
  if (!me) return { notes: [], tasks: [] };
  const covered = scope(index, me);
  const paths = new Set(covered.map((n) => n.path));
  return {
    notes: covered.filter((n) => n.path !== path).sort((a, b) => a.path.localeCompare(b.path)),
    tasks: [...index.tasks().filter((t) => paths.has(t.path) && !t.done), ...plusTasks(index, path).filter((t) => !t.done)],
  };
}

export function isProjectNote(n: Note): boolean {
  return isProject(n);
}

export interface FollowUp {
  path: string;
  line: number;
  title: string;
  /** Title of the note the follow-up is in. */
  from: string;
}

export function listFollowUps(index: VaultIndex): FollowUp[] {
  const out: FollowUp[] = [];
  for (const n of [...index.notes.values()].sort((a, b) => a.path.localeCompare(b.path))) {
    for (const f of n.followups) out.push({ path: n.path, line: f.line, title: f.title, from: n.title });
  }
  return out;
}

/** Everything the project page shows, worked out from the notes. Nothing here is stored. */
export interface ProjectDashboard {
  /** The project's own note. Missing for the "All tasks" view, which belongs to no project. */
  note?: Note;
  title: string;
  active: boolean;
  /** The goal or first lines of the note. */
  summary: string;
  created?: string;
  /** When it was closed out (`completed:`), if it was. */
  completed?: string;
  /** Open tasks: late first, then by date, then undated. */
  open: TaskItem[];
  overdue: number;
  done: number;
  total: number;
  /** Notes in the project other than its own page, newest change first. */
  notes: Note[];
  followups: FollowUp[];
  /** People on its tasks and in its notes, most mentioned first. */
  people: { name: string; count: number }[];
  /** Tags used across it, most used first. */
  tags: { tag: string; count: number }[];
  /** When anything in the project last changed (ms), or 0. */
  lastChange: number;
}

/** `keep` lists task ids to leave in `open` although they are done, so a ticked task stays on screen, struck through. */
export function projectDashboard(index: VaultIndex, path: string, today: string, keep?: ReadonlySet<string>): ProjectDashboard | undefined {
  const me = index.notes.get(path);
  if (!me) return undefined;
  const covered = scope(index, me);
  const paths = new Set(covered.map((n) => n.path));
  const tasks = [...index.tasks().filter((t) => paths.has(t.path)), ...plusTasks(index, path)];
  const open = tasks
    .filter((t) => !t.done || keep?.has(t.id))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.path.localeCompare(b.path) || a.line - b.line);
  const who = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string): void => void m.set(k, (m.get(k) ?? 0) + 1);
  const tagCount = new Map<string, number>();
  for (const t of tasks) {
    for (const w of t.who) bump(who, w.replace(/^@/, '').toLowerCase());
  }
  for (const n of covered) {
    const ppl = n.frontmatter.people;
    for (const w of Array.isArray(ppl) ? ppl : ppl === undefined ? [] : [ppl]) if (String(w).trim()) bump(who, String(w).replace(/^@/, '').toLowerCase());
    for (const g of n.tags) bump(tagCount, g);
  }
  const rank = <K extends string>(m: Map<string, number>, key: K) =>
    [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, count]) => ({ [key]: k, count }));
  const goal = /^##\s+Goal\s*\n+([^\n#][^\n]*)/im.exec(me.text)?.[1]?.trim();
  const created =
    me.fileTask?.created ??
    (typeof me.frontmatter.created === 'string' || typeof me.frontmatter.created === 'number' ? String(me.frontmatter.created).slice(0, 10) : undefined);
  return {
    note: me,
    title: me.title,
    active: isActive(me),
    summary: goal ?? me.preview,
    created,
    completed: normalizeDate(me.frontmatter.completed),
    open,
    overdue: open.filter((t) => !t.done && t.due && t.due < today).length,
    done: tasks.filter((t) => t.done).length,
    total: tasks.length,
    notes: covered.filter((n) => n.path !== path && !n.fileTask).sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path)),
    followups: covered.flatMap((n) => n.followups.map((f) => ({ path: n.path, line: f.line, title: f.title, from: n.title }))),
    people: rank(who, 'name') as { name: string; count: number }[],
    tags: rank(tagCount, 'tag') as { tag: string; count: number }[],
    lastChange: covered.reduce((m, n) => Math.max(m, n.mtime), 0),
  };
}

/** The projects a note says it belongs to: `project: site` or `project: [site, kitchen]`. */
export function noteProjects(n: Note): string[] {
  const v = n.frontmatter.project;
  const list = Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v];
  return list.map((x) => String(x).trim()).filter(Boolean);
}

/** Whether a project has been closed out: `active: false`. Such a project is archived, not deleted. */

/**
 * Close out a project (`active: false` and `completed: <date>`) or reopen it (`active: true`, no `completed`).
 * Only those two frontmatter lines change, and the write is guarded by the file's modified time. Nothing moves.
 */
export async function setProjectActive(storage: VaultStorage, index: VaultIndex, path: string, active: boolean, today: string): Promise<ChangeResult> {
  const note = index.notes.get(path);
  if (!note) throw new Error(`No such project: ${path}`);
  const stat = await storage.stat(path);
  const text = await storage.read(path);
  let next = setFrontmatterField(text, 'active', active ? 'true' : 'false');
  next = setFrontmatterField(next, 'completed', active ? null : today);
  if (next === text) return { path, line: 1, before: '', after: '', written: false };
  const a = text.split('\n');
  const b = next.split('\n');
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  await storage.write(path, next, stat.mtime);
  await index.refreshFile(path);
  const strip = (l: string | undefined): string => (l ?? '').replace(/\r$/, '');
  return { path, line: i + 1, before: strip(a[i]), after: strip(b[i]), written: true };
}

const STATUS_RANK: Record<string, number> = { doing: 0, todo: 1, waiting: 2 };

/**
 * The next action in each project: the open task to do next, out of everything the project covers. One that is under way comes first, then the higher priority, then the earlier date, then the order in the
 * file. A task that is waiting on someone, or whose `start:` day has not come, is only chosen when nothing else is left.
 * Worked out from the notes each time; nothing is stored.
 */
export function nextActions(index: VaultIndex, today: string): Map<string, TaskItem> {
  const byPath = new Map<string, TaskItem[]>();
  for (const t of index.tasks()) if (!t.done) byPath.set(t.path, [...(byPath.get(t.path) ?? []), t]);
  const rank = (t: TaskItem): number => (notStarted(t, today) ? 3 : (STATUS_RANK[t.status ?? 'todo'] ?? 1));
  const better = (a: TaskItem, b: TaskItem): number =>
    rank(a) - rank(b) ||
    byPriority(a.priority, b.priority) ||
    (a.due ?? '9999').localeCompare(b.due ?? '9999') ||
    a.path.localeCompare(b.path) ||
    a.line - b.line;
  const out = new Map<string, TaskItem>();
  for (const p of listProjects(index)) {
    let best: TaskItem | undefined;
    for (const n of projectNotes(index, p.path)) for (const t of byPath.get(n.path) ?? []) if (!best || better(t, best) < 0) best = t;
    for (const t of plusTasks(index, p.path)) if (!t.done && (!best || better(t, best) < 0)) best = t;
    if (best) out.set(p.path, best);
  }
  return out;
}

/** The name a project goes by in `project:`, and the folder its task notes are filed in. */
export function projectRef(p: Pick<Project, 'path'>): { name: string; dir: string } {
  const dir = dirname(p.path);
  const file = (p.path.split('/').pop() ?? p.path).replace(/\.md$/i, '');
  return { name: file.toLowerCase() === 'index' && dir ? (dir.split('/').pop() as string) : file, dir };
}

/** The project a note belongs to: the one its `project:` names. */
export function projectOfNote(index: VaultIndex, n: Note): { name: string; dir: string } | undefined {
  const refs = listProjects(index).map(projectRef);
  for (const v of noteProjects(n)) {
    const hit = refs.find((r) => slug(r.name) === slug(v));
    if (hit) return hit;
  }
  return undefined;
}
