import { listOf, normalizeDate } from './fields';
import { allTasks, daysSince } from './home';
import type { HubTask } from './hub';
import { notStarted } from './query';
import type { VaultIndex } from './index';
import type { Note } from './parse';
import { isPersonNote, noteKind } from './note-kind';

/**
 * People, worked out from your own notes: `@dana` on a task, `people:` or `attendees:` in frontmatter, and notes
 * of `type: person`. A person note (title, file name and `aliases:`) joins the different spellings of a name
 * into one person. Nothing is stored and nothing has to be set up.
 */
export const slugName = (s: string): string =>
  s
    .trim()
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

const MENTION = /(?:^|[\s(])@([\p{L}\p{N}_][\p{L}\p{N}_-]*)/gu;

export interface Person {
  /** The name everything is filed under: the person note's file name, or the name as written. */
  key: string;
  /** How to show it: the person note's title, or the name as written. */
  name: string;
  /** The person's own note, if there is one. */
  note?: Note;
  open: number;
  waiting: number;
  overdue: number;
  /** Notes that mention them (people fields, attendees, or @name in the text), not counting their own note. */
  notes: number;
  /** The newest change among notes that mention them (ms), or 0. */
  lastSeen: number;
}

/** Spellings of a name that mean the same person, from person notes. */
function aliasMap(index: VaultIndex): Map<string, string> {
  const m = new Map<string, string>();
  for (const n of index.notes.values()) {
    if (!isPersonNote(n)) continue;
    const key = slugName(n.name);
    for (const s of [n.name, n.title, ...listOf(n.frontmatter.aliases)]) if (slugName(s)) m.set(slugName(s), key);
  }
  return m;
}

/** The people a note names: its people fields and its @mentions. */
function namesIn(n: Note): string[] {
  const out = new Set<string>();
  for (const k of ['people', 'attendees', 'owner', 'assignee']) for (const p of listOf(n.frontmatter[k])) out.add(p);
  // Not the frontmatter (read above), and not code: an `@handle` in a code block is not a person.
  const text = n.text.replace(/^---[\s\S]*?\n---/, '').replace(/^([ \t]*)(```|~~~)[^\n]*\n[\s\S]*?\n[ \t]*\2[^\n]*$/gm, '');
  for (const m of text.matchAll(MENTION)) out.add(m[1] as string);
  return [...out];
}

export interface PeopleIndex {
  people: Person[];
  /** Tasks by person key. */
  tasks: Map<string, HubTask[]>;
  /** Notes that mention a person, by key. */
  mentions: Map<string, Note[]>;
  resolve: (name: string) => string;
}

export function buildPeople(index: VaultIndex, today: string): PeopleIndex {
  const alias = aliasMap(index);
  const resolve = (s: string): string => {
    const k = slugName(s);
    return alias.get(k) ?? k;
  };
  const display = new Map<string, string>();
  const notes = new Map<string, Note>();
  for (const n of index.notes.values()) {
    if (isPersonNote(n)) {
      const k = slugName(n.name);
      notes.set(k, n);
      display.set(k, n.title);
    }
  }
  const see = (name: string): string => {
    const k = resolve(name);
    if (k && !display.has(k)) display.set(k, name.replace(/^@/, ''));
    return k;
  };
  const tasks = new Map<string, HubTask[]>();
  for (const t of allTasks(index)) {
    for (const p of new Set(t.people.map(see).filter(Boolean))) tasks.set(p, [...(tasks.get(p) ?? []), t]);
  }
  const mentions = new Map<string, Note[]>();
  for (const n of index.notes.values()) {
    const own = isPersonNote(n) ? slugName(n.name) : '';
    for (const p of new Set(namesIn(n).map(see).filter(Boolean))) if (p !== own) mentions.set(p, [...(mentions.get(p) ?? []), n]);
  }
  const keys = new Set([...display.keys()].filter((k) => tasks.has(k) || mentions.has(k) || notes.has(k)));
  const people: Person[] = [...keys].map((key) => {
    const ts = tasks.get(key) ?? [];
    const open = ts.filter((t) => t.status !== 'done');
    const ms = mentions.get(key) ?? [];
    return {
      key,
      name: display.get(key) ?? key,
      note: notes.get(key),
      open: open.length,
      waiting: open.filter((t) => t.status === 'waiting').length,
      overdue: open.filter((t) => t.due && t.due < today && !notStarted(t.item, today)).length,
      notes: ms.filter((n) => !n.fileTask).length,
      lastSeen: ms.reduce((m, n) => Math.max(m, n.mtime), 0),
    };
  });
  people.sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  return { people, tasks, mentions, resolve };
}

export interface PersonPage {
  person: Person;
  open: HubTask[];
  waiting: HubTask[];
  done: number;
  /** Notes with a date (meetings) that name them, newest first. Journal entries are listed on their own. */
  meetings: Note[];
  /** Journal entries that name them, newest first. */
  journals: Note[];
  /** Other notes that name them, newest first. */
  notes: Note[];
  /** Whole days since they last appeared in a note, if ever. */
  quietDays?: number;
}

export function personPage(p: PeopleIndex, key: string, today: string): PersonPage | undefined {
  const person = p.people.find((x) => x.key === key);
  if (!person) return undefined;
  const ts = p.tasks.get(key) ?? [];
  const ms = (p.mentions.get(key) ?? []).filter((n) => !n.fileTask).sort((a, b) => b.mtime - a.mtime);
  const dated = (n: Note): boolean => !!normalizeDate(n.frontmatter.date);
  const isJournal = (n: Note): boolean => noteKind(n) === 'journal';
  const when = (n: Note): string => normalizeDate(n.frontmatter.date) ?? n.name;
  const journals = ms.filter(isJournal).sort((a, b) => when(b).localeCompare(when(a)));
  const meetings = ms
    .filter((n) => dated(n) && !isJournal(n))
    .sort((a, b) => (normalizeDate(b.frontmatter.date) ?? '').localeCompare(normalizeDate(a.frontmatter.date) ?? ''));
  const last = person.lastSeen ? new Date(person.lastSeen).toISOString().slice(0, 10) : undefined;
  return {
    person,
    open: ts
      .filter((t) => t.status !== 'done' && t.status !== 'waiting')
      .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.item.title.localeCompare(b.item.title)),
    waiting: ts.filter((t) => t.status === 'waiting'),
    done: ts.filter((t) => t.status === 'done').length,
    meetings,
    journals,
    notes: ms.filter((n) => !dated(n) && !isJournal(n)),
    quietDays: daysSince(last, today),
  };
}

export interface Naming {
  path: string;
  title: string;
  /** The first line that names them: a people field, or an `@name` in the text. */
  line: number;
  context: string;
  /** The note's own date, or the day it was last changed, for ordering. */
  when: string;
}

/** The fields that name a person in frontmatter. */
const NAMING_FIELDS = ['people', 'attendees', 'owner', 'assignee'];

/**
 * The first line of a note that names a person: the people, attendees, owner or assignee field, or an `@name` in the text
 * (not in code). `is` says whether a name is that person. Line is 1-based, and 1 when the note names them nowhere on a line
 * of its own; the context is that line, trimmed, or empty.
 */
export function mentionLine(n: Note, is: (name: string) => boolean): { line: number; context: string } {
  const fields = NAMING_FIELDS;
  const lines = n.text.split('\n');
  let fmEnd = 0;
  if ((lines[0] ?? '').replace(/\r$/, '') === '---') {
    const e = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\r?$/.test(l));
    if (e > 0) fmEnd = e;
  }
  let line = 0;
  if (fmEnd) {
    const named = fields.some((k) => listOf(n.frontmatter[k]).some(is));
    if (named) {
      const at = lines.findIndex(
        (l, i) => i > 0 && i < fmEnd && new RegExp(`^(${fields.join('|')})\\s*:`, 'i').test(l) && fields.some((k) => listOf(n.frontmatter[k]).some(is)),
      );
      line = at >= 0 ? at + 1 : 0;
    }
  }
  if (!line) {
    let inFence = false;
    for (let i = fmEnd ? fmEnd + 1 : 0; i < lines.length && !line; i++) {
      const raw = (lines[i] ?? '').replace(/\r$/, '');
      if (/^\s*(```|~~~)/.test(raw)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      for (const m of raw.matchAll(MENTION)) if (is(m[1] as string)) line = i + 1;
    }
  }
  const context = line ? (lines[line - 1] ?? '').replace(/\r$/, '').trim().slice(0, 200) : '';
  return { line: line || 1, context };
}

const namingCache = new WeakMap<VaultIndex, { version: number; byPath: Map<string, Naming[]> }>();

/**
 * Every note that names this person, newest first: the person note is the one at `path` (its title, file name or `aliases:`
 * join the spellings), and a note names them in a people, attendees, owner or assignee field, or with `@name` in its text.
 * Task notes count too. Empty for a note that is not a person.
 */
export function notesNaming(index: VaultIndex, path: string): Naming[] {
  const me = index.notes.get(path);
  if (!me || !isPersonNote(me)) return [];
  let cached = namingCache.get(index);
  if (cached?.version !== index.version) {
    cached = { version: index.version, byPath: new Map() };
    namingCache.set(index, cached);
  }
  const hit = cached.byPath.get(path);
  if (hit) return hit;

  const alias = aliasMap(index);
  const key = slugName(me.name);
  const is = (name: string): boolean => (alias.get(slugName(name)) ?? slugName(name)) === key;
  const out: Naming[] = [];
  for (const n of index.notes.values()) {
    if (n.path === path) continue;
    if (!namesIn(n).some(is)) continue;
    const { line, context } = mentionLine(n, is);
    out.push({
      path: n.path,
      title: n.title,
      line,
      context,
      when: normalizeDate(n.frontmatter.date) ?? new Date(n.mtime).toISOString().slice(0, 10),
    });
  }
  out.sort((a, b) => b.when.localeCompare(a.when) || a.title.localeCompare(b.title));
  cached.byPath.set(path, out);
  return out;
}
