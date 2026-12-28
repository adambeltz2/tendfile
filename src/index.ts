import { parseNote, type InlineTask, type LinkRef, type Note } from './parse';
import { mapPool, throwIfAborted } from './pool';
import type { Recurrence } from './recur';
import { isMarkdown, type FileEntry, type ListProgress, type VaultStorage } from './storage';

/** One row in a task list, whether it came from a checkbox line or from a task file. */
export interface TaskItem {
  /** "path:line". For file tasks the line is the `status:` line. */
  id: string;
  kind: 'inline' | 'file';
  path: string;
  line: number;
  title: string;
  done: boolean;
  due?: string;
  /** Not relevant before this day, if it says so. */
  start?: string;
  /** When the task was added, if it says so. */
  created?: string;
  /** The day its status became waiting, if it says so (`waiting:2026-12-08`). */
  waiting?: string;
  /** A to Z, A first. */
  priority?: string;
  /** The day it was finished, if the task says so. */
  completed?: string;
  /** It comes back when finished: `rec:1w` on a line, `repeat:` in a task note. */
  recur?: Recurrence;
  who: string[];
  /** Inline tasks only: projects named on the line with `+name`. */
  projects?: string[];
  tags: string[];
  status?: string;
  /** For an inline task with checkboxes nested under it: how many, and how many are ticked. */
  sub?: { done: number; total: number };
  /** For a task note: the checkbox lines in other notes that link to it (`- [ ] [[This task]]`). */
  linkedFrom?: { path: string; line: number }[];
}

/** A checkbox line that is only a link to a task note. It stands for that task, so Tasks lists the note once. */
export interface LinkLine {
  path: string;
  line: number;
  /** Index of the state character in the line. */
  col: number;
  /** The whole line without its line ending, to see that the file has not moved on. */
  raw: string;
  done: boolean;
  /** The task note it links to. */
  taskPath: string;
}

export interface Resolution {
  path?: string;
  ambiguous?: string[];
}

/** What a scan is doing, for a progress bar. */
export type ScanProgress = ({ phase: 'listing' } & ListProgress) | { phase: 'reading'; done: number; total: number };

export interface ScanOptions {
  onProgress?: (p: ScanProgress) => void;
  /** Cancel a scan. The index may be left partly updated, so discard it (a first load does). */
  signal?: AbortSignal;
}

export interface ScanResult {
  added: string[];
  changed: string[];
  removed: string[];
  /** Files that vanished while an identical file appeared. Detected by content hash. */
  renamed: { from: string; to: string }[];
  unchanged: number;
  ms: number;
}

/** A file left out of the index because it could not be read. The rest of the folder still opens. */
export interface SkippedFile {
  path: string;
  reason: string;
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

export function joinPath(dir: string, rel: string): string {
  const parts = rel.startsWith('/') || !dir ? [] : dir.split('/');
  for (const seg of rel.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
}

/**
 * The index is a cache. It is rebuilt from the files, never the other way round,
 * so it is always safe to throw away.
 */
/**
 * A saved copy of the parsed notes, so reopening a big folder reads only what changed. It is only ever a
 * cache: a note is used from it when its path, modified time and size are all unchanged, and it is always
 * safe to delete. The browser keeps one in IndexedDB; tests use an in-memory one.
 */
export interface IndexCache {
  /** Every saved note, or an empty list if none were saved or they were saved by another version of the parser. */
  load(): Promise<Note[]>;
  put(notes: Note[]): Promise<void>;
  remove(paths: string[]): Promise<void>;
}

/** Bump when parsing changes in a way that makes saved notes wrong, so every cache is dropped. */
export const PARSER_VERSION = 18; // 18: a link to a file that is not a note (`[ticket](x.pdf)`) counts as using that file; 17: an inline task with no created date has its note's created: date; 16: tasks carry the day they started waiting; 15: a task's title has no markdown marks; 14: a frontmatter line missing the space after its colon is read as meant; 13: tasks carry +project names; 12: a meeting's previous: link is a link; 11: a task note's source: link is a link; 10: tasks carry a start date; 9: a checkbox line with no text is not a task; 8: a digits-only title is a title; 7: open tasks tagged #followup are follow-ups too; 6: tasks carry a repeat rule; 5: tasks carry a completion date; 4: inline tasks carry status:doing/waiting; 3: tasks carry a priority; 2: inline tasks carry nested-checkbox counts

export class VaultIndex {
  /** Increases every time the index changes, so derived results can be cached. */
  version = 0;
  notes = new Map<string, Note>();
  /** Every visible file, including attachments. */
  files = new Set<string>();
  /** Folders the storage reported in the latest scan, empty ones included, plus any made since. See `allFolders()`. */
  folders = new Set<string>();

  private byName = new Map<string, string[]>();
  private byTitle = new Map<string, string[]>();
  private byAlias = new Map<string, string[]>();
  private pathsLower = new Map<string, string>();
  private backlinkMap = new Map<string, { from: string; line: number }[]>();

  /** How many notes the last scan took from the saved copy instead of reading. */
  fromCache = 0;

  constructor(
    private storage: VaultStorage,
    private cache?: IndexCache,
  ) {}

  /** Files and folders that could not be read, from the latest scan. Skipped, never fatal. */
  get skipped(): SkippedFile[] {
    return [...this.listSkipped, ...[...this.readSkipped].map(([path, reason]) => ({ path, reason }))].sort((a, b) => a.path.localeCompare(b.path));
  }
  private listSkipped: SkippedFile[] = [];
  /** Items left out because their names start with a dot, from the latest scan. */
  hiddenCount = 0;

  /** What the latest scan saw, to explain a folder that shows no notes. */
  summary(): { files: number; folders: number; depth: number; hidden: number; types: [string, number][] } {
    const types = new Map<string, number>();
    const dirs = new Set<string>();
    let depth = 0;
    for (const f of this.files) {
      const ext = /\.([A-Za-z0-9]{1,8})$/.exec(f)?.[1]?.toLowerCase() ?? '(none)';
      types.set(ext, (types.get(ext) ?? 0) + 1);
      const parts = f.split('/');
      depth = Math.max(depth, parts.length - 1);
      for (let k = 1; k < parts.length; k++) dirs.add(parts.slice(0, k).join('/'));
    }
    return { files: this.files.size, folders: dirs.size, depth, hidden: this.hiddenCount, types: [...types].sort((a, b) => b[1] - a[1]).slice(0, 6) };
  }
  /** Every visible folder: the ones the storage listed (empty ones too) and the parents of every file. Sorted. */
  allFolders(): string[] {
    const all = new Set(this.folders);
    for (const f of this.files) for (let d = dirname(f); d; d = dirname(d)) all.add(d);
    return [...all].filter((f) => !f.split('/').some((s) => s.startsWith('.'))).sort((a, b) => a.localeCompare(b));
  }

  /** Remember a folder that was just made, so it shows at once. The next scan reads it from the storage. */
  addFolder(path: string): void {
    for (let d = path; d; d = dirname(d)) this.folders.add(d);
    this.version++;
  }
  private readSkipped = new Map<string, string>();
  /** The pause before the one retry of reads that failed during a scan. Tests set it to 0. */
  retryPauseMs = 1000;

  async scan(opts: ScanOptions = {}): Promise<ScanResult> {
    const t0 = Date.now();
    const { onProgress, signal } = opts;
    const listSkipped: SkippedFile[] = [];
    const entries = await this.storage.list({
      signal,
      onProgress: (p) => onProgress?.({ phase: 'listing', ...p }),
      onSkip: (path, reason) => listSkipped.push({ path, reason }),
      onHidden: (n) => (this.hiddenCount = n),
      onFolders: (f) => (this.folders = new Set(f)),
    });
    this.listSkipped = listSkipped;
    throwIfAborted(signal);
    this.files = new Set(entries.map((e) => e.path));
    // The first scan can start from the saved copy: notes whose file is unchanged need no reading at all.
    const staleCached: string[] = [];
    if (this.cache && this.notes.size === 0) {
      const byPath = new Map(entries.map((e) => [e.path, e]));
      try {
        for (const n of await this.cache.load()) {
          const e = byPath.get(n.path);
          if (!e) staleCached.push(n.path);
          if (e && e.mtime === n.mtime && e.size === n.size && isMarkdown(n.path)) {
            this.notes.set(n.path, n);
            this.fromCache++;
          }
        }
      } catch {
        /* a cache that cannot be read is just not used */
      }
    }
    for (const p of [...this.readSkipped.keys()]) if (!this.files.has(p)) this.readSkipped.delete(p);

    const removedNotes: Note[] = [];
    for (const [p, n] of [...this.notes]) {
      if (!this.files.has(p)) {
        removedNotes.push(n);
        this.notes.delete(p);
      }
    }

    const todo: FileEntry[] = [];
    let unchanged = 0;
    for (const e of entries) {
      if (!isMarkdown(e.path)) continue;
      const cur = this.notes.get(e.path);
      if (cur && cur.mtime === e.mtime && cur.size === e.size) unchanged++;
      else todo.push(e);
    }

    const added: string[] = [];
    const changed: string[] = [];
    let done = 0;
    let last = 0;
    onProgress?.({ phase: 'reading', done, total: todo.length });
    const failed: FileEntry[] = [];
    const readOne = async (e: FileEntry): Promise<boolean> => {
      try {
        const text = await this.storage.read(e.path);
        (this.notes.has(e.path) ? changed : added).push(e.path);
        this.notes.set(e.path, parseNote(e.path, text, e));
        this.readSkipped.delete(e.path);
        return true;
      } catch (err) {
        // A file we cannot read is left out (and listed), so one bad file never blocks the folder.
        if (err instanceof Error && err.name === 'AbortError') throw err;
        this.readSkipped.set(e.path, err instanceof Error ? err.message : String(err));
        this.notes.delete(e.path);
        return false;
      }
    };
    await mapPool(
      todo,
      16,
      async (e) => {
        if (!(await readOne(e))) failed.push(e);
        done++;
        const now = Date.now();
        if (onProgress && (done === todo.length || now - last > 80)) {
          last = now;
          onProgress({ phase: 'reading', done, total: todo.length });
        }
      },
      signal,
    );
    // A burst of reads can be throttled by a cloud service (the browser reports it as a bare "NetworkError"). Give the failures one
    // more go after a short pause, a few at a time, so a first open does not leave the newest files out.
    if (failed.length) {
      await new Promise((r) => setTimeout(r, this.retryPauseMs));
      throwIfAborted(signal);
      await mapPool(
        failed,
        3,
        async (e) => {
          await readOne(e);
        },
        signal,
      );
    }

    if (this.cache) {
      const keep = [...added, ...changed].map((p) => this.notes.get(p)).filter((n): n is Note => !!n);
      // Saving is best effort and never delays or fails the scan.
      void (async () => {
        try {
          if (keep.length) await this.cache?.put(keep);
          const gone = [...removedNotes.map((n) => n.path), ...staleCached];
          if (gone.length) await this.cache?.remove(gone);
        } catch {
          /* ignore */
        }
      })();
    }

    const renamed: ScanResult['renamed'] = [];
    const gone = [...removedNotes];
    for (const to of added) {
      const hash = this.notes.get(to)?.hash;
      const k = gone.findIndex((r) => r.hash === hash);
      if (k >= 0) renamed.push({ from: gone.splice(k, 1)[0]!.path, to });
    }

    this.rebuild();
    return {
      added: added.sort(),
      changed: changed.sort(),
      removed: removedNotes.map((n) => n.path).sort(),
      renamed,
      unchanged,
      ms: Date.now() - t0,
    };
  }

  /**
   * Take in one file after we wrote to it. When the write just made is passed (the text written and the entry the write gave back),
   * that is used as it stands, so nothing is asked of the storage again: on Dropbox the stat and read it replaces are two round
   * trips. Without it, the file is stat-ed and read again.
   */
  async refreshFile(path: string, written?: { text: string; entry: FileEntry }): Promise<void> {
    if (!isMarkdown(path)) {
      // An attachment (an image, say): it is a file, not a note.
      this.files.add(path);
      this.rebuild();
      return;
    }
    const e = written?.entry ?? (await this.storage.stat(path));
    const text = written?.text ?? (await this.storage.read(path));
    this.notes.set(path, parseNote(path, text, e));
    this.files.add(path);
    this.rebuild();
  }

  private rebuild(): void {
    this.version++;
    this.byName.clear();
    this.byTitle.clear();
    this.byAlias.clear();
    this.pathsLower.clear();
    this.backlinkMap.clear();
    for (const n of this.notes.values()) {
      push(this.byName, n.name.toLowerCase(), n.path);
      push(this.byTitle, n.title.toLowerCase(), n.path);
      for (const a of n.aliases) push(this.byAlias, a.toLowerCase(), n.path);
    }
    for (const p of this.files) this.pathsLower.set(p.toLowerCase(), p);
    for (const n of this.notes.values()) {
      for (const l of n.links) {
        const r = this.resolveLink(n, l);
        if (r.path && r.path !== n.path) push(this.backlinkMap, r.path, { from: n.path, line: l.line });
      }
    }
  }

  resolveLink(source: Note, link: LinkRef): Resolution {
    if (link.kind === 'md') {
      const p = joinPath(dirname(source.path), link.target);
      const hit = this.notes.has(p) ? p : this.pathsLower.get(p.toLowerCase());
      return hit && this.notes.has(hit) ? { path: hit } : {};
    }
    const t = link.target.trim().replace(/\.md$/i, '').replace(/^\/+/, '');
    const key = t.toLowerCase();
    let cands: string[];
    if (key.includes('/')) {
      cands = [...this.notes.keys()].filter((p) => {
        const q = p.replace(/\.md$/i, '').toLowerCase();
        return q === key || q.endsWith('/' + key);
      });
    } else {
      cands = [...new Set([...(this.byName.get(key) ?? []), ...(this.byTitle.get(key) ?? []), ...(this.byAlias.get(key) ?? [])])];
    }
    if (cands.length <= 1) return cands[0] ? { path: cands[0] } : {};
    // A link that spells out a whole path is that note, even when other notes end with the same words.
    const exact = key.includes('/') ? cands.filter((p) => p.replace(/\.md$/i, '').toLowerCase() === key) : [];
    if (exact.length === 1) return { path: exact[0] };
    const same = cands.filter((p) => dirname(p) === dirname(source.path));
    if (same.length === 1) return { path: same[0] };
    return { ambiguous: cands.sort() };
  }

  /** Resolve an image or file reference to a real file, or undefined if it is missing. */
  resolveEmbed(source: Note, target: string): string | undefined {
    const rel = joinPath(dirname(source.path), target);
    if (this.files.has(rel)) return rel;
    const ci = this.pathsLower.get(rel.toLowerCase());
    if (ci) return ci;
    if (!target.includes('/')) {
      const lower = target.toLowerCase();
      for (const f of this.files) if (f.toLowerCase().endsWith('/' + lower) || f.toLowerCase() === lower) return f;
    }
    return undefined;
  }

  /** Back-links are never stored. They are worked out from the links currently in the files. */
  backlinks(path: string): { from: string; line: number }[] {
    return this.backlinkMap.get(path) ?? [];
  }

  private taskCache: { version: number; list: TaskItem[]; links: LinkLine[] } | undefined;

  /** Every task, inline and file. Worked out once per change to the index; callers must not modify the list. */
  tasks(): TaskItem[] {
    return this.taskData().list;
  }

  /** The checkbox lines that only link to a task note. They are not in `tasks()`; the task note is. */
  linkLines(): LinkLine[] {
    return this.taskData().links;
  }

  /** The link lines that point at one task note. */
  linkedLines(taskPath: string): LinkLine[] {
    return this.linkLines().filter((l) => l.taskPath === taskPath);
  }

  private taskData(): { list: TaskItem[]; links: LinkLine[] } {
    if (this.taskCache?.version === this.version) return this.taskCache;
    const data = this.buildTasks();
    this.taskCache = { version: this.version, ...data };
    return this.taskCache;
  }

  private buildTasks(): { list: TaskItem[]; links: LinkLine[] } {
    const out: TaskItem[] = [];
    const links: LinkLine[] = [];
    for (const n of this.notes.values()) {
      for (const t of n.tasks) {
        const target = t.linkTarget;
        const dest = target ? this.resolveLink(n, { kind: 'wiki', target, line: t.line }).path : undefined;
        if (dest && dest !== n.path && this.notes.get(dest)?.fileTask) {
          links.push({ path: n.path, line: t.line, col: t.col, raw: t.raw, done: t.state === 'x', taskPath: dest });
          continue;
        }
        out.push(inlineItem(n, t));
      }
      if (n.fileTask) {
        const f = n.fileTask;
        out.push({
          id: `${n.path}:${f.statusLine}`,
          kind: 'file',
          path: n.path,
          line: f.statusLine,
          title: n.title,
          done: f.done,
          due: f.due,
          start: f.start,
          created: f.created,
          waiting: f.waiting,
          priority: f.priority,
          completed: f.completed,
          recur: f.recur,
          who: peopleOf(n.frontmatter.people),
          tags: n.tags,
          status: f.status,
        });
      }
    }
    if (links.length) {
      const files = new Map(out.filter((x) => x.kind === 'file').map((x) => [x.path, x]));
      for (const l of links) {
        const task = files.get(l.taskPath);
        if (task) (task.linkedFrom ??= []).push({ path: l.path, line: l.line });
      }
    }
    return { list: out, links };
  }

  getTask(id: string): TaskItem | undefined {
    return this.tasks().find((t) => t.id === id);
  }
}

/** `people: [Dana, sam]` in a task file's frontmatter, as the `@dana` names an inline task uses. */
function peopleOf(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\s]+/) : [];
  return list
    .map((x) => String(x).trim().replace(/^@/, '').toLowerCase().replace(/\s+/g, '-'))
    .filter(Boolean)
    .map((x) => `@${x}`);
}

function inlineItem(n: Note, t: InlineTask): TaskItem {
  return {
    id: `${n.path}:${t.line}`,
    kind: 'inline',
    path: n.path,
    line: t.line,
    title: t.title,
    done: t.state === 'x',
    due: t.due,
    start: t.start,
    created: t.created,
    waiting: t.waiting,
    priority: t.priority,
    status: t.status,
    completed: t.completed,
    recur: t.recur,
    who: t.who,
    projects: t.projects.length ? t.projects : undefined,
    tags: t.tags,
    sub: t.sub,
  };
}
