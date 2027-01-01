import { normalizeDate } from './fields';
import { allTasks } from './home';
import type { VaultIndex } from './index';
import { journalDay } from './journal';
import { noteKind } from './note-kind';
import { addDays } from './query';

/**
 * The calendar: everything with a day on it (tasks across their dates, journal entries, and notes by their `date:` or
 * `created:`), laid out on a month, a week or an agenda. All of it is read from the notes each time; dragging a task to another day
 * changes its due date in its own file.
 */
export type CalKind = 'task' | 'note' | 'journal';

export interface CalEvent {
  date: string;
  kind: CalKind;
  title: string;
  path: string;
  line?: number;
  /** A task's id, so it can be moved or ticked. */
  id?: string;
  done: boolean;
  /** A note's type, such as `meeting`. */
  type?: string;
  /** A task that spans several days: its first and last day, and whether this is the first or the last of them. */
  span?: { from: string; to: string };
}

/** The most days one task is drawn across, so a task with an old start and a far date cannot fill the calendar. */
const MAX_SPAN = 366;

/**
 * The days a task is on the calendar. From its `start:` to the day it was finished; if it has no finished day, to its due
 * date; with no start, on its due date alone. A finished task with no due date and no start is on the day it was finished.
 * An end before the start counts as the start day. Returns nothing for a task with no date at all.
 */
export function taskSpan(t: { start?: string; due?: string; completed?: string; done: boolean }): { from: string; to: string } | undefined {
  if (t.start) {
    const end = (t.done ? t.completed : undefined) ?? t.due ?? t.start;
    return { from: t.start, to: end < t.start ? t.start : end };
  }
  const day = t.due ?? (t.done ? t.completed : undefined);
  return day ? { from: day, to: day } : undefined;
}

/**
 * Everything on the calendar from `from` to `to` (inclusive), by date then title: tasks across the days they span,
 * journal entries on their day, and other notes on their `date:` (a meeting) or else the day in their `created:` line.
 * `kinds` leaves out what is switched off.
 */
export function eventsBetween(
  index: VaultIndex,
  from: string,
  to: string,
  kinds: ReadonlySet<CalKind> = new Set<CalKind>(['task', 'note', 'journal']),
): CalEvent[] {
  const out: CalEvent[] = [];
  if (kinds.has('task'))
    for (const t of allTasks(index)) {
      const span = taskSpan({ start: t.item.start, due: t.due, completed: t.item.completed, done: t.status === 'done' });
      if (!span || span.to < from || span.from > to) continue;
      const multi = span.from !== span.to;
      const first = span.from < from ? from : span.from;
      const last = span.to > to ? to : span.to;
      let n = 0;
      for (let d = first; d <= last && n < MAX_SPAN; d = addDays(d, 1), n++)
        out.push({
          date: d,
          kind: 'task',
          title: t.item.title,
          path: t.item.path,
          line: t.item.line,
          id: t.item.id,
          done: t.status === 'done',
          span: multi ? span : undefined,
        });
    }
  for (const n of index.notes.values()) {
    if (n.fileTask) continue; // a task note is already there as a task
    const isJournal = noteKind(n) === 'journal';
    if (isJournal ? !kinds.has('journal') : !kinds.has('note')) continue;
    const d = (isJournal ? journalDay(n) : undefined) ?? normalizeDate(n.frontmatter.date) ?? normalizeDate(n.frontmatter.created);
    if (d && d >= from && d <= to)
      out.push({
        date: d,
        kind: isJournal ? 'journal' : 'note',
        title: n.title,
        path: n.path,
        done: false,
        type: typeof n.frontmatter.type === 'string' ? n.frontmatter.type : undefined,
      });
  }
  const rank = (k: CalKind): number => (k === 'journal' ? 0 : k === 'note' ? 1 : 2);
  return out.sort((a, b) => a.date.localeCompare(b.date) || rank(a.kind) - rank(b.kind) || a.title.localeCompare(b.title));
}

const first = (iso: string): string => `${iso.slice(0, 7)}-01`;

/** The first day of the week a date falls in: Monday, or Sunday when `first` is 0. */
export function weekStart(iso: string, first: 0 | 1 = 1): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return addDays(iso, -((d.getUTCDay() + 7 - first) % 7));
}

/** The seven days of the week a date falls in, starting on Monday (or Sunday when `first` is 0). */
export function weekOf(iso: string, first: 0 | 1 = 1): string[] {
  const s = weekStart(iso, first);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

/** The weeks that cover a month. Always whole weeks, four to six of them. */
export function monthGrid(anchor: string, first: 0 | 1 = 1): string[][] {
  const start = `${anchor.slice(0, 7)}-01`;
  const d = new Date(`${start}T00:00:00Z`);
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  const last = addDays(next, -1);
  const weeks: string[][] = [];
  for (let w = weekStart(start, first); w <= last; w = addDays(w, 7)) weeks.push(weekOf(w, first));
  return weeks;
}

/** The first day of the month `n` months from a date's month (negative for earlier). */
export function addMonths(iso: string, n: number): string {
  const d = new Date(`${first(iso)}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 10);
}

export function monthLabel(iso: string): string {
  return new Date(`${first(iso)}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
