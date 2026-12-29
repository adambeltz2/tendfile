import { bestLinkTarget } from './fixes';
import { listOf, normalizeDate } from './fields';
import { addFrontmatterListItem, setFrontmatterField } from './frontmatter';
import { dirname, type LinkLine, type TaskItem, type VaultIndex } from './index';
import { noteKind } from './note-kind';
import type { Note } from './parse';
import { taskFileName } from './capture';
import { ExistsError, type VaultStorage } from './storage';
import { makeTaskNote, type MadeTaskNote } from './tasklink';
import { BUILT_IN, numberTitle, renderTemplate, templateExtras, type Rendered, type Template } from './templates';
import { kindForPrompt } from './vocabulary';
import { groupByProject, type ProjectGroup } from './topic-projects';

/**
 * Meetings and topics, built from the files as they are.
 *
 * A meeting is one note (`type: meeting`) with a `date:`. A topic is a note you keep up to date
 * (`type: topic`). A meeting links to the topics it discussed, so a topic's meetings are its back-links.
 * `series:` names a recurring meeting (its title when it says nothing), and `previous: "[[Meeting]]"` is the link to the meeting before it.
 * Nothing here is stored outside the files.
 */

/** A topic nobody has discussed for longer than this many days is "gone quiet". */
export const QUIET_DAYS = 14;

export const isMeetingNote = (n: Note): boolean => !n.fileTask && noteKind(n) === 'meeting';

/** A topic note: `type: topic`. */
export function isTopicNote(n: Note): boolean {
  const type = (n.type ?? '').trim().toLowerCase();
  return type === 'topic' || type === 'topics';
}

/** The day a meeting was held: its `date:`, else a date at the start of its file name. */
export function meetingDate(n: Note): string | undefined {
  return normalizeDate(n.frontmatter.date) ?? /^(\d{4}-\d{2}-\d{2})\b/.exec(n.name)?.[1];
}

/** The series a meeting belongs to: `series:`, else its title (so meetings made from the template with one title are one series). */
export function seriesOf(n: Note): string {
  const s = n.frontmatter.series;
  return (typeof s === 'string' || typeof s === 'number' ? String(s).trim() : '') || n.title;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface SeriesMeeting {
  path: string;
  title: string;
  /** The day it was held, or the day its file last changed. */
  date: string;
  /** The first line of what was written in it, to tell the meetings apart. */
  context: string;
}

/**
 * The other meetings in this meeting's series (`series:`, else the same title), newest first, and the day this one was held.
 * Undefined for a note that is not a meeting.
 */
export function seriesMeetings(index: VaultIndex, path: string): { series: string; date: string; others: SeriesMeeting[] } | undefined {
  const me = index.notes.get(path);
  if (!me || !isMeetingNote(me)) return undefined;
  const series = seriesOf(me);
  const key = series.toLowerCase();
  const dayOf = (n: Note): string => meetingDate(n) ?? new Date(n.mtime).toISOString().slice(0, 10);
  const others: SeriesMeeting[] = [];
  for (const n of index.notes.values()) {
    if (n.path === path || !isMeetingNote(n) || seriesOf(n).toLowerCase() !== key) continue;
    const lines = n.text.split('\n');
    let at = 0;
    if ((lines[0] ?? '').replace(/\r$/, '') === '---') {
      const e = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\r?$/.test(l));
      if (e > 0) at = e + 1;
    }
    const first = lines.slice(at).find((l) => l.trim() && !/^previous:/i.test(l.trim()));
    others.push({ path: n.path, title: n.title, date: dayOf(n), context: (first ?? '').replace(/\r$/, '').trim().slice(0, 160) });
  }
  others.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  return { series, date: dayOf(me), others };
}

/* ---------- the chain of meetings ---------- */

/** The meeting before this one, from its `previous:` link. */
export function previousMeeting(index: VaultIndex, n: Note): string | undefined {
  const lines = n.text.split('\n');
  const link = n.links.find((l) => l.kind === 'wiki' && /^previous:/.test(lines[l.line - 1] ?? ''));
  const dest = link ? index.resolveLink(n, link).path : undefined;
  return dest && dest !== n.path ? dest : undefined;
}

const nextCache = new WeakMap<VaultIndex, { version: number; map: Map<string, string[]> }>();
function nextMap(index: VaultIndex): Map<string, string[]> {
  const hit = nextCache.get(index);
  if (hit?.version === index.version) return hit.map;
  const map = new Map<string, string[]>();
  for (const n of index.notes.values()) {
    if (!n.text.includes('previous:')) continue;
    const prev = previousMeeting(index, n);
    if (prev) map.set(prev, [...(map.get(prev) ?? []), n.path]);
  }
  nextCache.set(index, { version: index.version, map });
  return map;
}

export interface MeetingRef {
  path: string;
  title: string;
  date?: string;
}

const ref = (n: Note): MeetingRef => ({ path: n.path, title: n.title, date: meetingDate(n) });

/** The meetings either side of this one, worked out from `previous:` links. Nothing is stored. */
export function meetingChain(index: VaultIndex, path: string): { previous?: MeetingRef; next: MeetingRef[] } {
  const n = index.notes.get(path);
  if (!n) return { next: [] };
  const prev = previousMeeting(index, n);
  const previous = prev ? index.notes.get(prev) : undefined;
  const next = (nextMap(index).get(path) ?? [])
    .map((p) => index.notes.get(p))
    .filter((x): x is Note => !!x)
    .map(ref)
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.path.localeCompare(b.path));
  return { previous: previous ? ref(previous) : undefined, next };
}

/* ---------- topics ---------- */

interface TopicStats {
  /** The newest day a meeting that has happened discussed it. */
  last?: string;
  meetings: MeetingRef[];
  series: Set<string>;
  /** Open tasks about it: in the topic note, or on a meeting line that links it or sits under a list item that does. */
  open: Set<string>;
}

const indentOf = (l: string): number => (/^[ \t]*/.exec(l)?.[0] ?? '').replace(/\t/g, '    ').length;

/** The lines that hold a task about a topic: the link's own line, and every list item above it that it is indented under. */
function lineAndParents(lines: string[], lineNo: number): number[] {
  const out = [lineNo];
  let indent = indentOf(lines[lineNo - 1] ?? '');
  for (let k = lineNo - 2; k >= 0 && indent > 0; k--) {
    const l = lines[k] ?? '';
    if (!l.trim()) continue;
    if (indentOf(l) < indent) {
      out.push(k + 1);
      indent = indentOf(l);
    }
  }
  return out;
}

/** Tags too general to mean "this topic": a topic may carry them without claiming everything that has them. */
const GENERIC_TAGS = new Set(['topic', 'topics', 'meeting', 'meetings', 'note', 'notes']);

/** The tags a topic claims, from its own `tags:` line. Anything tagged with one of them, in any note, belongs to the topic. */
export function topicTags(n: Note): string[] {
  const out = new Set<string>();
  for (const t of listOf(n.frontmatter.tags)) {
    const g = t.replace(/^#/, '').trim().toLowerCase();
    if (g && !GENERIC_TAGS.has(g)) out.add(g);
  }
  return [...out];
}

const TAG_TOKEN = /(?:^|[\s(])#([\p{L}\p{N}_/-]+)/gu;

/** The lines (1-based) of a note that carry one of these tags. */
function taggedLines(text: string, claimed: ReadonlyMap<string, string[]>): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>();
  text.split('\n').forEach((l, i) => {
    for (const m of l.matchAll(TAG_TOKEN)) {
      for (const p of claimed.get((m[1] ?? '').toLowerCase()) ?? []) out.set(i + 1, (out.get(i + 1) ?? new Set()).add(p));
    }
  });
  return out;
}

const statsCache = new WeakMap<VaultIndex, { version: number; today: string; map: Map<string, TopicStats> }>();

/** Per topic: when it was last discussed, the meetings, and the open tasks about it. Worked out once per change to the index. */
function topicStats(index: VaultIndex, today: string): Map<string, TopicStats> {
  const hit = statsCache.get(index);
  if (hit && hit.version === index.version && hit.today === today) return hit.map;
  const map = new Map<string, TopicStats>();
  const topics = [...index.notes.values()].filter(isTopicNote);
  if (topics.length) {
    const stat = (p: string): TopicStats => {
      let s = map.get(p);
      if (!s) map.set(p, (s = { meetings: [], series: new Set(), open: new Set() }));
      return s;
    };
    for (const t of topics) stat(t.path);
    // A topic that claims a tag collects everything tagged with it, as well as everything that links to it.
    const claimed = new Map<string, string[]>();
    for (const t of topics) for (const g of topicTags(t)) claimed.set(g, [...(claimed.get(g) ?? []), t.path]);
    const inline = new Map<string, TaskItem[]>();
    const fileTasks = new Map<string, TaskItem>();
    for (const t of index.tasks()) {
      if (t.done) continue;
      if (t.kind === 'file') fileTasks.set(t.path, t);
      else inline.set(t.path, [...(inline.get(t.path) ?? []), t]);
      for (const g of t.tags ?? []) for (const p of claimed.get(g.toLowerCase()) ?? []) stat(p).open.add(t.id);
    }
    const linkLines = new Map<string, LinkLine[]>();
    for (const l of index.linkLines()) if (!l.done) linkLines.set(l.path, [...(linkLines.get(l.path) ?? []), l]);
    for (const t of topics) for (const x of inline.get(t.path) ?? []) stat(t.path).open.add(x.id); // a task written in the topic note itself

    // A link is as good as a tag: a task that names a topic belongs under it, wherever it is written, and still sits on its one line.
    // 1. An inline task whose own line links to a topic.
    for (const [path, tasks] of inline) {
      const n = index.notes.get(path);
      if (!n || !n.links.length || isMeetingNote(n)) continue; // a meeting's links are read with their nesting below
      const open = new Map<number, TaskItem[]>();
      for (const t of tasks) open.set(t.line, [...(open.get(t.line) ?? []), t]);
      for (const l of n.links) {
        const here = open.get(l.line);
        if (!here) continue;
        const dest = index.resolveLink(n, l).path;
        if (dest && map.has(dest) && dest !== n.path) for (const t of here) stat(dest).open.add(t.id);
      }
    }
    // 2. A task note whose text links to a topic.
    for (const [path, t] of fileTasks) {
      const n = index.notes.get(path);
      if (!n) continue;
      for (const l of n.links) {
        const dest = index.resolveLink(n, l).path;
        if (dest && map.has(dest) && dest !== n.path) stat(dest).open.add(t.id);
      }
    }
    // 3. A checkbox line in a topic note that links to a task note (`- [ ] [[Task]]`).
    for (const t of topics) {
      for (const l of linkLines.get(t.path) ?? []) {
        const task = fileTasks.get(l.taskPath);
        if (task) stat(t.path).open.add(task.id);
      }
    }

    for (const m of index.notes.values()) {
      if (!isMeetingNote(m)) continue;
      const byLine = new Map<number, Set<string>>();
      for (const l of m.links) {
        const dest = index.resolveLink(m, l).path;
        if (!dest || !map.has(dest) || dest === m.path) continue;
        byLine.set(l.line, (byLine.get(l.line) ?? new Set()).add(dest));
      }
      if (claimed.size && m.tags.some((g) => claimed.has(g)))
        for (const [line, tops] of taggedLines(m.text, claimed))
          for (const p of tops) if (p !== m.path) byLine.set(line, (byLine.get(line) ?? new Set()).add(p));
      if (!byLine.size) continue;
      const date = meetingDate(m);
      const held = !date || date <= today; // a meeting still ahead has not discussed anything yet
      const seen = new Set<string>();
      for (const tops of byLine.values())
        for (const p of tops) {
          if (seen.has(p)) continue;
          seen.add(p);
          if (!held) continue;
          const s = stat(p);
          s.meetings.push(ref(m));
          s.series.add(seriesOf(m));
          if (date && (!s.last || date > s.last)) s.last = date;
        }
      const lines = m.text.split('\n');
      const about = (lineNo: number): Set<string> => {
        const out = new Set<string>();
        for (const k of lineAndParents(lines, lineNo)) for (const p of byLine.get(k) ?? []) out.add(p);
        return out;
      };
      for (const t of inline.get(m.path) ?? []) for (const p of about(t.line)) stat(p).open.add(t.id);
      for (const l of linkLines.get(m.path) ?? []) {
        const task = fileTasks.get(l.taskPath);
        if (task) for (const p of about(l.line)) stat(p).open.add(task.id);
      }
    }
  }
  statsCache.set(index, { version: index.version, today, map });
  return map;
}

export interface Topic {
  path: string;
  title: string;
  /** The newest day a meeting discussed it. */
  last?: string;
  /** Days since then, when that is known. */
  quietDays?: number;
  meetings: number;
  open: number;
  series: string[];
}

/** Every topic note, with when it was last discussed. Used by the Topics screen. */
export function listTopics(index: VaultIndex, today: string): Topic[] {
  const stats = topicStats(index, today);
  const out: Topic[] = [];
  for (const n of index.notes.values()) {
    if (!isTopicNote(n)) continue;
    const s = stats.get(n.path);
    out.push({
      path: n.path,
      title: n.title,
      last: s?.last,
      quietDays: s?.last ? daysBetween(s.last, today) : undefined,
      meetings: s?.meetings.length ?? 0,
      open: s?.open.size ?? 0,
      series: [...(s?.series ?? [])].sort(),
    });
  }
  return out;
}

export interface TopicDetail {
  topic: Topic;
  /** The meetings that discussed it, newest first. */
  meetings: MeetingRef[];
  /** Its open tasks, soonest due first. */
  actions: TaskItem[];
}

export function topicDetail(index: VaultIndex, path: string, today: string): TopicDetail | undefined {
  const topic = listTopics(index, today).find((t) => t.path === path);
  if (!topic) return undefined;
  const s = topicStats(index, today).get(path);
  const ids = s?.open ?? new Set<string>();
  const actions = index.tasks().filter((t) => ids.has(t.id));
  actions.sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.title.localeCompare(b.title));
  const meetings = [...(s?.meetings ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.path.localeCompare(b.path));
  return { topic, meetings, actions };
}

export interface ContextLine {
  /** What was written, without its list marker, and with this topic's own link or tag taken out. */
  text: string;
  /** 0 for the line that mentions the topic, 1 and up for the lines indented under it. */
  depth: number;
}

export interface TopicMention {
  meeting: MeetingRef;
  lines: ContextLine[];
}

export interface TopicContext {
  topic: Topic;
  /** The tags this topic claims (from its own tags: line). */
  tags: string[];
  /** Open tasks about it, soonest due first. */
  actions: TaskItem[];
  /** The same tasks under the project each belongs to (a topic spans projects), the ones in no project last. */
  byProject: ProjectGroup[];
  /** The meetings that discussed it, newest first, with what was written under it. */
  meetings: TopicMention[];
  /** Other notes that link to it or carry its tag (not the meetings above). */
  also: { path: string; title: string }[];
}

const MARKER = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;

/** The mention line itself (if it says more than the link or tag) and the lines indented under it. */
function contextLines(lines: string[], lineNo: number, strip: (s: string) => string): ContextLine[] {
  const base = indentOf(lines[lineNo - 1] ?? '');
  const out: ContextLine[] = [];
  const self = strip((lines[lineNo - 1] ?? '').replace(MARKER, '')).trim();
  if (self) out.push({ text: self, depth: 0 });
  let n = 0;
  for (let k = lineNo; k < lines.length && n < 12; k++) {
    const l = lines[k] ?? '';
    if (!l.trim()) continue;
    const ind = indentOf(l);
    if (ind <= base) break;
    const text = strip(l.replace(MARKER, '')).trim();
    if (text) {
      out.push({ text, depth: Math.max(0, Math.min(3, Math.ceil((ind - base) / 2) - (self ? 0 : 1))) });
      n++;
    }
  }
  return out;
}

/**
 * Everything a topic page gathers, worked out from the files each time and never stored: its open tasks, the meetings that discussed
 * it with what was written under the link (or the tag), and the other notes that mention it.
 */
const contextCache = new WeakMap<VaultIndex, { version: number; today: string; path: string; value: TopicContext | undefined }>();

export function topicContext(index: VaultIndex, path: string, today: string): TopicContext | undefined {
  // The side panel asks again after every keystroke's redraw, so the same answer is kept until a note, the day or the topic changes.
  const hit = contextCache.get(index);
  if (hit && hit.version === index.version && hit.today === today && hit.path === path) return hit.value;
  const value = buildTopicContext(index, path, today);
  contextCache.set(index, { version: index.version, today, path, value });
  return value;
}

function buildTopicContext(index: VaultIndex, path: string, today: string): TopicContext | undefined {
  const t = index.notes.get(path);
  const detail = topicDetail(index, path, today);
  if (!t || !detail) return undefined;
  const tags = topicTags(t);
  const claimed = new Map<string, string[]>(tags.map((g) => [g, [path]]));
  const meetings: TopicMention[] = [];
  for (const ref of detail.meetings) {
    const m = index.notes.get(ref.path);
    if (!m) continue;
    const lines = m.text.split('\n');
    const at = new Map<number, true>();
    for (const l of m.links) if (index.resolveLink(m, l).path === path) at.set(l.line, true);
    if (tags.length) for (const line of taggedLines(m.text, claimed).keys()) at.set(line, true);
    const SELF = '\u0000';
    const strip = (raw: string): string => {
      const s = raw
        .replace(/\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (all, target: string) => {
          const dest = index.resolveLink(m, { kind: 'wiki', target: target.trim(), line: 0 }).path;
          return dest === path ? SELF : all;
        })
        .replace(TAG_TOKEN, (all, g: string) => (tags.includes(g.toLowerCase()) ? all.slice(0, all.length - g.length - 1) : all));
      // A line that is only this topic's link adds nothing; inside a sentence the link reads as the topic's name.
      if (s.trim() === SELF) return '';
      return s.replace(SELF, t.title).replace(/\s{2,}/g, ' ');
    };
    const seen = new Set<string>();
    const out: ContextLine[] = [];
    for (const line of [...at.keys()].sort((a, b) => a - b))
      for (const c of contextLines(lines, line, strip)) {
        const key = `${c.depth}:${c.text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(c);
      }
    meetings.push({ meeting: ref, lines: out });
  }
  const shown = new Set([path, ...meetings.map((x) => x.meeting.path)]);
  const also: { path: string; title: string }[] = [];
  const add = (p: string): void => {
    const n = index.notes.get(p);
    if (n && !shown.has(p) && !also.some((x) => x.path === p) && also.length < 20) also.push({ path: p, title: n.title });
  };
  for (const b of index.backlinks(path)) add(b.from);
  if (tags.length) for (const n of index.notes.values()) if (n.tags.some((g) => tags.includes(g))) add(n.path);
  return { topic: detail.topic, tags, actions: detail.actions, byProject: groupByProject(index, detail.actions), meetings, also };
}

export interface MeetingTopic {
  path: string;
  title: string;
  /** The day it was discussed before this meeting, if it was. */
  before?: string;
  /** How many meetings that have happened discussed it, this one included when it is behind us. */
  meetings: number;
  open: number;
}

/** The topics a meeting links to, each with when it came up before. Shown beside the meeting note. */
export function meetingTopics(index: VaultIndex, path: string, today: string): MeetingTopic[] {
  const n = index.notes.get(path);
  if (!n || !isMeetingNote(n) || !n.links.length) return [];
  const stats = topicStats(index, today);
  const here = meetingDate(n);
  const out = new Map<string, MeetingTopic>();
  for (const l of n.links) {
    const dest = index.resolveLink(n, l).path;
    const t = dest ? index.notes.get(dest) : undefined;
    const s = dest ? stats.get(dest) : undefined;
    if (!dest || !t || !s || out.has(dest)) continue;
    const earlier = s.meetings.filter((m) => m.path !== path && m.date && (!here || m.date < here)).map((m) => m.date as string);
    out.set(dest, { path: dest, title: t.title, before: earlier.sort().pop(), meetings: s.meetings.length, open: s.open.size });
  }
  return [...out.values()];
}

/* ---------- the next meeting ---------- */

export interface NextTopic {
  path: string;
  title: string;
  /** It is on the agenda of the meeting being continued. */
  onLast: boolean;
  open: number;
  last?: string;
  quietDays?: number;
  /** Ticked to start with: it has open actions and was on the last agenda, or it has gone quiet. */
  checked: boolean;
}

export interface NextAction {
  /** An inline task's id, or the task note's path for a line that already links to one. */
  key: string;
  kind: 'inline' | 'linked';
  title: string;
  due?: string;
  who: string[];
}

export interface NextMeetingPlan {
  from: string;
  series: string;
  title: string;
  /** Day for the next meeting: the gap between the last two, else a week, after this one. */
  date: string;
  gapDays: number;
  people: string;
  project: string;
  topics: NextTopic[];
  actions: NextAction[];
}

export interface NextMeetingOptions {
  date: string;
  /** The name of the new meeting: its title, and its file name. Empty means the suggested one. */
  name?: string;
  /** Paths of the topic notes to put on the agenda. */
  topics: string[];
  /** Keys of the open actions to carry over. */
  actions: string[];
}

const LEADING_DATE = /^(\d{4})([-./])(\d{1,2})\2(\d{1,2})(?!\d)/;

/** A name that starts with a day (`2026.12.17 - Daily PMO`, `2026-12-17 Standup`), so its file needs no date put in front. */
export const startsWithDate = (name: string): boolean => LEADING_DATE.test(name.trim());

/**
 * The name offered for the next meeting of a series: the series' title, and when that title begins with a day, that day swapped for the new
 * one in the same style (`2026.12.17 - Daily PMO` on 2026-12-28 becomes `2026.12.28 - Daily PMO`). Only a suggestion: the dialog lets you type another.
 */
export function nextMeetingName(title: string, date: string): string {
  const m = LEADING_DATE.exec(title.trim());
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || !d) return title;
  const sep = m[2] as string;
  const pad = (m[3] as string).length === 2 && (m[4] as string).length === 2;
  const month = pad ? (d[2] as string) : String(Number(d[2]));
  const day = pad ? (d[3] as string) : String(Number(d[3]));
  return `${d[1]}${sep}${month}${sep}${day}${title.trim().slice(m[0].length)}`;
}

/** What Next meeting offers for a meeting note. Writes nothing. */
export function planNextMeeting(index: VaultIndex, path: string, today: string): NextMeetingPlan {
  const n = index.notes.get(path);
  if (!n || !isMeetingNote(n)) throw new Error('That is not a meeting note.');
  const series = seriesOf(n);
  const here = meetingDate(n);
  // The gap is how far this meeting was after the one before it, when there is one; otherwise a week.
  const before = previousMeeting(index, n) ?? undefined;
  const beforeDate = before ? meetingDate(index.notes.get(before) as Note) : undefined;
  const gap = here && beforeDate && daysBetween(beforeDate, here) > 0 ? daysBetween(beforeDate, here) : 7;
  const date = addDays(here ?? today, gap);

  const stats = topicStats(index, today);
  const wanted = new Set<string>();
  const onLast = new Set<string>();
  for (const m of index.notes.values()) {
    if (!isMeetingNote(m) || seriesOf(m).toLowerCase() !== series.toLowerCase()) continue;
    for (const l of m.links) {
      const dest = index.resolveLink(m, l).path;
      if (dest && stats.has(dest)) {
        wanted.add(dest);
        if (m.path === path) onLast.add(dest);
      }
    }
  }
  const topics: NextTopic[] = [...wanted]
    .map((p): NextTopic => {
      const t = index.notes.get(p) as Note;
      const s = stats.get(p);
      const quietDays = s?.last ? daysBetween(s.last, date) : undefined;
      const open = s?.open.size ?? 0;
      const last = onLast.has(p);
      return {
        path: p,
        title: t.title,
        onLast: last,
        open,
        last: s?.last,
        quietDays,
        checked: (last && open > 0) || (quietDays !== undefined && quietDays > QUIET_DAYS),
      };
    })
    .sort((a, b) => Number(b.checked) - Number(a.checked) || Number(b.onLast) - Number(a.onLast) || a.title.localeCompare(b.title));

  const actions: NextAction[] = [];
  for (const t of index.tasks())
    if (t.path === path && t.kind === 'inline' && !t.done) actions.push({ key: t.id, kind: 'inline', title: t.title, due: t.due, who: t.who });
  const files = new Map(
    index
      .tasks()
      .filter((t) => t.kind === 'file')
      .map((t) => [t.path, t]),
  );
  for (const l of index.linkLines()) {
    const t = l.path === path && !l.done ? files.get(l.taskPath) : undefined;
    if (t) actions.push({ key: t.path, kind: 'linked', title: t.title, due: t.due, who: t.who });
  }
  actions.sort((a, b) => a.title.localeCompare(b.title));

  return {
    from: path,
    series,
    title: n.title,
    date,
    gapDays: gap,
    people: listOf(n.frontmatter.people).join(', '),
    project: listOf(n.frontmatter.project)[0] ?? '',
    topics,
    actions,
  };
}

const yamlValue = (v: string): string => (/^[\w][^:#]*$/.test(v) && !/\s$/.test(v) ? v : JSON.stringify(v));

/** The built-in Meeting template, or the person's own `Meeting` template when they have one. */
export function meetingTemplate(templates: Template[] | undefined): Template {
  return templates?.find((t) => t.name.toLowerCase() === 'meeting') ?? (BUILT_IN.find((t) => t.name === 'Meeting') as Template);
}

/** Put list lines under a heading (or at the end under a new one). Empty bullets in the template's own list are dropped. */
function putUnder(lines: string[], heading: RegExp, newHeading: string, add: string[], dropEmpty: boolean): string[] {
  if (!add.length) return lines;
  const at = lines.findIndex((l) => heading.test(l));
  if (at < 0) {
    const body = [...lines];
    while (body.length && body[body.length - 1] === '') body.pop();
    return [...body, '', newHeading, ...add, ''];
  }
  let end = at + 1;
  while (end < lines.length && !/^#{1,6}\s/.test(lines[end] ?? '')) end++;
  const block = lines.slice(at + 1, end);
  const kept = dropEmpty ? block.filter((l) => !/^\s*[-*+]\s*$/.test(l)) : block;
  return [...lines.slice(0, at + 1), ...add, ...kept, ...lines.slice(end)];
}

/**
 * The next meeting's file, without writing anything: the Meeting template for its name, folder and frontmatter, with `series:` and
 * `previous:` added, the chosen topics under its agenda and the chosen actions as links under its action items. `linkFor` says what to
 * write inside `[[ ]]` for a task note.
 */
export function composeNextMeeting(
  index: VaultIndex,
  plan: NextMeetingPlan,
  opts: NextMeetingOptions,
  today: string,
  template: Template,
  linkFor: (a: NextAction) => string,
): Rendered {
  const values: Record<string, string> = {};
  const name = (opts.name ?? '').trim() || nextMeetingName(plan.title, opts.date || today);
  for (const p of template.prompts) {
    const kind = kindForPrompt(p.id);
    values[p.id] = p.id === 'title' ? name : kind === 'people' ? plan.people : kind === 'projects' ? plan.project : p.default;
  }
  // A series reuses one title, so the next meeting's file always carries its date, whatever the template's own file name says.
  // A name that already starts with its day is the file name as it stands: the date is not put in front of it a second time.
  const dated = startsWithDate(name)
    ? { ...template, filename: '{{title}}' }
    : /\{\{date\}\}/.test(template.filename)
      ? template
      : { ...template, filename: `{{date}} ${template.filename}` };
  const r = renderTemplate(dated, { ...templateExtras(index), ...values }, opts.date || today);
  const from = index.notes.get(plan.from) as Note;
  // The next meeting sits beside the one before it (a series kept in projects/x/meetings/daily pmo/ stays there), not wherever the
  // template's own file name would put it. Only the file name comes from the template. Where a file sits is a convenience: the note
  // says what it is and which series it belongs to in its own frontmatter.
  const folder = dirname(from.path);
  r.path = folder ? `${folder}/${r.path.slice(r.path.lastIndexOf('/') + 1)}` : r.path.slice(r.path.lastIndexOf('/') + 1);
  let content = setFrontmatterField(r.content, 'series', yamlValue(plan.series));
  content = setFrontmatterField(content, 'previous', JSON.stringify(`[[${bestLinkTarget(index, plan.from, from.path)}]]`));

  const topicLines = plan.topics.filter((t) => opts.topics.includes(t.path)).map((t) => `- [[${bestLinkTarget(index, plan.from, t.path)}]]`);
  const actionLines = plan.actions.filter((a) => opts.actions.includes(a.key)).map((a) => `- [ ] [[${linkFor(a)}]]`);
  let lines = content.split('\n');
  lines = putUnder(lines, /^#{1,6}\s+(agenda|topics)\s*$/i, '## Topics', topicLines, true);
  lines = putUnder(lines, /^#{1,6}\s+action items?\s*$/i, '## Action items', actionLines, false);
  content = lines.join('\n');
  // Start typing in the first empty action line, when the template has one.
  const blank = content.lastIndexOf('\n- [ ] \n');
  return { path: r.path, content, cursor: blank >= 0 ? blank + '\n- [ ] '.length : undefined };
}

/** The file Next meeting would make, for the dialog's preview. Task notes that do not exist yet are named the way they will be. */
export function previewNextMeeting(index: VaultIndex, plan: NextMeetingPlan, opts: NextMeetingOptions, today: string, template: Template): Rendered {
  return composeNextMeeting(index, plan, opts, today, template, (a) => (a.kind === 'linked' ? bestLinkTarget(index, plan.from, a.key) : taskFileName(a.title)));
}

export interface MadeMeeting {
  /** The new meeting note. */
  path: string;
  content: string;
  cursor?: number;
  /** Task notes made from open lines of the last meeting, so both meetings link to one task. */
  tasks: MadeTaskNote[];
}

/**
 * Make the next meeting. Each carried-over action that is a line in the last meeting becomes a task note (its line there turns into a
 * link, as "Make this its own task note" does), and the new meeting links to it, so ticking it in either meeting ticks it everywhere. The
 * new note is made last; if its name is taken, " 2" is added. Every write is guarded and nothing is overwritten.
 */
export async function makeNextMeeting(
  storage: VaultStorage,
  index: VaultIndex,
  path: string,
  opts: NextMeetingOptions,
  today: string,
  template: Template,
): Promise<MadeMeeting> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.date)) throw new Error('Pick a date for the next meeting.');
  const plan = planNextMeeting(index, path, today);
  const made: MadeTaskNote[] = [];
  const targets = new Map<string, string>();
  for (const a of plan.actions) {
    if (!opts.actions.includes(a.key)) continue;
    if (a.kind === 'linked') {
      targets.set(a.key, bestLinkTarget(index, path, a.key));
      continue;
    }
    const m = await makeTaskNote(storage, index, a.key, today);
    made.push(m);
    targets.set(a.key, bestLinkTarget(index, path, m.path));
  }
  const r = composeNextMeeting(index, plan, opts, today, template, (a) => targets.get(a.key) ?? taskFileName(a.title));
  const rendered = await createFromTemplateContent(storage, index, r);
  return { ...rendered, tasks: made };
}

/** Create the rendered file, adding " 2", " 3" to the name (and the title) when it is taken. */
async function createFromTemplateContent(storage: VaultStorage, index: VaultIndex, r: Rendered): Promise<Rendered> {
  const base = r.path.replace(/\.md$/i, '');
  for (let n = 1; n < 1000; n++) {
    const p = n === 1 ? r.path : `${base} ${n}.md`;
    const same = n === 1 ? { content: r.content, cursor: r.cursor } : numberTitle(r.content, r.cursor, n);
    try {
      await storage.create(p, same.content);
      await index.refreshFile(p);
      return { ...r, ...same, path: p };
    } catch (e) {
      if (!(e instanceof ExistsError)) throw e;
    }
  }
  throw new Error(`Could not find a free file name for ${r.path}`);
}

/* ---------- checks on topics (Vault health) ---------- */

/** A tag used in several meetings that no topic claims, so what it marks gathers nowhere. */
export interface StrayTag {
  tag: string;
  /** How many lines carry it, and in how many meetings. */
  lines: number;
  meetings: number;
}

/** A topic with open work that no meeting has discussed for a long time. */
export interface QuietTopic {
  path: string;
  title: string;
  days: number;
  open: number;
}

/** A topic counts as quiet after this many days, when it still has open actions. */
export const HEALTH_QUIET_DAYS = 30;

export interface TopicHealth {
  strayTags: StrayTag[];
  quietTopics: QuietTopic[];
}

/** Advice, never a blocker: tags in meetings that no topic collects, and topics with open actions that have gone quiet. */
const healthCache = new WeakMap<VaultIndex, { version: number; today: string; value: TopicHealth }>();

export function topicHealth(index: VaultIndex, today: string): TopicHealth {
  // Vault health redraws often and this reads every meeting, so the answer is kept until a note or the day changes.
  const hit = healthCache.get(index);
  if (hit && hit.version === index.version && hit.today === today) return hit.value;
  const value = buildTopicHealth(index, today);
  healthCache.set(index, { version: index.version, today, value });
  return value;
}

function buildTopicHealth(index: VaultIndex, today: string): TopicHealth {
  const claimed = new Set<string>();
  const slugs = new Set<string>();
  for (const n of index.notes.values())
    if (isTopicNote(n)) {
      for (const g of topicTags(n)) claimed.add(g);
      slugs.add(
        n.title
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, '-')
          .replace(/^-+|-+$/g, ''),
      );
    }
  const counts = new Map<string, { lines: number; meetings: Set<string> }>();
  for (const m of index.notes.values()) {
    if (!isMeetingNote(m)) continue;
    m.text.split('\n').forEach((l) => {
      for (const t of l.matchAll(TAG_TOKEN)) {
        const g = (t[1] ?? '').toLowerCase();
        if (!g || GENERIC_TAGS.has(g) || g === 'followup' || claimed.has(g) || slugs.has(g)) continue;
        const c = counts.get(g) ?? { lines: 0, meetings: new Set<string>() };
        c.lines++;
        c.meetings.add(m.path);
        counts.set(g, c);
      }
    });
  }
  const strayTags = [...counts]
    .filter(([, c]) => c.meetings.size >= 2)
    .map(([tag, c]) => ({ tag, lines: c.lines, meetings: c.meetings.size }))
    .sort((a, b) => b.lines - a.lines || a.tag.localeCompare(b.tag));
  const quietTopics = listTopics(index, today)
    .filter((t) => t.open > 0 && t.quietDays !== undefined && t.quietDays > HEALTH_QUIET_DAYS)
    .map((t) => ({ path: t.path, title: t.title, days: t.quietDays as number, open: t.open }))
    .sort((a, b) => b.days - a.days);
  return { strayTags, quietTopics };
}

/** The title a new topic gets from a tag: "zaelab-uat" becomes "Zaelab Uat". */
export const titleForTag = (tag: string): string =>
  tag
    .split(/[-_/]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

/** Make a topic note that claims a tag, from the Topic template. Never overwrites a note: a taken name gets " 2". Returns where it went. */
export async function createTopicForTag(storage: VaultStorage, index: VaultIndex, tag: string, today: string): Promise<string> {
  const t = BUILT_IN.find((x) => x.name === 'Topic');
  if (!t) throw new Error('The Topic template is missing.');
  const r = renderTemplate(t, { ...templateExtras(index), title: titleForTag(tag) }, today);
  const content = addFrontmatterListItem(r.content, 'tags', tag.toLowerCase());
  const base = r.path.replace(/\.md$/i, '');
  for (let n = 1; n < 1000; n++) {
    const path = n === 1 ? r.path : `${base} ${n}.md`;
    try {
      await storage.create(path, content);
      await index.refreshFile(path);
      return path;
    } catch (e) {
      if (!(e instanceof ExistsError)) throw e;
    }
  }
  throw new Error(`Could not find a free file name for ${r.path}`);
}
