import type { TaskItem, VaultIndex } from './index';
import { localDateOf, localToday } from './dates';
import type { Note } from './parse';
import { byPriority } from './priority';
import { phraseDate } from './natural-date';
import { projectScope, type ProjectScope } from './projects';

/** A task with a start date that has not come yet: it is not due for attention, so Overdue and Today leave it out. */
export function notStarted(t: { start?: string }, today: string): boolean {
  return !!t.start && t.start > today;
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const byDue = (a: TaskItem, b: TaskItem) =>
  byPriority(a.priority, b.priority) || (a.due ?? '').localeCompare(b.due ?? '') || a.path.localeCompare(b.path) || a.line - b.line;

export interface TodayView {
  overdue: TaskItem[];
  today: TaskItem[];
  thisWeek: TaskItem[];
}

/**
 * The Today list: open tasks that are late, due today, or due in the next 7 days.
 * `keep` lists task ids to show even though they are done, so a task you just ticked
 * stays on screen (struck through) instead of vanishing under your cursor.
 */
export function todayView(tasks: TaskItem[], today: string, keep?: ReadonlySet<string>): TodayView {
  const open = tasks.filter((t) => (!t.done || keep?.has(t.id)) && t.due && !notStarted(t, today));
  const week = addDays(today, 7);
  return {
    overdue: open.filter((t) => t.due! < today).sort(byDue),
    today: open.filter((t) => t.due === today).sort(byDue),
    thisWeek: open.filter((t) => t.due! > today && t.due! <= week).sort(byDue),
  };
}

/**
 * The text searches compare: lower case, accents dropped, and `- . _ /` read as spaces, so `2026-12-11` finds `2026.12.11` and `cafe`
 * finds `Café`. One character in, one character out, so a position in the result is a position in the original (the highlighter uses it).
 */
export function fold(s: string): string {
  let t = s.toLowerCase();
  if (/[^\u0000-\u007f]/.test(t)) {
    t = t.replace(/[^\u0000-\u007f]/g, (c) => {
      const d = c.normalize('NFD');
      return d.length > 1 && /^\p{M}+$/u.test(d.slice(1)) ? (d[0] as string) : c;
    });
  }
  return t.replace(/[-._/\\]/g, ' ');
}

/** The date a `due:` value names: a date, or a word quick add also understands (today, tomorrow, yesterday, friday, eom). */
function dueDate(v: string, today: string): string | undefined {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  if (v === 'yesterday') return addDays(today, -1);
  return phraseDate([v], today);
}

export interface ParsedQuery {
  words: string[];
  tags: string[];
  folders: string[];
  /** `project:` names, as typed. */
  projects: string[];
  types: string[];
  is: string[];
  who: string[];
  due: { op: '<' | '>' | '='; date: string }[];
  /** `modified:` and `created:` tests, already worked out against today. `since` means on or after. */
  modified: DateTest[];
  created: DateTest[];
  /** Operator terms whose date could not be read (`due:blah`). They match nothing, and the Search screen says so. */
  unreadable: string[];
}

export interface DateTest {
  op: '<' | '>' | '=' | 'since';
  date: string;
}

/**
 * A day word for modified: and created:  today, yesterday, week, month, 3d (the last 3 days), 2w,
 * a date, or <date and >date. Returns undefined for something it cannot read.
 */
export function parseDateTest(v: string, today: string): DateTest | undefined {
  if (v === 'today') return { op: '=', date: today };
  if (v === 'yesterday') return { op: '=', date: addDays(today, -1) };
  if (v === 'week') return { op: 'since', date: addDays(today, -7) };
  if (v === 'month') return { op: 'since', date: addDays(today, -30) };
  const rel = /^(\d{1,3})([dw])$/.exec(v);
  if (rel) return { op: 'since', date: addDays(today, -Number(rel[1]) * (rel[2] === 'w' ? 7 : 1)) };
  const m = /^([<>]?)(\d{4}-\d{2}-\d{2})$/.exec(v);
  if (m) return { op: (m[1] || '=') as DateTest['op'], date: m[2]! };
  return undefined;
}

function dateOk(day: string | undefined, tests: DateTest[]): boolean {
  return tests.every(
    (t) => !!day && t.date !== 'invalid' && (t.op === '<' ? day < t.date : t.op === '>' ? day > t.date : t.op === 'since' ? day >= t.date : day === t.date),
  );
}

/** The words of a query: a quoted phrase is one word, and so is a value in quotes after an operator (project:"Website relaunch"). */
function tokens(q: string): string[] {
  return q.match(/[^\s"]*"[^"]*"|\S+/g) ?? [];
}

/** Takes the `project:` terms out of a filter box, leaving the rest to match as plain text (the Notes list filter). */
export function splitProjectTerms(q: string): { rest: string; projects: string[] } {
  const projects: string[] = [];
  const rest: string[] = [];
  for (const tok of tokens(q)) {
    if (tok.toLowerCase().startsWith('project:') && tok.length > 8) projects.push(tok.slice(8).replace(/"/g, ''));
    else rest.push(tok);
  }
  return { rest: rest.join(' '), projects };
}

/** Words plus operators: tag:x  #x  folder:x  project:name  type:x  is:task|note|open|done  due:<date  @name  "a phrase" */
export function parseQuery(q: string, today: string = localToday()): ParsedQuery {
  const p: ParsedQuery = { words: [], tags: [], folders: [], projects: [], types: [], is: [], who: [], due: [], modified: [], created: [], unreadable: [] };
  for (const tok of tokens(q)) {
    const l = tok.toLowerCase();
    if (l.startsWith('tag:')) p.tags.push(l.slice(4));
    else if (l.startsWith('#') && l.length > 1) p.tags.push(l.slice(1));
    else if (l.startsWith('folder:')) p.folders.push(l.slice(7));
    else if (l.startsWith('project:') && l.length > 8) p.projects.push(l.slice(8).replace(/"/g, ''));
    else if (l.startsWith('type:')) p.types.push(l.slice(5));
    else if (l.startsWith('is:')) p.is.push(l.slice(3));
    else if (l.startsWith('modified:') || l.startsWith('created:')) {
      const mod = l.startsWith('modified:');
      // Something unreadable matches nothing, rather than being ignored and showing everything.
      const test = parseDateTest(l.slice(mod ? 9 : 8), today);
      if (!test && l.slice(mod ? 9 : 8)) p.unreadable.push(tok);
      (mod ? p.modified : p.created).push(test ?? { op: '=', date: 'invalid' });
    } else if (l.startsWith('due:')) {
      const v = l.slice(4);
      const op = v[0] === '<' || v[0] === '>' ? (v[0] as '<' | '>') : '=';
      const raw = op === '=' ? v : v.slice(1);
      const date = dueDate(raw, today);
      if (!date && raw) p.unreadable.push(tok); // typing `due:` alone is not yet a mistake
      p.due.push({ op, date: date ?? 'invalid' });
    } else if (l.startsWith('@') && l.length > 1) p.who.push(l);
    else p.words.push(l.replace(/"/g, ''));
  }
  return p;
}

export interface SearchHit {
  kind: 'note' | 'task';
  path: string;
  title: string;
  line?: number;
  snippet?: string;
  tags: string[];
  due?: string;
  done?: boolean;
  id?: string;
  /** Notes only: when the file was last changed (ms since 1970). */
  mtime?: number;
}

function dueOk(due: string | undefined, p: ParsedQuery): boolean {
  return p.due.every((d) => !!due && d.date !== 'invalid' && (d.op === '<' ? due < d.date : d.op === '>' ? due > d.date : due === d.date));
}

function noteCreated(n: Note): string | undefined {
  const c = n.fileTask?.created ?? n.frontmatter.created;
  const s = c === undefined ? '' : String(c).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
}

/** What a note is searched on, folded. Kept per parsed note, so a note that changed (it is parsed again) is folded again and an unchanged one is not. */
const hayOf = new WeakMap<Note, string>();
function noteHay(n: Note): string {
  let h = hayOf.get(n);
  if (h === undefined) {
    h = fold(`${n.title}\n${n.text}\n${n.path}\n${n.tags.join(' ')}`);
    hayOf.set(n, h);
  }
  return h;
}

function noteMatches(n: Note, p: ParsedQuery, fw: string[], scopes: ProjectScope[]): boolean {
  if (!dateOk(localDateOf(n.mtime), p.modified) || (p.created.length && !dateOk(noteCreated(n), p.created))) return false;
  if (p.due.length || p.is.some((x) => x === 'task' || x === 'open' || x === 'done')) return false;
  if (p.tags.some((t) => !n.tags.includes(t))) return false;
  if (p.folders.some((f) => !n.path.toLowerCase().startsWith(f))) return false;
  if (scopes.some((s) => !s.note(n.path))) return false;
  if (p.types.some((t) => t !== n.type?.toLowerCase())) return false;
  const hay = noteHay(n);
  if (p.who.some((w) => !hay.includes(fold(w.slice(1))))) return false;
  return fw.every((w) => hay.includes(w));
}

function taskMatches(t: TaskItem, n: Note | undefined, p: ParsedQuery, fw: string[], scopes: ProjectScope[]): boolean {
  // A task has no modified time of its own, so modified: lists notes only.
  if (p.modified.length) return false;
  if (p.created.length && !dateOk(t.created, p.created)) return false;
  if (p.is.includes('note')) return false;
  if (p.is.includes('open') && t.done) return false;
  if (p.is.includes('done') && !t.done) return false;
  if (!dueOk(t.due, p)) return false;
  const tags = new Set([...t.tags, ...(n?.tags ?? [])]);
  if (p.tags.some((x) => !tags.has(x))) return false;
  if (p.folders.some((f) => !t.path.toLowerCase().startsWith(f))) return false;
  if (scopes.some((s) => !s.task(t))) return false;
  if (p.types.some((x) => x !== 'task' && x !== n?.type?.toLowerCase())) return false;
  if (p.who.some((w) => !t.who.includes(w) && !fold(t.title).includes(fold(w.slice(1))))) return false;
  const hay = fold(`${t.title} ${t.path} ${[...tags].join(' ')}`);
  return fw.every((w) => hay.includes(w));
}

/**
 * How well a hit fits the words, for putting the best first. The whole phrase being the title (or starting or containing it) counts most,
 * then each word in the title (more at the start of a word), in a tag, in the file name, and a little for each time it is in the text.
 * Which one is not decided by where the file is kept, only by what it says.
 */
function score(title: string, file: string, tags: string[], hay: string | undefined, fw: string[]): number {
  const t = fold(title);
  const phrase = fw.join(' ');
  let s = t === phrase ? 1000 : t.startsWith(phrase) ? 600 : t.includes(phrase) ? 300 : 0;
  const f = fold(file);
  const tg = tags.map(fold);
  for (const w of fw) {
    const at = t.indexOf(w);
    if (at >= 0) s += at === 0 || t[at - 1] === ' ' ? 125 : 100;
    if (f.includes(w)) s += 40;
    if (tg.some((x) => x.includes(w))) s += 30;
    if (hay) {
      let from = 0;
      for (let k = 0; k < 5; k++) {
        const i = hay.indexOf(w, from);
        if (i < 0) break;
        s += 4;
        from = i + w.length;
      }
    }
  }
  return s;
}

const fileName = (path: string): string => (path.split('/').pop() ?? path).replace(/\.md$/i, '');

function snippet(text: string, words: string[]): string {
  const lines = text.split('\n');
  const hit = words.length
    ? lines.find((l) => {
        const f = fold(l);
        return words.some((w) => f.includes(w));
      })
    : undefined;
  return (hit ?? lines.find((l) => l.trim() && !l.startsWith('---')) ?? '').trim().slice(0, 140);
}

/**
 * The same snippet, found from where the words are in the note's folded text (the title, a newline, then the text) instead of by folding
 * every line: folding keeps positions, so the position there is the position in the text. The first line that has any word.
 */
function snippetAt(n: Note, hay: string, fw: string[]): string {
  const start = n.title.length + 1;
  const end = start + n.text.length;
  let at = -1;
  for (const w of fw) {
    const i = hay.indexOf(w, start);
    if (i >= 0 && i < end && (at < 0 || i < at)) at = i;
  }
  if (at < 0) return snippet(n.text, []);
  const from = n.text.lastIndexOf('\n', at - start - 1) + 1;
  const to = n.text.indexOf('\n', at - start);
  return n.text
    .slice(from, to < 0 ? undefined : to)
    .trim()
    .slice(0, 140);
}

/**
 * `limit` stops looking after that many notes and that many tasks, for a box that only shows the first few (the Go to palette), so those
 * come in the order they are found. Without it, hits that match words are put best first: see `score`. Asking about when (`modified:`)
 * puts the newest first instead.
 */
export function search(index: VaultIndex, q: string, today: string = localToday(), limit?: number): SearchHit[] {
  const p = parseQuery(q, today);
  // Words that are only separators (a lone "-") say nothing to look for, and finding everything for them would be no answer.
  const fw = p.words.map(fold).filter((w) => w.trim() !== '');
  if (p.words.length && !fw.length) return [];
  const scopes = p.projects.map((v) => projectScope(index, v));
  const hits: SearchHit[] = [];
  const scores = new Map<SearchHit, number>();
  const ranked = !limit && fw.length > 0 && !p.modified.length;
  for (const n of index.notes.values()) {
    if (limit && hits.length >= limit) break;
    if (noteMatches(n, p, fw, scopes)) {
      const hay = noteHay(n);
      const h: SearchHit = { kind: 'note', path: n.path, title: n.title, snippet: snippetAt(n, hay, fw), tags: n.tags, mtime: n.mtime };
      hits.push(h);
      if (ranked) scores.set(h, score(n.title, fileName(n.path), n.tags, hay, fw));
    }
  }
  // A task that is its own note would be listed twice: as the note and as the task. Keep the task, which has the tick box and the
  // date. A note that matched only by its body has no task hit, so it stays.
  const taskNotes = new Set<string>();
  let taskHits = 0;
  for (const t of index.tasks()) {
    if (limit && taskHits >= limit) break;
    const note = index.notes.get(t.path);
    if (taskMatches(t, note, p, fw, scopes)) {
      taskHits++;
      const h: SearchHit = { kind: 'task', path: t.path, title: t.title, line: t.line, tags: t.tags, due: t.due, done: t.done, id: t.id };
      hits.push(h);
      if (ranked) {
        // A finished task is less likely to be what is wanted, and it has no modified time of its own: its note's stands in.
        scores.set(h, score(t.title, '', t.tags, undefined, fw) + (t.done ? 0 : 5));
      }
      if (t.kind === 'file') taskNotes.add(t.path);
    }
  }
  if (taskNotes.size) {
    const keep = hits.filter((h) => h.kind !== 'note' || !taskNotes.has(h.path));
    hits.length = 0;
    hits.push(...keep);
  }
  if (p.modified.length) hits.sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0));
  else if (ranked) {
    const when = (h: SearchHit): number => h.mtime ?? index.notes.get(h.path)?.mtime ?? 0;
    hits.sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || (a.kind === b.kind ? 0 : a.kind === 'note' ? -1 : 1) || when(b) - when(a));
  }
  return hits;
}

/** The notes changed most recently, for the Search screen before anything is typed. */
export function recentNotes(index: VaultIndex, limit = 12): SearchHit[] {
  return [...index.notes.values()]
    .sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path))
    .slice(0, limit)
    .map((n) => ({ kind: 'note' as const, path: n.path, title: n.title, snippet: snippet(n.text, []), tags: n.tags, mtime: n.mtime }));
}
