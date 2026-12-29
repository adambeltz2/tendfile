import { fieldOf, listOf, normalizeDate, normalizeStatus, type Status } from './fields';
import type { TaskItem, VaultIndex } from './index';
import type { Note } from './parse';
import { byPriority } from './priority';
import { ALL_PROJECTS, listProjects, plusProjectTitles, plusTasks, projectNotes, type Project } from './projects';
import { addDays, notStarted } from './query';

/**
 * The project hub: every task in a project with its fields read tolerantly (so a note that lacks a field
 * just has no value for it), plus grouping, filtering and the numbers the status column shows. Nothing
 * here is stored; it is worked out from the notes each time.
 */
export interface HubTask {
  item: TaskItem;
  status: Status;
  due?: string;
  people: string[];
  tags: string[];
  note: Note;
  /** The projects it belongs to, by folder or by `project:`. Filled in for the "All tasks" view. */
  projects?: string[];
}

/**
 * Where a checkbox line lives, as the note's title and the heading above it ("Media plan › Action items"), so a task like "Call Dana"
 * says what it belongs to. Nothing for a task that is its own note, and the heading is left out when it only repeats the note's title.
 */
export function taskContext(t: HubTask): string | undefined {
  if (t.item.kind !== 'inline') return undefined;
  let heading: string | undefined;
  for (const h of t.note.headings) if (h.line < t.item.line) heading = h.text;
  const title = t.note.title;
  return heading && heading.trim().toLowerCase() !== title.trim().toLowerCase() ? `${title} › ${heading}` : title;
}

export type GroupBy = 'due' | 'status' | 'person' | 'tag' | 'note' | 'project';

export type CreatedFilter = 'today' | 'week' | 'month' | 'older' | 'none';
export const CREATED_FILTERS: [CreatedFilter, string][] = [
  ['today', 'Today'],
  ['week', 'Last 7 days'],
  ['month', 'Last 30 days'],
  ['older', 'Older than 30 days'],
  ['none', 'No created date'],
];

/** Whether a task created on `created` (if it says so) is in a created-date group, as of `today`. */
export function createdMatches(created: string | undefined, f: CreatedFilter, today: string): boolean {
  if (!created) return f === 'none';
  if (f === 'none') return false;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${created}T00:00:00Z`)) / 86400000);
  if (Number.isNaN(days)) return false;
  return f === 'today' ? days <= 0 : f === 'week' ? days <= 7 : f === 'month' ? days <= 30 : days > 30;
}

/**
 * How long ago a task was added, as a short label for its card: "today", "3d", "2w", "4mo", "2y". Nothing for a task with no created date,
 * or one dated in the future.
 */
export function ageSince(created: string | undefined, today: string): string | undefined {
  if (!created || !/^\d{4}-\d{2}-\d{2}$/.test(created)) return undefined;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${created}T00:00:00Z`)) / 86400000);
  if (Number.isNaN(days) || days < 0) return undefined;
  if (days === 0) return 'today';
  if (days < 7) return `${days}d`;
  if (days < 60) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

/** An open task this many days old, or older, is marked as having gone stale. */
export const STALE_DAYS = 30;

/**
 * How many days a task has been open when that is a month or more, counted from its created date; undefined for a younger task, one with no
 * created date, or one dated in the future. Reading only.
 */
export function staleDays(created: string | undefined, today: string): number | undefined {
  if (!created || !/^\d{4}-\d{2}-\d{2}$/.test(created)) return undefined;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${created}T00:00:00Z`)) / 86400000);
  return Number.isNaN(days) || days < STALE_DAYS ? undefined : days;
}

/** Whether a task created on `created` falls in the range, both ends included. A task with no created date is never in a range; either end can be left empty. */
export function createdInRange(created: string | undefined, from: string | undefined, to: string | undefined): boolean {
  if (!created || !/^\d{4}-\d{2}-\d{2}$/.test(created)) return false;
  return (!from || created >= from) && (!to || created <= to);
}

/** Whether the range is something to filter by: at least one end is a real date. */
export function hasCreatedRange(f: Pick<Filters, 'createdFrom' | 'createdTo'>): boolean {
  return !!f.createdFrom || !!f.createdTo;
}

/** Due-date groups for the filters panel, counting forward from today: the late and due-today tasks together (what Home's Today card lists), and the next week or month. */
export type DueFilter = 'now' | 'week' | 'month';
export const DUE_FILTERS: [DueFilter, string][] = [
  ['now', 'Late or due today'],
  ['week', 'Next 7 days'],
  ['month', 'Next 30 days'],
];

/** Whether a task due on `due` (if it says so) is in a due-date group, as of `today`. `week` and `month` start today and include it; late tasks are in `now` only. */
export function dueMatches(due: string | undefined, f: DueFilter, today: string): boolean {
  if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return false;
  if (f === 'now') return due <= today;
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  return !Number.isNaN(days) && days >= 0 && days <= (f === 'week' ? 7 : 30);
}

/** Whether a task due on `due` falls in the range, both ends included. A task with no due date is never in a range; either end can be left empty. */
export const dueInRange = createdInRange;

/** Whether the due range is something to filter by: at least one end is a real date. */
export function hasDueRange(f: Pick<Filters, 'dueFrom' | 'dueTo'>): boolean {
  return !!f.dueFrom || !!f.dueTo;
}

export interface Filters {
  text: string;
  people: string[];
  tags: string[];
  statuses: Status[];
  /** Priority letters, and `-` for a task with none. */
  priorities: string[];
  /** `overdue` is before today, `today` is due today, `later` is anything after today (Upcoming), `none` has no date. They never overlap. */
  /** The four above are the date tiles. `now` (late or due today, what the Home Today card lists), `week` and `month` are the Due section's choices. */
  due?: 'overdue' | 'today' | 'later' | 'none' | DueFilter;
  /** Or an exact range of due dates (YYYY-MM-DD), both ends included; either can be left empty. It replaces the choice above, not adds to it. */
  dueFrom?: string;
  dueTo?: string;
  /** When the task was created (its `created:` date), counting back from today: `week` is the last 7 days and includes today, `month` the last 30. */
  created?: CreatedFilter;
  /** Or an exact range of created dates (YYYY-MM-DD), both ends included; either can be left empty. It replaces the choice above, not adds to it. */
  createdFrom?: string;
  createdTo?: string;
  /** Hide finished tasks. On by default. */
  hideDone: boolean;
  /** Only tasks that are not filed in any project (the Inbox view). */
  noProject?: boolean;
  /** Show the follow-up lines (`#followup`) instead of tasks. */
  followups?: boolean;
}

export const NO_FILTERS: Filters = { text: '', people: [], tags: [], statuses: [], priorities: [], hideDone: true };

/** A new set of filters. Always use this rather than copying NO_FILTERS, whose lists would be shared. */
export function newFilters(hideDone = true): Filters {
  return { text: '', people: [], tags: [], statuses: [], priorities: [], hideDone };
}

export interface Group {
  key: string;
  title: string;
  items: HubTask[];
  total: number;
  done: number;
  late?: boolean;
}

export function toHubTask(item: TaskItem, note: Note): HubTask {
  const fm = note.frontmatter;
  let status: Status;
  let people = item.who.map((w) => w.replace(/^@/, ''));
  if (item.kind === 'file') {
    status = item.done ? 'done' : (normalizeStatus(fieldOf(fm, 'status')?.value ?? item.status) ?? 'todo');
    people = [...new Set([...people, ...listOf(fieldOf(fm, 'people')?.value).map((p) => p.replace(/^@/, '').toLowerCase().replace(/\s+/g, '-'))])];
  } else {
    status = item.done ? 'done' : ((item.status as Status | undefined) ?? (item.tags.includes('waiting') ? 'waiting' : 'todo'));
  }
  return { item, status, due: normalizeDate(item.due) ?? undefined, people, tags: item.tags, note };
}

/** Every task that belongs to the project, fields read tolerantly. */
export function hubTasks(index: VaultIndex, projectPath: string): HubTask[] {
  if (projectPath === ALL_PROJECTS) {
    // Which projects each note belongs to (it names them in `project:`), so the tasks can be grouped by project.
    const of = new Map<string, Project[]>();
    const live = new Set<string>();
    for (const p of listProjects(index)) {
      for (const n of projectNotes(index, p.path)) {
        of.set(n.path, [...(of.get(n.path) ?? []), p]);
        if (p.active) live.add(n.path);
      }
    }
    const titles = (path: string): string[] => (of.get(path) ?? []).map((p) => p.title);
    // A finished task whose only projects are archived is left out, so closed work does not crowd the list. An open
    // task always shows, wherever it lives: if it is still to do, it is still to do.
    return index.tasks().flatMap((t) => {
      const n = index.notes.get(t.path);
      if (!n) return [];
      const ps = [...new Set([...titles(n.path), ...plusProjectTitles(index, t.id)])];
      const h = { ...toHubTask(t, n), projects: ps };
      return ps.length && !live.has(n.path) && h.status === 'done' ? [] : [h];
    });
  }
  const covered = projectNotes(index, projectPath);
  const byPath = new Map(covered.map((n) => [n.path, n]));
  const out: HubTask[] = [];
  for (const t of index.tasks()) {
    const n = byPath.get(t.path);
    if (n) out.push(toHubTask(t, n));
  }
  // Tasks written in other notes that name this project with +name belong to it too.
  for (const t of plusTasks(index, projectPath)) {
    const n = index.notes.get(t.path);
    if (n) out.push(toHubTask(t, n));
  }
  return out;
}

export function applyFilters(tasks: HubTask[], f: Filters, keep?: ReadonlySet<string>, today = ''): HubTask[] {
  const q = f.text.trim().toLowerCase();
  return tasks.filter((t) => {
    if (f.hideDone && t.status === 'done' && !keep?.has(t.item.id)) return false;
    if (f.people.length && !f.people.some((p) => t.people.includes(p))) return false;
    if (f.tags.length && !f.tags.some((g) => t.tags.includes(g))) return false;
    if (f.statuses.length && !f.statuses.includes(t.status)) return false;
    if (f.priorities.length && !f.priorities.includes(t.item.priority ?? '-')) return false;
    // Typing in the search box looks through every date: a task with no date, or one that is late, is not hidden by the date view.
    const searching = q.length > 0;
    if (!searching && f.noProject && t.projects?.length) return false;
    if (f.created && !createdMatches(t.item.created, f.created, today)) return false;
    if (hasCreatedRange(f) && !createdInRange(t.item.created, f.createdFrom, f.createdTo)) return false;
    // A task just ticked stays in its place (struck through) instead of vanishing from the view it is in.
    const stillOpen = t.status !== 'done' || !!keep?.has(t.item.id);
    // A task that has not started yet is not overdue and is not for today, whatever its due date says.
    const waits = notStarted(t.item, today);
    if (!searching && f.due === 'overdue' && !(t.due && t.due < today && stillOpen && !waits)) return false;
    if (!searching && f.due === 'today' && !(t.due === today && stillOpen && !waits)) return false;
    if (!searching && f.due === 'now' && !(dueMatches(t.due, 'now', today) && stillOpen && !waits)) return false;
    if (!searching && (f.due === 'week' || f.due === 'month') && !(dueMatches(t.due, f.due, today) && stillOpen)) return false;
    if (!searching && hasDueRange(f) && !(stillOpen && dueInRange(t.due, f.dueFrom, f.dueTo))) return false;
    if (!searching && f.due === 'later' && !(t.due && t.due > today && stillOpen)) return false;
    if (!searching && f.due === 'none' && t.due) return false;
    if (q && !`${t.item.title} ${t.people.join(' ')} ${t.tags.join(' ')} ${t.note.title}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

/** The quick views over the tasks: what the Today screen's tabs used to be. Today is what needs attention: late, due today, and due in the next seven days. */
export type QuickView = 'all' | 'late' | 'today' | 'upcoming' | 'waiting' | 'inbox' | 'none' | 'followups';
export const QUICK_VIEWS: [QuickView, string][] = [
  ['all', 'All'],
  ['late', 'Late'],
  ['today', 'Today'],
  ['upcoming', 'Upcoming'],
  ['waiting', 'Waiting'],
  ['inbox', 'Inbox'],
  ['none', 'No date'],
  ['followups', 'Follow-ups'],
];
/** Views that only make sense across every project: tasks filed nowhere, and lines tagged #followup. */
export const EVERYTHING_VIEWS: QuickView[] = ['inbox', 'followups'];

/** Filters set to a quick view: its date and status, keeping any people, tags, text and the rest the user chose. */
export function filtersForView(f: Filters, v: QuickView): Filters {
  const next: Filters = { ...f, statuses: [], due: undefined, dueFrom: undefined, dueTo: undefined, noProject: undefined, followups: undefined };
  if (v === 'late') next.due = 'overdue';
  else if (v === 'today') next.due = 'today';
  else if (v === 'upcoming') next.due = 'later';
  else if (v === 'none') next.due = 'none';
  else if (v === 'waiting') next.statuses = ['waiting'];
  else if (v === 'inbox') next.noProject = true;
  else if (v === 'followups') next.followups = true;
  return next;
}

/** Whether a date view is lit in the filters panel: the view it is on, and both Late and Today while "late or due today" is on. */
export function viewLit(f: Filters, v: QuickView): boolean {
  return currentView(f) === v || (f.due === 'now' && (v === 'late' || v === 'today'));
}

/** Clicking a lit half of "late or due today" drops it, leaving the other half. Any other click is undefined (the caller's usual choice). */
export function viewAfterNowClick(f: Filters, v: QuickView): QuickView | undefined {
  return f.due === 'now' ? (v === 'late' ? 'today' : v === 'today' ? 'late' : undefined) : undefined;
}

/** Which quick view the filters are on, or undefined when the date and status filters are something else. */
export function currentView(f: Filters): QuickView | undefined {
  if (f.followups) return 'followups';
  if (f.noProject && !f.due && !f.statuses.length) return 'inbox';
  if (f.noProject) return undefined;
  if (f.due === 'overdue' && !f.statuses.length) return 'late';
  if (f.due === 'today' && !f.statuses.length) return 'today';
  if (f.due === 'later' && !f.statuses.length) return 'upcoming';
  if (f.due === 'none' && !f.statuses.length) return 'none';
  if (!f.due && f.statuses.length === 1 && f.statuses[0] === 'waiting') return 'waiting';
  if (!f.due && !f.statuses.length) return 'all';
  return undefined;
}

/** How many open tasks each quick view would show (`followups` is how many #followup lines there are). */
export function viewCounts(tasks: HubTask[], today: string, followups = 0): Record<QuickView, number> {
  const open = tasks.filter((t) => t.status !== 'done');
  return {
    all: open.length,
    late: open.filter((t) => t.due && t.due < today && !notStarted(t.item, today)).length,
    today: open.filter((t) => t.due === today && !notStarted(t.item, today)).length,
    upcoming: open.filter((t) => t.due && t.due > today).length,
    waiting: open.filter((t) => t.status === 'waiting').length,
    inbox: open.filter((t) => !t.projects?.length).length,
    none: open.filter((t) => !t.due).length,
    followups,
  };
}

const byDue = (a: HubTask, b: HubTask): number =>
  byPriority(a.item.priority, b.item.priority) ||
  (a.due ?? '9999').localeCompare(b.due ?? '9999') ||
  a.item.title.localeCompare(b.item.title) ||
  a.item.path.localeCompare(b.item.path) ||
  a.item.line - b.item.line;

/** `keep` lists task ids just ticked, which stay in their place (struck through) instead of jumping to Done. */
export function groupTasks(tasks: HubTask[], by: GroupBy, today: string, keep?: ReadonlySet<string>): Group[] {
  const week = addDays(today, 7);
  const make = (key: string, title: string, items: HubTask[], late = false): Group => ({
    key,
    title,
    items: [...items].sort(byDue),
    total: items.length,
    done: items.filter((t) => t.status === 'done').length,
    late,
  });
  const open = (t: HubTask): boolean => t.status !== 'done' || !!keep?.has(t.item.id);
  // Open tasks with a start date still ahead sit in their own group, whatever their due date.
  const live = (t: HubTask): boolean => open(t) && !notStarted(t.item, today);
  let groups: Group[];
  if (by === 'due') {
    groups = [
      make(
        'overdue',
        'Overdue',
        tasks.filter((t) => live(t) && t.due && t.due < today),
        true,
      ),
      make(
        'today',
        'Due today',
        tasks.filter((t) => live(t) && t.due === today),
      ),
      make(
        'week',
        'This week',
        tasks.filter((t) => live(t) && t.due && t.due > today && t.due <= week),
      ),
      make(
        'later',
        'Later',
        tasks.filter((t) => live(t) && t.due && t.due > week),
      ),
      make(
        'none',
        'No date',
        tasks.filter((t) => live(t) && !t.due),
      ),
      make(
        'notstarted',
        'Starts later',
        tasks.filter((t) => open(t) && notStarted(t.item, today)),
      ),
      make(
        'done',
        'Done',
        tasks.filter((t) => !open(t)),
      ),
    ];
  } else {
    const m = new Map<string, HubTask[]>();
    const put = (k: string, t: HubTask): void => void m.set(k, [...(m.get(k) ?? []), t]);
    for (const t of tasks) {
      if (by === 'status') put(t.status, t);
      else if (by === 'person') for (const p of t.people.length ? t.people : ['']) put(p, t);
      else if (by === 'tag') for (const g of t.tags.length ? t.tags : ['']) put(g, t);
      else if (by === 'project') for (const p of t.projects?.length ? t.projects : ['']) put(p.toLowerCase(), t);
      else put(t.item.path, t);
    }
    const title = (k: string): string =>
      by === 'status'
        ? (({ todo: 'To do', doing: 'Doing', waiting: 'Waiting', done: 'Done' } as Record<string, string>)[k] ?? k)
        : by === 'person'
          ? k
            ? `@${k}`
            : 'Unassigned'
          : by === 'tag'
            ? k
              ? `#${k}`
              : 'No tag'
            : by === 'project'
              ? k
                ? (tasks.flatMap((t) => t.projects ?? []).find((p) => p.toLowerCase() === k) ?? k)
                : 'No project'
              : (tasks.find((t) => t.item.path === k)?.note.title ?? k);
    const order = (k: string): number => (by === 'status' ? ['todo', 'doing', 'waiting', 'done'].indexOf(k) : k === '' ? 1 : 0);
    groups = [...m].sort((a, b) => order(a[0]) - order(b[0]) || title(a[0]).localeCompare(title(b[0]))).map(([k, v]) => make(k, title(k), v));
  }
  return groups.filter((g) => g.items.length);
}

export interface HubSummary {
  total: number;
  done: number;
  open: number;
  overdue: number;
  people: { name: string; open: number }[];
  tags: { tag: string; open: number }[];
  /** The first three open tasks by date, late ones first. */
  next: HubTask[];
  /** Tasks finished per week for the last six weeks, by the note's modified time (a close guess, not a log). */
  weekly: number[];
}

export function summarize(all: HubTask[], today: string, nowMs: number): HubSummary {
  const open = all.filter((t) => t.status !== 'done');
  const count = (xs: string[]): Map<string, number> => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
  const people = count(open.flatMap((t) => (t.people.length ? t.people : [''])));
  const tags = count(open.flatMap((t) => t.tags));
  const weekMs = 7 * 24 * 3600 * 1000;
  const weekly = Array<number>(6).fill(0);
  for (const t of all) {
    if (t.status !== 'done') continue;
    // The finish date where the task has one, otherwise when its note last changed (an estimate).
    const at = t.item.completed ? Date.parse(`${t.item.completed}T12:00:00`) : t.note.mtime;
    const ago = Math.floor((nowMs - at) / weekMs);
    if (ago >= 0 && ago < 6) weekly[5 - ago] = (weekly[5 - ago] ?? 0) + 1;
  }
  return {
    total: all.length,
    done: all.length - open.length,
    open: open.length,
    overdue: open.filter((t) => t.due && t.due < today && !notStarted(t.item, today)).length,
    people: [...people].map(([name, n]) => ({ name, open: n })).sort((a, b) => b.open - a.open || a.name.localeCompare(b.name)),
    tags: [...tags]
      .map(([tag, n]) => ({ tag, open: n }))
      .sort((a, b) => b.open - a.open || a.tag.localeCompare(b.tag))
      .slice(0, 12),
    next: [...open].sort(byDue).slice(0, 3),
    weekly,
  };
}

export interface PortfolioRow {
  project: Project;
  total: number;
  done: number;
  open: number;
  overdue: number;
  /** The earliest due date among open tasks. */
  nextDue?: string;
  /** When anything in the project last changed (ms). */
  lastChange: number;
}

/** One row per project for the portfolio table. Tasks are read once, then shared out by project. */
export function portfolio(index: VaultIndex, today: string): PortfolioRow[] {
  const all = index.tasks();
  return listProjects(index).map((project) => {
    const covered = projectNotes(index, project.path);
    const paths = new Set(covered.map((n) => n.path));
    const mine = [...all.filter((t) => paths.has(t.path)), ...plusTasks(index, project.path)].map((t) => toHubTask(t, index.notes.get(t.path) as Note));
    const open = mine.filter((t) => t.status !== 'done');
    return {
      project,
      total: mine.length,
      done: mine.length - open.length,
      open: open.length,
      overdue: open.filter((t) => t.due && t.due < today && !notStarted(t.item, today)).length,
      nextDue: open
        .map((t) => t.due)
        .filter((d): d is string => !!d)
        .sort()[0],
      lastChange: covered.reduce((m, n) => Math.max(m, n.mtime), 0),
    };
  });
}
