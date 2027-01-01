import { migrateAppData } from '../src/app-data';
import { addTaskNote } from '../src/capture';
import { addInlineTask, inlineTaskLine, journalForToday, type QuickDest } from '../src/inline-capture';
import { localToday } from '../src/dates';
import { FsaStorage, fsaSupported } from '../src/fsa-storage';
import { checkHealth, type HealthReport } from '../src/health';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { listProjects, projectRef, type Project } from '../src/projects';
import { findProject, parseQuickLine, type QuickLine } from '../src/quickline';
import type { VaultStorage } from '../src/storage';
import { DEFAULT_CONFIG, loadConfig, type Config } from '../src/config';
import { loadTemplates, type Template } from '../src/templates';
import { linkDrift, syncTaskLinks } from '../src/tasklink';
import { StaleError, type ChangeResult } from '../src/writeback';
import { cacheNamespace, hasPermission, loadHandle, saveHandle } from './handle-store';
import { browserCache, pruneCaches } from './index-cache';
import { announcing } from './sync';

export const SAMPLE_DAY = '2026-11-21';

export type ScreenId =
  | 'home'
  | 'inbox'
  | 'today'
  | 'calendar'
  | 'people'
  | 'topics'
  | 'tags'
  | 'templates'
  | 'settings'
  | 'projects'
  | 'notes'
  | 'explore'
  | 'search'
  | 'health'
  | 'rename'
  | 'guide'
  | 'changelog'
  | 'tasks';

export type Modal =
  | { step: 'menu' }
  | {
      step: 'task';
      text: string;
      due: string;
      tags: string;
      people: string;
      project: string;
      priority: string;
      /** Made from a project's page: the project is fixed and you stay on that page. */ locked?: boolean;
      error: string;
      busy?: boolean;
    }
  | import('./rollover').RolloverModal
  | { step: 'share'; title: string; text: string; url: string; error: string; busy?: boolean }
  | { step: 'next-meeting'; from: string; date: string; topics: string[]; actions: string[]; name: string; nameEdited?: boolean; error: string; busy?: boolean }
  | { step: 'template'; name: string; values: Record<string, string>; extras: Record<string, string>; error: string; busy?: boolean };

export interface Context {
  path: string;
  start: number;
  lines: string[];
  hi: number;
}
export type Log =
  | {
      path: string;
      line: number;
      before: string;
      after: string;
      written: boolean;
      also?: { line: number; before: string; after: string };
      /** Lines changed in other files along with this one (a checkbox line following the task note it links to). */
      more?: { path: string; line: number; before: string; after: string }[];
    }
  | { message: string; /** The heading over it; "Not saved" when it is an error. */ title?: string };

export const state = {
  storage: undefined as VaultStorage | undefined,
  index: undefined as VaultIndex | undefined,
  name: '',
  demo: false,
  screen: 'home' as ScreenId,
  scanMs: 0,
  /** The user dismissed the notice about files that could not be read. */
  skippedHidden: false,
  saved: undefined as FileSystemDirectoryHandle | undefined,
  busy: '',
  error: '',
  templates: [] as Template[],
  /** The folder's settings from `.tendfile/config.md`: the defaults until the file says otherwise. */
  config: { ...DEFAULT_CONFIG } as Config,
  /** Notes that vanished while an identical file appeared: renamed outside the app. */
  renames: [] as { from: string; to: string }[],
  modal: undefined as Modal | undefined,
  // Today
  selected: undefined as string | undefined,
  context: undefined as Context | undefined,
  log: undefined as Log | undefined,
};

export const justDone = new Set<string>();

let renderer: () => void = () => undefined;
export function setRenderer(fn: () => void): void {
  renderer = fn;
}
export function render(): void {
  renderer();
}

const vaultChangeHooks: (() => void)[] = [];
export function onVaultChange(fn: () => void): void {
  vaultChangeHooks.push(fn);
}

/**
 * Bring each checkbox line and the task note it links to into agreement, whichever was changed last (see `src/tasklink.ts`). Returns what
 * was written, so the caller can show the exact lines. `skip` names a note that is open for typing and must not be written into.
 */
export async function syncLinks(skip?: string): Promise<ChangeResult[]> {
  const { storage, index } = state;
  if (!storage || !index || !linkDrift(index).length) return [];
  const r = await syncTaskLinks(storage, index, { completedOn: today(), skipPaths: skip ? new Set([skip]) : undefined });
  return r.changes;
}

/** Show what a sync wrote: the first change as the readout, the rest beneath it. Does nothing if there was none. */
export function logSync(changes: ChangeResult[]): void {
  const [first, ...rest] = changes;
  if (!first) return;
  state.log = { ...first, more: [...(first.more ?? []), ...rest.map((c) => ({ path: c.path, line: c.line, before: c.before, after: c.after }))] };
}

export const today = (): string => (state.demo ? SAMPLE_DAY : localToday());

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** A friendly message for a failed write, or null if the error is not one we recognise. */
export function writeFailure(e: unknown): string | null {
  if (e instanceof StaleError || (e instanceof Error && e.name === 'ConflictError')) {
    return 'That file changed on disk, so nothing was written. The list has been refreshed. Try again.';
  }
  return null;
}

/* ---------- vault ---------- */

/** Where a folder read has got to, shown as a progress bar so a big folder does not look stuck. */
export const loading = {
  name: '',
  phase: 'listing' as 'listing' | 'reading',
  found: 0,
  checked: 0,
  done: 0,
  total: 0,
  startedAt: 0,
  abort: undefined as AbortController | undefined,
};

const num = (n: number): string => n.toLocaleString();

/** Update the progress bar and text in place, without redrawing the page. */
export function paintProgress(): void {
  const bar = document.getElementById('load-bar') as HTMLProgressElement | null;
  const text = document.getElementById('load-text');
  const time = document.getElementById('load-time');
  if (!bar || !text) return;
  const l = loading;
  if (l.phase === 'reading' && l.total > 0) {
    bar.max = l.total;
    bar.value = l.done;
    text.textContent = `Reading notes: ${num(l.done)} of ${num(l.total)} (${Math.round((l.done / l.total) * 100)}%)`;
  } else if (l.phase === 'listing' && l.checked > 0 && l.found > 0) {
    bar.max = l.found;
    bar.value = l.checked;
    text.textContent = `Checking files: ${num(l.checked)} of ${num(l.found)}`;
  } else {
    bar.removeAttribute('value');
    text.textContent = l.found ? `Looking through the folder… ${num(l.found)} files found` : 'Looking through the folder…';
  }
  if (time) time.textContent = `${Math.round((Date.now() - l.startedAt) / 1000)} s`;
}

export function cancelLoad(): void {
  loading.abort?.abort();
}

/** Opens a folder from the browser: its saved index is kept under the folder's own id, not its display name. */
export async function loadFolder(h: FileSystemDirectoryHandle, name: string = h.name): Promise<void> {
  // Never let the saved-index bookkeeping hold up opening a folder: if it has not answered in a moment, use the folder's name.
  const ns = await Promise.race([
    cacheNamespace(h),
    new Promise<{ id: string; keep: Set<string> }>((r) => setTimeout(() => r({ id: h.name, keep: new Set<string>() }), 3000)),
  ]);
  void pruneCaches(ns.keep);
  return loadVault(new FsaStorage(h), name, false, ns.id);
}

export async function loadVault(opened: VaultStorage, name: string, demo: boolean, cacheName: string = name): Promise<void> {
  // Every write is announced to the app's other windows (the pop-out Tasks window), so each reads what the other changed.
  const storage = demo ? opened : announcing(opened, name);
  const ctrl = new AbortController();
  Object.assign(loading, { name, phase: 'listing', found: 0, checked: 0, done: 0, total: 0, startedAt: Date.now(), abort: ctrl });
  state.busy = 'Reading your folder…';
  state.error = '';
  render();
  const ticker = window.setInterval(paintProgress, 1000);
  try {
    const index = new VaultIndex(storage, demo ? undefined : browserCache(cacheName));
    const r = await index.scan({
      signal: ctrl.signal,
      onProgress: (p) => {
        if (p.phase === 'listing') Object.assign(loading, { phase: 'listing', found: p.found, checked: p.checked });
        else Object.assign(loading, { phase: 'reading', done: p.done, total: p.total });
        paintProgress();
      },
    });
    state.templates = await loadTemplates(storage);
    state.config = (await loadConfig(storage)).config;
    state.storage = storage;
    state.index = index;
    state.name = name;
    state.demo = demo;
    state.scanMs = r.ms;
    state.screen = 'home';
    state.selected = undefined;
    state.context = undefined;
    state.log = undefined;
    state.modal = undefined;
    state.renames = [];
    state.skippedHidden = false;
    justDone.clear();
    logSync(await syncLinks().catch(() => []));
    for (const fn of vaultChangeHooks) fn();
    // The app's own folder was `.plainfile/` before the rename to tendfile: move what is left there across, quietly and once per vault.
    if (!demo) {
      const done = `tendfile:appdata-moved:${cacheName}`;
      let ran = false;
      try {
        ran = localStorage.getItem(done) === '1';
      } catch {
        /* private mode: just run it */
      }
      if (!ran)
        void migrateAppData(storage, [...index.notes.keys()]).then(
          () => {
            try {
              localStorage.setItem(done, '1');
            } catch {
              /* run again next time */
            }
          },
          () => undefined,
        );
    }
  } catch (e) {
    // Cancelling is not an error: just go back to where we were.
    if (!(e instanceof Error && e.name === 'AbortError')) state.error = `Could not read that folder. ${errorMessage(e)}`.trim();
  } finally {
    window.clearInterval(ticker);
    loading.abort = undefined;
  }
  state.busy = '';
  render();
}

/** Which service was open last (`dropbox`), so a reload reopens it. Empty after leaving or opening a folder. */
const LAST_KEY = 'plainfile:last-service';
export function setLastService(v: 'dropbox' | ''): void {
  try {
    if (v) localStorage.setItem(LAST_KEY, v);
    else localStorage.removeItem(LAST_KEY);
  } catch {
    /* it is just not remembered */
  }
}
export function lastService(): string {
  try {
    return localStorage.getItem(LAST_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Leaves the open folder or service and goes back to the first screen, where another can be chosen. Nothing is closed on disk or signed out. */
export function leaveVault(): void {
  setLastService('');
  Object.assign(state, {
    storage: undefined,
    index: undefined,
    name: '',
    demo: false,
    screen: 'home',
    selected: undefined,
    context: undefined,
    log: undefined,
    modal: undefined,
    renames: [],
    error: '',
    busy: '',
  });
  for (const fn of vaultChangeHooks) fn();
  render();
}

export async function openFolder(): Promise<void> {
  setLastService('');
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await saveHandle(handle);
    state.saved = handle;
    await loadFolder(handle);
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) {
      state.error = `Could not open that folder. ${errorMessage(e)}`.trim();
      render();
    }
  }
}

export async function reopenSaved(): Promise<void> {
  const h = state.saved;
  if (!h) return;
  if (await hasPermission(h, true)) await loadFolder(h);
  else {
    state.error = 'Permission to open that folder was not granted.';
    render();
  }
}

export function openSample(sample: Record<string, string>): Promise<void> {
  // The sample lives on its own day (SAMPLE_DAY), so its files are dated that morning: "changed today", "modified:today" and the dates beside notes then agree with the day the app shows.
  return loadVault(new MemoryStorage(sample, { clockStart: new Date(`${SAMPLE_DAY}T09:00:00`).getTime() }), 'Sample vault', true);
}

/** Re-read the folder. Returns true if anything changed. */
/** When the folder was last read, so returning to the tab does not re-read a big folder every time. */
export let lastScanAt = 0;

export async function rescan(): Promise<boolean> {
  if (!state.index) return false;
  lastScanAt = Date.now();
  const r = await state.index.scan();
  state.scanMs = r.ms;
  for (const p of r.renamed) if (!state.renames.some((x) => x.from === p.from && x.to === p.to)) state.renames.push(p);
  state.renames = state.renames.filter((x) => !state.index?.notes.has(x.from) && state.index?.notes.has(x.to));
  if (r.added.length + r.changed.length + r.removed.length === 0) return false;
  // A checkbox line or task note ticked in another program: bring the other one along.
  logSync(await syncLinks().catch(() => []));
  if (state.storage) {
    state.templates = await loadTemplates(state.storage);
    state.config = (await loadConfig(state.storage)).config;
  }
  if (state.selected && !state.index.getTask(state.selected)) {
    state.selected = undefined;
    state.context = undefined;
  }
  return true;
}

export async function resumeSaved(): Promise<void> {
  if (!fsaSupported()) return;
  const h = await loadHandle();
  if (!h) return;
  state.saved = h;
  if (await hasPermission(h, false)) await loadFolder(h);
  else render();
}

/* ---------- derived ---------- */

let healthCache: { version: number; withSuggestions: boolean; report: HealthReport } | undefined;
/**
 * The vault health report, cached until the index changes. The navigation badge only needs counts,
 * so by default the "did you mean" suggestions are left out; the Health screen asks for them.
 */
export function getHealth(withSuggestions = false): HealthReport | undefined {
  const index = state.index;
  if (!index) return undefined;
  const c = healthCache;
  if (!c || c.version !== index.version || (withSuggestions && !c.withSuggestions)) {
    healthCache = { version: index.version, withSuggestions, report: checkHealth(index, { suggestions: withSuggestions }) };
  }
  return healthCache?.report;
}

export function healthCount(): number {
  const h = getHealth();
  return h ? h.unresolved.length + h.ambiguous.length + h.missingHeadings.length + h.duplicates.length + h.orphans.length + h.missingEmbeds.length : 0;
}

/* ---------- capture ---------- */

/** Quick add a task to the Inbox. Returns an error message, or null on success. */
/** Split "launch, home #work" into ["launch", "home", "work"]. */
export function words(s: string): string[] {
  return s
    .split(/[\s,]+/)
    .map((x) => x.replace(/^[#@]/, ''))
    .filter(Boolean);
}

/** The name a project goes by in `project:`, and the folder its task notes are filed in. */
export { projectRef } from '../src/projects';

/** Create a task as its own note (it also shows in the Inbox view). Returns an error message, or null on success. */
export async function quickAddTask(input: {
  title: string;
  due?: string;
  start?: string;
  priority?: string;
  repeat?: string;
  status?: string;
  tags?: string[];
  people?: string[];
  project?: Project;
}): Promise<string | null> {
  const { storage, index } = state;
  if (!storage || !index) return 'Open a folder first.';
  try {
    const r = await addTaskNote(storage, index, {
      title: input.title,
      due: input.due || undefined,
      start: input.start || undefined,
      priority: input.priority,
      repeat: input.repeat,
      status: input.status,
      created: today(),
      tags: input.tags,
      people: input.people,
      project: input.project ? projectRef(input.project) : undefined,
    });
    // The new task is not selected: adding should keep things moving, not open its panel. The readout of what was written is kept.
    state.log = r;
    return null;
  } catch (e) {
    return writeFailure(e) ?? errorMessage(e);
  }
}

/** Where a typed line will go, and what it means, so the preview and the save agree. `fixed` is the project a project's own add row files into. */
export function planQuickLine(line: string, dest: QuickDest = 'task', fixed?: string): { parsed: QuickLine; project?: Project; error?: string } {
  const parsed = parseQuickLine(line, today());
  let project: Project | undefined;
  const word = parsed.project ?? fixed;
  if (word !== undefined && state.index) {
    project = findProject(listProjects(state.index), word);
    if (!project) return { parsed, error: `No project called "${word}". Make it from + New, or leave off the +.` };
  }
  if (parsed.badDue) return { parsed, project, error: `Could not read "due:${parsed.badDue}". Try due:today, due:tomorrow, due:mon or due:2026-11-30.` };
  if (parsed.badStart) return { parsed, project, error: `Could not read "start:${parsed.badStart}". Try start:tomorrow, start:mon or start:2026-11-30.` };
  if (parsed.badStatus) return { parsed, project, error: `Could not read "status:${parsed.badStatus}". Try status:doing, status:waiting or status:todo.` };
  if (dest === 'project' && !project) return { parsed, error: "Add +Project to the line to put it in that project's note, or choose Task note." };
  if (dest === 'journal' && project)
    return { parsed, project, error: 'A line in the journal does not carry a project. Leave off the +, or choose Task note or Project note.' };
  return { parsed, project };
}

/** Add one typed line such as "Call Dana +Website @dana due:friday". By default it is a task note; `dest` can put it in today's journal or a project's note as one checkbox line. Returns an error message, or null on success. */
export async function quickAddLine(line: string, dest: QuickDest = 'task', fixed?: string): Promise<string | null> {
  const { storage, index } = state;
  if (!storage || !index) return 'Open a folder first.';
  const plan = planQuickLine(line, dest, fixed);
  if (plan.error) return plan.error;
  const { parsed, project } = plan;
  if (dest !== 'task') {
    try {
      const path =
        dest === 'project' && project
          ? project.path
          : await journalForToday(
              storage,
              index,
              state.templates.find((t) => t.name === 'Daily journal'),
              today(),
            );
      state.log = await addInlineTask(storage, index, path, inlineTaskLine(parsed, today()));
      return null;
    } catch (e) {
      return writeFailure(e) ?? errorMessage(e);
    }
  }
  return quickAddTask({
    title: parsed.title || parsed.text,
    due: parsed.due,
    start: parsed.start,
    priority: parsed.priority,
    repeat: parsed.rec,
    status: parsed.status,
    tags: parsed.tags,
    people: parsed.people,
    project,
  });
}

export async function loadContext(id: string): Promise<void> {
  const t = state.index?.getTask(id);
  if (!t || !state.storage) {
    state.context = undefined;
    return;
  }
  const text = (await state.storage.read(t.path)).split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const start = Math.max(1, t.line - 3);
  const end = Math.min(text.length, t.line + 3);
  state.context = { path: t.path, start, lines: text.slice(start - 1, end), hi: t.line };
}
