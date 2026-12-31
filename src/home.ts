import { applyBulk, planBulk } from './bulk';
import { localDateOf } from './dates';
import { fieldOf, listOf } from './fields';
import { isUntended } from './note-kind';
import { toHubTask, type HubTask } from './hub';
import type { TaskItem, VaultIndex } from './index';
import type { Note } from './parse';
import { addDays, notStarted } from './query';
import type { VaultStorage } from './storage';
import { StaleError, type ChangeResult } from './writeback';

/**
 * What the Home screen shows, all worked out from the notes and nothing stored:
 * what needs filing, what has slipped, what you are waiting on, the week ahead, and where you left off.
 */
export interface TriageItem {
  kind: 'note' | 'task';
  path: string;
  title: string;
  /** For a task note: its id, so it can be ticked or rescheduled. */
  id?: string;
  /** When it was made, if it says so. */
  created?: string;
}

const hasProject = (n: Note): boolean => listOf(fieldOf(n.frontmatter, 'project')?.value).length > 0;
const isTaskNote = (n: Note): boolean => !!n.fileTask;

/** A note's `start:` as an ISO day, from the task fields or from the frontmatter of a plain note. */
function startOf(n: Note): string | undefined {
  if (n.fileTask?.start) return n.fileTask.start;
  const v = n.frontmatter.start;
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : undefined;
}

/**
 * What is waiting in the Inbox: untended notes (no `type:`: a quick note you meant to come back to, or a file that came
 * from outside), and open task notes that belong to no project and have no date or tags. Where a file sits decides nothing.
 * Any decision takes an item out: saying what a note is (`type:`), planning a task, tagging it, or putting it off until a
 * `start:` day that has not come yet (it returns on that day). Newest first. Pass `today` to honour put-off items.
 */
export function triage(index: VaultIndex, today?: string): TriageItem[] {
  const out: TriageItem[] = [];
  for (const n of index.notes.values()) {
    const later = !!today && (startOf(n) ?? '') > today;
    if (later) continue;
    if (isTaskNote(n)) {
      if (!n.fileTask?.done && !hasProject(n) && !n.fileTask?.due && n.tags.length === 0)
        out.push({ kind: 'task', path: n.path, title: n.title, id: `${n.path}:${n.fileTask?.statusLine}`, created: n.fileTask?.created });
      continue;
    }
    if (isUntended(n)) {
      out.push({
        kind: 'note',
        path: n.path,
        title: n.title,
        created: typeof n.frontmatter.created === 'string' ? n.frontmatter.created : localDateOf(n.mtime),
      });
    }
  }
  return out.sort((a, b) => (b.created ?? '').localeCompare(a.created ?? '') || a.title.localeCompare(b.title));
}

/** Every task in the vault with its fields read tolerantly (the hub's reading, but across all projects). */
export function allTasks(index: VaultIndex): HubTask[] {
  return index.tasks().flatMap((t) => {
    const n = index.notes.get(t.path);
    return n ? [toHubTask(t, n)] : [];
  });
}

export function daysSince(iso: string | undefined, today: string): number | undefined {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return undefined;
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)) / 86400000);
}

/** Tasks marked waiting (status or #waiting), longest first, with how long they have waited: since the `waiting:` day if the task has one, else since it was created. */
export function waitingOn(index: VaultIndex, today: string): { task: HubTask; days?: number }[] {
  return allTasks(index)
    .filter((t) => t.status === 'waiting')
    .map((task) => ({ task, days: daysSince(task.item.waiting ?? task.item.created, today) }))
    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || a.task.item.title.localeCompare(b.task.item.title));
}

/** Mark a task as waiting on someone, in one guarded edit: its status becomes waiting (stamped with today) and the person is added. */
export async function waitOn(storage: VaultStorage, index: VaultIndex, task: TaskItem, who: string, today: string): Promise<ChangeResult> {
  const plan = await planBulk(storage, index, [task.id], { kind: 'waiting', who, on: today });
  const edit = plan.edits[0];
  if (!edit) return { path: task.path, line: task.line, before: '', after: '', written: false };
  const [change] = await applyBulk(storage, index, [edit]);
  if (!change) throw new StaleError(task.path, task.line);
  return change;
}

/** One person's share of the waiting list. `person` is empty for tasks that name nobody. */
export interface WaitingGroup {
  person: string;
  items: { task: HubTask; days?: number }[];
}

/**
 * What you are waiting on, grouped by the person (the first `@name` on the task). The group waiting longest comes first, and the tasks
 * that name nobody come last. Inside a group, longest first, as in `waitingOn`.
 */
export function waitingByPerson(index: VaultIndex, today: string, list: { task: HubTask; days?: number }[] = waitingOn(index, today)): WaitingGroup[] {
  const groups = new Map<string, WaitingGroup>();
  for (const w of list) {
    const person = (w.task.people[0] ?? '').replace(/^@/, '');
    const key = person.toLowerCase();
    const g = groups.get(key) ?? { person, items: [] };
    g.items.push(w);
    groups.set(key, g);
  }
  const longest = (g: WaitingGroup): number => g.items[0]?.days ?? -1;
  return [...groups.values()].sort((a, b) => Number(!a.person) - Number(!b.person) || longest(b) - longest(a) || a.person.localeCompare(b.person));
}

/** Open tasks whose date has passed, longest overdue first. */
export function slipped(index: VaultIndex, today: string): HubTask[] {
  return allTasks(index)
    .filter((t) => t.status !== 'done' && t.due && t.due < today && !notStarted(t.item, today))
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || a.item.title.localeCompare(b.item.title));
}

export interface DayCount {
  date: string;
  open: number;
  tasks: HubTask[];
}

/** The next seven days, starting today, with the open tasks due on each. */
export function weekAhead(index: VaultIndex, today: string): DayCount[] {
  const all = allTasks(index).filter((t) => t.status !== 'done' && t.due);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i);
    const tasks = all.filter((t) => t.due === date);
    return { date, open: tasks.length, tasks };
  });
}

/** Open tasks with no date at all, the ones a week plan has to place. */
export function undated(index: VaultIndex): HubTask[] {
  return allTasks(index).filter((t) => t.status !== 'done' && !t.due);
}

/** File or tend a note: say what it is (`type`, only when it has none), add it to a project and add tags. See `tend.ts`. */
export { tendNote as fileItem } from './tend';

/** Change one task's due date (or clear it) with the same guarded edit the bulk changes use. */
export async function reschedule(storage: VaultStorage, index: VaultIndex, task: TaskItem, date: string | null): Promise<ChangeResult> {
  const plan = await planBulk(storage, index, [task.id], { kind: 'due', date });
  const edit = plan.edits[0];
  if (!edit) return { path: task.path, line: task.line, before: '', after: '', written: false };
  const [change] = await applyBulk(storage, index, [edit]);
  if (!change) throw new StaleError(task.path, task.line);
  return change;
}

/** Set a task's priority (a letter A to Z, or null to clear it) through the same guarded edit. */
export async function setPriority(storage: VaultStorage, index: VaultIndex, task: TaskItem, letter: string | null): Promise<ChangeResult> {
  const plan = await planBulk(storage, index, [task.id], { kind: 'priority', letter });
  const edit = plan.edits[0];
  if (!edit) return { path: task.path, line: task.line, before: '', after: '', written: false };
  const [change] = await applyBulk(storage, index, [edit]);
  if (!change) throw new StaleError(task.path, task.line);
  return change;
}

/** Every note last changed on the given local day, newest first (the same order as the Notes screen's Modified today). */
export function changedToday(index: VaultIndex, today: string): Note[] {
  return [...index.notes.values()].filter((n) => localDateOf(n.mtime) === today).sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path));
}
