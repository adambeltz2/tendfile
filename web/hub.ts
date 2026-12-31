import { fmtDate, localDateOf } from '../src/dates';
import { makeOwn, makeOwnButton, originHtml, quickHooks, selectHooks, taskPanelHtml } from './today';
import { describeRecurrence } from '../src/recur';
import { applyBulk, planBulk, type BulkAction, type BulkPlan } from '../src/bulk';
import { STATUSES, type Status } from '../src/fields';
import {
  ageSince,
  staleDays,
  applyFilters,
  CREATED_FILTERS,
  DUE_FILTERS,
  hasDueRange,
  viewAfterNowClick,
  viewLit,
  createdInRange,
  createdMatches,
  hasCreatedRange,
  type CreatedFilter,
  currentView,
  EVERYTHING_VIEWS,
  filtersForView,
  groupTasks,
  hubTasks,
  newFilters,
  QUICK_VIEWS,
  summarize,
  taskContext,
  viewCounts,
  type Filters,
  type GroupBy,
  type HubTask,
  type QuickView,
} from '../src/hub';
import { dirname } from '../src/index';
import { applyFolderMove, planFolderMove } from '../src/folder-move';
import { deleteNote, planDelete, restoreNote } from '../src/delete';
import { PRIORITY_LETTERS, priorityRank } from '../src/priority';
import {
  ALL_PROJECTS,
  listFollowUps,
  listProjects,
  nextActions,
  projectDashboard,
  projectNotes,
  setProjectActive,
  type Project,
  type ProjectDashboard,
} from '../src/projects';
import { addDays, notStarted } from '../src/query';
import { setTaskStatus } from '../src/writeback';
import { errorMessage, justDone, render, rescan, state, today, writeFailure } from './store';
import { around, flush, loadNote, notes, openNote } from './notes';
import { openedRenamed } from './opened';
import { statusState } from './notes-state';
import { logHtml, priorityBadge, row, simpleRow } from './tasks';
import { quickBar } from './today';
import { boardHtml } from './hub-views';
import { downloadText } from './export';
import { tasksToCsv } from '../src/tasks-csv';
import { esc } from './util';

/**
 * The project hub: everything about one project on one page. A rail to move between projects, tabs for
 * the tasks seen as a list and a board (plus notes and recent activity), and a status column
 * that stays in view. Nothing here is stored: it is worked out from the notes each time you look.
 */
type Tab = 'tasks' | 'board' | 'notes' | 'activity';

export const hubState = {
  /** The split-view editor is showing a task's file. */
  editing: false,
  /** The Details fold under the editor (the exact lines, Reschedule, Move to Trash). */
  detailsOpen: false,
  project: '',
  tab: 'tasks' as Tab,
  groupBy: 'due' as GroupBy,
  filters: newFilters() as Filters,
  /** Groups the user opened or closed, against their default (finished work starts closed). */
  toggled: new Set<string>(),
  limits: new Map<string, number>(),
  /** The close-out confirmation is showing. */
  closing: false,
  /** Set while a close out or reopen is writing (the note, then the folder move), so the screen can say so. */
  busy: '',
  /** Reopen is asking whether to move the folder back. */
  reopening: false,
  closeMove: true,
  closeTo: '',
  reopenMove: true,
  reopenTo: '',
  statusOpen: false,
  /** Rows with every chip (status, added date, file) instead of the short row. Kept per device. */
  detailed: readDetailed(),
  /** Rows on a wide screen: a card for each task, or the compact table. Kept per device. */
  density: readDensity(),
  /** The filters panel is folded away on a wide screen. */
  paneHidden: false,
  /** The filters flyout is open on a phone. */
  flyout: false,
  /** The View menu is open. */
  viewOpen: false,
  /** Filter sections the user opened. Status and Project start open. */
  secs: new Set<string>(['status', 'project']),
  /** The task note just moved to the trash, so it can be put back. */
  trashed: undefined as undefined | { title: string; trashPath: string; originalPath: string },
  selectMode: false,
  /** Task ids ticked for a bulk change. */
  selected: new Set<string>(),
  /** What the bulk bar has typed into it, kept across redraws. */
  inputs: { status: 'doing', due: '', person: '', tag: '' },
  /** A planned change waiting for Apply, shown as the exact lines that will change. */
  preview: undefined as undefined | { label: string; plan: BulkPlan; action: BulkAction },
  /** The last change made, so it can be undone. */
  last: undefined as undefined | { label: string; edits: BulkPlan['edits'] },
  error: '',
};

function readDetailed(): boolean {
  try {
    return localStorage.getItem('plainfile-detailed-rows') === '1';
  } catch {
    return false;
  }
}

function readDensity(): 'cards' | 'compact' {
  try {
    return localStorage.getItem('plainfile-task-density') === 'compact' ? 'compact' : 'cards';
  } catch {
    return 'cards';
  }
}

const PAGE = 25;
const isNarrow = (): boolean => window.matchMedia('(max-width: 760px)').matches;

/** The compact table is showing: on a wide screen, when Compact is chosen, unless Detailed rows is on. A phone keeps its short rows. */
const tableOn = (): boolean => hubState.density === 'compact' && !hubState.detailed && !isNarrow();
/** The cards are showing: the other choice on a wide screen, unless Detailed rows is on. */
const cardsOn = (): boolean => hubState.density === 'cards' && !hubState.detailed && !isNarrow();

/**
 * The split view: on a wide screen a selected task's whole file opens in the live editor on the right, with the list
 * staying where it is. On a phone the task opens as a sheet instead.
 */
function wideEditor(): boolean {
  return !isNarrow() && hubState.tab === 'tasks' && !hubState.selectMode && !!state.selected && !!state.index?.getTask(state.selected);
}

/** What the open file's tasks look like, so the list is only redrawn when a save changed something it shows. */
const taskSig = (path: string): string =>
  JSON.stringify(
    (state.index?.tasks() ?? []).filter((t) => t.path === path).map((t) => [t.line, t.title, t.done, t.due, t.start, t.status, t.priority, t.tags, t.who]),
  );
let editedSig = '';
let listStale = false;

/** Open the selected task's file in the editor beside the list (wide screens only). */
export async function openTaskEditor(id: string): Promise<void> {
  const t = state.index?.getTask(id);
  if (!t || isNarrow() || hubState.tab !== 'tasks' || hubState.selectMode) return;
  hubState.editing = true;
  // A saved edit that changes what the list shows is drawn when you leave the editor, not while you type in it: a redraw
  // would close the suggestions (dates, statuses, people) that are open.
  notes.onSaved = (path) => {
    const s = taskSig(path);
    if (s === editedSig) return;
    editedSig = s;
    if (notes.handle?.hasFocus()) listStale = true;
    else render();
  };
  notes.onBlur = () => {
    if (!listStale) return;
    listStale = false;
    render();
  };
  if (notes.handle && notes.path === t.path) notes.pending = { line: t.line };
  else if ((await loadNote(t.path, { line: t.line, foldProperties: true })) !== 'ok') hubState.editing = false;
  editedSig = taskSig(t.path);
}

/** Put the editor away: save what is typed, and let the Notes screen start fresh. */
export async function closeEditor(): Promise<void> {
  if (!hubState.editing) return;
  hubState.editing = false;
  await flush();
  notes.onSaved = undefined;
  notes.onBlur = undefined;
  listStale = false;
  notes.handle?.destroy();
  notes.handle = undefined;
  notes.path = undefined;
}

selectHooks.opened = openTaskEditor;
const GROUPS: [GroupBy, string][] = [
  ['due', 'Due date'],
  ['status', 'Status'],
  ['person', 'Person'],
  ['tag', 'Tag'],
  ['project', 'Project'],
  ['note', 'Note it lives in'],
];
/** The project's tasks, worked out again only when the notes have changed. Typing in the filter box reuses them. */
let taskCache: { version: number; path: string; tasks: HubTask[] } | undefined;
function tasksOf(idx: NonNullable<typeof state.index>, path: string): HubTask[] {
  if (taskCache?.version !== idx.version || taskCache.path !== path) taskCache = { version: idx.version, path, tasks: hubTasks(idx, path) };
  return taskCache.tasks;
}

/** Start fresh for a project: the filters of one project make no sense in another. */
export function resetFor(path: string): void {
  if (hubState.project === path) return;
  Object.assign(hubState, {
    project: path,
    filters: newFilters(),
    toggled: new Set<string>(),
    limits: new Map<string, number>(),
    flyout: false,
    viewOpen: false,
    closing: false,
    busy: '',
    reopening: false,
    closeMove: true,
    closeTo: '',
    reopenMove: true,
    reopenTo: '',
    statusOpen: false,
    selectMode: false,
    selected: new Set<string>(),
    preview: undefined,
    last: undefined,
    error: '',
  });
}

const ago = (ms: number): string => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  const d = Math.round(m / 1440);
  return d === 1 ? 'yesterday' : d < 45 ? `${d} days ago` : fmtDate(localDateOf(ms));
};

function activeChips(): string {
  const f = hubState.filters;
  const chip = (kind: string, value: string, label: string): string =>
    `<span class="chip fchip">${esc(label)}<button class="plain-btn x" data-hub-filter="${kind}:${esc(value)}" aria-label="Remove filter ${esc(label)}">×</button></span>`;
  const out: string[] = [];
  for (const p of f.people) out.push(chip('people', p, `@${p}`));
  for (const g of f.tags) out.push(chip('tags', g, `#${g}`));
  for (const s of f.statuses) out.push(chip('statuses', s, s));
  // Late and due today together has no tile of its own, so it is shown here (the other date views are the tiles).
  const dueLabel = DUE_FILTERS.find(([v]) => v === f.due)?.[1];
  if (dueLabel)
    out.push(
      `<span class="chip fchip">Due: ${esc(dueLabel)}<button class="plain-btn x" data-hub-due="${f.due}" aria-label="Remove the due filter">×</button></span>`,
    );
  if (hasDueRange(f)) {
    const a = f.dueFrom ? fmtDate(f.dueFrom) : '';
    const b = f.dueTo ? fmtDate(f.dueTo) : '';
    const label = a && b ? `${a} – ${b}` : a ? `from ${a}` : `until ${b}`;
    out.push(
      `<span class="chip fchip">Due: ${esc(label)}<button class="plain-btn x" data-hub-due-clear aria-label="Remove the due date range">×</button></span>`,
    );
  }
  for (const p of f.priorities) out.push(chip('priorities', p, p === '-' ? 'No priority' : `Priority ${p}`));
  if (f.created)
    out.push(
      `<span class="chip fchip">Created: ${esc(CREATED_FILTERS.find(([v]) => v === f.created)?.[1] ?? f.created)}<button class="plain-btn x" data-hub-created="${f.created}" aria-label="Remove the created filter">×</button></span>`,
    );
  if (hasCreatedRange(f)) {
    const a = f.createdFrom ? fmtDate(f.createdFrom) : '';
    const b = f.createdTo ? fmtDate(f.createdTo) : '';
    const label = a && b ? `${a} – ${b}` : a ? `since ${a}` : `until ${b}`;
    out.push(
      `<span class="chip fchip">Created: ${esc(label)}<button class="plain-btn x" data-hub-created-clear aria-label="Remove the created date range">×</button></span>`,
    );
  }
  // A date view (Overdue, Today, Upcoming, No date) is shown by the counts and the Show list, so it is not repeated here.
  return out.length ? `<div class="chips hub-active">${out.join('')}<button class="btn small" data-hub-clear>Clear all</button></div>` : '';
}

/** What the filters panel is holding: the facets, not the date views (those are the four counts and the Show list). */
function filterCount(f: Filters): number {
  return (
    f.people.length +
    f.tags.length +
    f.statuses.length +
    f.priorities.length +
    (f.created ? 1 : 0) +
    (hasCreatedRange(f) ? 1 : 0) +
    (DUE_FILTERS.some(([v]) => v === f.due) ? 1 : 0) +
    (hasDueRange(f) ? 1 : 0)
  );
}

const countBy = (xs: string[]): [string, number][] =>
  [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

/** One choice in the filters panel: its name and how many tasks it would leave. */
function opt(label: string, n: number, on: boolean, attrs: string, indent = false): string {
  return `<button class="opt${on ? ' on' : ''}${n === 0 && !on ? ' dim' : ''}${indent ? ' ind' : ''}" ${attrs} aria-pressed="${on}"><span>${label}</span><span class="n">${n}</span></button>`;
}

/** The four date views, as the big counts. */
const DATE_VIEWS: [QuickView, string][] = [
  ['late', 'Overdue'],
  ['today', 'Today'],
  ['upcoming', 'Upcoming'],
  ['none', 'No date'],
];

/** The date dashboard at the top of the filters panel: a tile for each date view, with its count. Overdue gets a heavier border while anything is late. */
function dateTiles(counts: Record<QuickView, number>, f: Filters): string {
  return (
    '<div class="pane-dash" role="group" aria-label="Dates">' +
    DATE_VIEWS.map(
      ([v, l]) =>
        `<button class="tile${viewLit(f, v) ? ' on' : ''}${v === 'late' && counts[v] > 0 ? ' hot' : ''}" data-hub-view="${v}" aria-pressed="${viewLit(f, v)}" aria-label="${l} ${counts[v]}"><b>${counts[v]}</b><i>${l}</i></button>`,
    ).join('') +
    '</div>'
  );
}

/** The filters, in one panel: docked on the left of a wide screen, a flyout on a phone. */
function filtersPane(all: HubTask[], path: string, shown: number): string {
  const idx = state.index;
  if (!idx) return '';
  const f = hubState.filters;
  const everything = path === ALL_PROJECTS;
  const counts = viewCounts(all, today(), listFollowUps(idx).length);
  const tasksTab = hubState.tab === 'tasks';
  const sec = (name: string, title: string, body: string, force = false): string =>
    body ? `<details class="fsec" data-sec="${name}"${hubState.secs.has(name) || force ? ' open' : ''}><summary>${title}</summary>${body}</details>` : '';
  // On a wide screen the four date views are the tiles above the list; the Show list keeps the rest. A phone keeps the whole list.
  const tiles = !isNarrow();
  const show = QUICK_VIEWS.filter(([v]) => v !== 'waiting' && (everything || !EVERYTHING_VIEWS.includes(v)) && !(tiles && DATE_VIEWS.some(([d]) => d === v)))
    .map(([v, l]) => opt(l, counts[v], viewLit(f, v), `data-hub-view="${v}"`))
    .join('');
  const facet = (kind: 'statuses' | 'people' | 'tags' | 'priorities', items: [string, string, number][]): string =>
    items.map(([v, l, n]) => opt(esc(l), n, (f[kind] as string[]).includes(v), `data-hub-filter="${kind}:${esc(v)}"`)).join('');
  const statuses = countBy(all.filter((t) => !f.hideDone || t.status !== 'done').map((t) => t.status)).map(([v, n]): [string, string, number] => [v, v, n]);
  const people = countBy(all.flatMap((t) => t.people)).map(([v, n]): [string, string, number] => [v, `@${v}`, n]);
  const tags = countBy(all.flatMap((t) => t.tags)).map(([v, n]): [string, string, number] => [v, `#${v}`, n]);
  const priorities = countBy(all.map((t) => t.item.priority ?? '-'))
    .sort((a, b) => priorityRank(a[0] === '-' ? undefined : a[0]) - priorityRank(b[0] === '-' ? undefined : b[0]))
    .map(([v, n]): [string, string, number] => [v, v === '-' ? 'No priority' : `Priority ${v}`, n]);
  const createdOpts = CREATED_FILTERS.map(([v, l]) =>
    opt(l, all.filter((t) => createdMatches(t.item.created, v, today())).length, f.created === v, `data-hub-created="${v}"`),
  ).join('');
  // Or an exact range. Tasks with no created date are left out of a range.
  const rangeOpts =
    `<div class="created-range"><label>From <input id="created-from" class="inp date" type="date" aria-label="Created from" value="${esc(f.createdFrom ?? '')}"></label>` +
    `<label>To <input id="created-to" class="inp date" type="date" aria-label="Created to" value="${esc(f.createdTo ?? '')}"></label>` +
    (hasCreatedRange(f)
      ? `<span class="small muted">${all.filter((t) => createdInRange(t.item.created, f.createdFrom, f.createdTo)).length} tasks</span>`
      : '') +
    '</div>';
  // Due: the late and due-today tasks together, the next week or month, or an exact range. The tiles above keep the four single date views.
  const dueCount = (extra: Partial<Filters>): number => applyFilters(all, { ...newFilters(false), ...extra }, undefined, today()).length;
  const dueOpts = DUE_FILTERS.map(([v, l]) => opt(l, dueCount({ due: v }), f.due === v, `data-hub-due="${v}"`)).join('');
  const dueRange =
    `<div class="created-range"><label>From <input id="due-from" class="inp date" type="date" aria-label="Due from" value="${esc(f.dueFrom ?? '')}"></label>` +
    `<label>To <input id="due-to" class="inp date" type="date" aria-label="Due to" value="${esc(f.dueTo ?? '')}"></label>` +
    (hasDueRange(f) ? `<span class="small muted">${dueCount({ dueFrom: f.dueFrom, dueTo: f.dueTo })} tasks</span>` : '') +
    '</div>';
  const projects = listProjects(idx);
  const proj = (p: Project): string => opt(esc(p.title), p.openTasks, p.path === path, `data-open-project="${esc(p.path)}"`);
  const allOpen = tasksOf(idx, ALL_PROJECTS).filter((t) => t.status !== 'done').length;
  const projectBody =
    opt('All tasks', allOpen, everything, `data-open-project="${ALL_PROJECTS}"`) +
    projects
      .filter((p) => p.active)
      .map(proj)
      .join('') +
    (projects.some((p) => !p.active)
      ? `<div class="fsub">Archived</div>${projects
          .filter((p) => !p.active)
          .map(proj)
          .join('')}`
      : '') +
    '<button class="btn small" data-act="proj-back">All projects</button>';
  const tools = tasksTab
    ? `<div class="tools"><button class="btn small" data-hub-selectmode aria-pressed="${hubState.selectMode}">${hubState.selectMode ? 'Stop selecting' : 'Select tasks'}</button><button class="btn small" data-hub-selectall title="Select every task that matches the filters">Select all shown</button></div>`
    : '';
  const done = all.filter((t) => t.status === 'done').length;
  return (
    `<aside class="fpane${hubState.flyout ? ' fly' : ''}" id="hub-fpane" aria-label="Filters"><div class="fh"><h3>Filters</h3>` +
    '<button class="plain-btn hide-wide" data-hub-pane aria-label="Hide the filters panel">« Hide</button><button class="plain-btn x f-narrow" data-hub-pane aria-label="Close the filters">✕</button></div>' +
    '<button class="btn wide" data-hub-clear>Clear filters</button>' +
    (tiles ? dateTiles(counts, f) : '') +
    `<label class="sw top"><input type="checkbox" id="hub-showdone"${f.hideDone ? '' : ' checked'}><span>Show done</span><span class="n">${done} done</span></label>` +
    '<div class="fscroll">' +
    `<h4>Show</h4><div class="opts" role="group" aria-label="Show">${show}</div>` +
    sec('status', 'Status', `<div class="opts">${facet('statuses', statuses)}</div>`, f.statuses.length > 0) +
    sec('project', 'Project', `<div class="opts">${projectBody}</div>`) +
    sec('people', 'People', `<div class="opts">${facet('people', people)}</div>`, f.people.length > 0) +
    sec('tags', 'Tags', `<div class="opts">${facet('tags', tags)}</div>`, f.tags.length > 0) +
    sec(
      'priority',
      'Priority',
      priorities.length > 1 || f.priorities.length ? `<div class="opts">${facet('priorities', priorities)}</div>` : '',
      f.priorities.length > 0,
    ) +
    sec('due', 'Due', `<div class="opts">${dueOpts}</div>${dueRange}`, DUE_FILTERS.some(([v]) => v === f.due) || hasDueRange(f)) +
    sec('created', 'Created', `<div class="opts">${createdOpts}</div>${rangeOpts}`, !!f.created || hasCreatedRange(f)) +
    (tools ? `<h4>Tools</h4>${tools}` : '') +
    '</div>' +
    `<div class="ff f-narrow"><button class="btn primary wide" data-hub-pane>Show ${shown} task${shown === 1 ? '' : 's'}</button></div></aside>`
  );
}

/** What a table row says after the title, quietly: tags, a status worth reading, a start date, sub-tasks and repeats. */
function extraOf(t: HubTask): string {
  const bits: string[] = [];
  for (const g of t.tags) bits.push(`#${g}`);
  if (t.status !== 'todo' && t.status !== 'done') bits.push(t.status);
  if (notStarted(t.item, today())) bits.push(`starts ${fmtDate(t.item.start as string)}`);
  if (t.item.sub?.total) bits.push(`${t.item.sub.done} of ${t.item.sub.total}`);
  if (t.item.recur) bits.push(`↻ ${describeRecurrence(t.item.recur)}`);
  return bits.map(esc).join(' · ');
}

/** The table's head, and one row: task, project (on All tasks), who, due. One line each; the full title is in the tooltip. */
function tableHead(): string {
  const proj = hubState.project === ALL_PROJECTS;
  return `<div class="thead" aria-hidden="true"><span></span><span>Task</span>${proj ? '<span>Project</span>' : ''}<span>Who</span><span>Due</span></div>`;
}

function tableRow(t: HubTask): string {
  const i = t.item;
  const on = hubState.selected.has(i.id);
  const age = ageOf(t);
  const stale = !age && !i.done ? staleDays(i.created, today()) : undefined; // the table shows a marker only for a task that has gone stale
  const extra = extraOf(t);
  const proj = hubState.project === ALL_PROJECTS;
  return (
    `<li class="task trow${i.done ? ' done' : ''}${i.id === state.selected ? ' sel' : ''}${on ? ' picked' : ''}" data-id="${esc(i.id)}" tabindex="0">` +
    `<span class="tcb"><input type="checkbox" class="selbox" data-hub-select="${esc(i.id)}"${on ? ' checked' : ''} aria-label="Select: ${esc(i.title)}">` +
    `<button class="cb" data-toggle="${esc(i.id)}" aria-pressed="${i.done}" aria-label="${i.done ? 'Mark not done' : 'Mark done'}: ${esc(i.title)}">${i.done ? '✓' : ''}</button></span>` +
    `<span class="tt" title="${esc(taskContext(t) ? `${i.title}  ·  ${taskContext(t)}` : i.title)}"><span class="t ttl">${priorityBadge(i.priority)}${esc(i.title)}</span>${extra ? ` <span class="tx tmeta">${extra}</span>` : ''}</span>` +
    (proj ? `<span class="tc">${esc(t.projects?.[0] ?? '')}</span>` : '') +
    `<span class="tc">${t.people.map((w) => `@${esc(w)}`).join(' ')}</span>` +
    `<span class="tc due"${i.due && t.status === 'waiting' ? ' title="Follow up on this day"' : ''}>${i.due ? `${t.status === 'waiting' ? '<span class="muted small">follow up</span> ' : ''}${esc(fmtDate(i.due))}` : ''}${age ? ` <span class="age late">${esc(age.text)}</span>` : stale ? ` <span class="age stale" title="Open for ${stale} days, since ${esc(i.created ?? '')}">${esc(ageSince(i.created, today()) ?? '')}</span>` : ''}</span></li>`
  );
}

const CAL_ICON =
  '<svg class="cico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 7h12M5 1.5v3M11 1.5v3"/></svg>';

/**
 * One task as a card (a wide screen's default): the title, then a line of its date and outlined chips for project, people, tags and a status
 * that says something, "3d late" on the right, and a heavier edge on the left for a late task (a lighter one for today).
 */
function cardRow(t: HubTask): string {
  const i = t.item;
  const on = hubState.selected.has(i.id);
  const age = ageOf(t);
  // Late says "3d late"; any other open task says how long ago it was added ("2w"), when it has a created date.
  const added = !age && !i.done ? ageSince(i.created, today()) : undefined;
  const stale = added ? staleDays(i.created, today()) : undefined; // open a month or more: drawn with a dashed edge and italic, not by colour alone
  const dueToday = !age && !i.done && i.due === today();
  const ctx = taskContext(t);
  const chip = (text: string, cls = ''): string => `<span class="cchip${cls}">${esc(text)}</span>`;
  const bits: string[] = [];
  if (i.due) bits.push(`<span class="cdate">${CAL_ICON}${t.status === 'waiting' ? 'follow up ' : ''}${esc(fmtDate(i.due))}</span>`);
  if (notStarted(i, today())) bits.push(chip(`starts ${fmtDate(i.start as string)}`));
  if (hubState.project === ALL_PROJECTS && t.projects?.length) bits.push(chip(`+${t.projects[0]}`, ' pj'));
  for (const w of t.people) bits.push(chip(`@${w}`));
  for (const g of t.tags) bits.push(chip(`#${g}`));
  if (t.status !== 'todo' && t.status !== 'done') bits.push(chip(t.status));
  if (i.sub?.total) bits.push(chip(`${i.sub.done} of ${i.sub.total}`));
  if (i.recur) bits.push(chip(`↻ ${describeRecurrence(i.recur)}`));
  return (
    `<li class="task card${age ? ' late' : dueToday ? ' today' : ''}${i.done ? ' done' : ''}${i.id === state.selected ? ' sel' : ''}${on ? ' picked' : ''}" data-id="${esc(i.id)}" tabindex="0">` +
    `<input type="checkbox" class="selbox" data-hub-select="${esc(i.id)}"${on ? ' checked' : ''} aria-label="Select: ${esc(i.title)}">` +
    `<button class="cb" data-toggle="${esc(i.id)}" aria-pressed="${i.done}" aria-label="${i.done ? 'Mark not done' : 'Mark done'}: ${esc(i.title)}">${i.done ? '✓' : ''}</button>` +
    `<div class="body"><div class="t tt" title="${esc(i.title)}">${priorityBadge(i.priority)}${esc(i.title)}</div>${ctx ? `<div class="cctx" title="${esc(ctx)}">${esc(ctx)}</div>` : ''}${bits.length ? `<div class="cmeta tmeta">${bits.join('')}</div>` : ''}</div>` +
    (age
      ? `<span class="age late">${esc(age.text)}</span>`
      : added
        ? `<span class="age${stale ? ' stale' : ''}" title="${stale ? `Open for ${stale} days, since ${esc(i.created ?? '')}` : `Added ${esc(added)} ago`}">${esc(added)}</span>`
        : '') +
    '</li>'
  );
}

/** Download the tasks the list is showing (the Board's Done column too) as a CSV file. Only the filters you set decide which; nothing in the vault is written. */
function exportCsv(): void {
  const idx = state.index;
  if (!idx) return;
  const path = hubState.project;
  const all = tasksOf(idx, path);
  const filters = hubState.tab === 'board' ? { ...hubState.filters, hideDone: false } : hubState.filters;
  const rows = applyFilters(all, filters, justDone, today());
  const title = path === ALL_PROJECTS ? '' : (projectDashboard(idx, path, today(), justDone)?.title ?? '');
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const name = `tasks${slug ? `-${slug}` : ''}-${today()}.csv`;
  downloadText(name, tasksToCsv(rows, title));
  state.log = { message: `Exported ${rows.length} task${rows.length === 1 ? '' : 's'} to ${name}. Nothing in your folder changed.` };
  render();
}

/** The View menu: which view, how to group, and whether rows are short or detailed. */
function viewMenu(tabs: [Tab, string][]): string {
  const tasksTab = hubState.tab === 'tasks';
  const names: Record<Tab, string> = { tasks: 'List', board: 'Board', notes: 'Notes', activity: 'Activity' };
  return (
    `<details class="hub-viewmenu"${hubState.viewOpen ? ' open' : ''}><summary class="btn pill${tasksTab && hubState.detailed ? ' on' : ''}" aria-label="View options">View ▾${tasksTab && hubState.detailed ? ' · Detailed rows' : ''}</summary>` +
    '<div class="hub-viewbox"><div role="group" aria-label="View">' +
    tabs
      .map(
        ([id]) => `<button class="vm-item${hubState.tab === id ? ' on' : ''}" data-hub-tab="${id}" aria-pressed="${hubState.tab === id}">${names[id]}</button>`,
      )
      .join('') +
    '<button class="vm-item" data-nav="calendar">Calendar →</button>' +
    (tasksTab && !isNarrow()
      ? '<button class="vm-item" data-act="popout-open" title="A small window for your day: quick add, overdue, today, waiting on, this week">⧉ Pop out this view</button>'
      : '') +
    '</div>' +
    (tasksTab && !isNarrow()
      ? `<div class="vm-row"><span>Rows</span><span class="seg" role="group" aria-label="Rows">${(['cards', 'compact'] as const)
          .map(
            (d) =>
              `<button class="seg-b${hubState.density === d ? ' on' : ''}" data-hub-density="${d}" aria-pressed="${hubState.density === d}">${d === 'cards' ? 'Cards' : 'Compact'}</button>`,
          )
          .join('')}</span></div>`
      : '') +
    (tasksTab
      ? `<label class="vm-row"><span>Group by</span><select id="hub-group" class="inp" aria-label="Group by">${GROUPS.map(([v, l]) => `<option value="${v}"${v === hubState.groupBy ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` +
        `<label class="vm-row check"><input type="checkbox" id="hub-detailed"${hubState.detailed ? ' checked' : ''}> Detailed rows</label>`
      : '') +
    (tasksTab || hubState.tab === 'board'
      ? '<div class="vm-row"><button class="vm-item" data-hub-export title="Download the tasks showing now as a spreadsheet file (CSV). Nothing in your folder changes.">Export tasks to CSV</button></div>'
      : '') +
    '</div></details>'
  );
}

function searchBox(): string {
  return `<input id="hub-q" class="inp hub-q" type="search" autocomplete="off" spellcheck="false" placeholder="${hubState.project === ALL_PROJECTS ? 'Search all tasks…' : 'Search this project…'}" aria-label="Filter tasks in this project" value="${esc(hubState.filters.text)}">`;
}

/** The add line inside one project: what is typed is filed in this project, as a task note or a line in its note. */
function projectAddRow(project: string): string {
  const q = quickBar('hub-quick proj-quick', false, project);
  return `${q.form}${q.below}`;
}

/** The text of the count beside Search: how many tasks the filters leave, of all the tasks here. */
const countText = (shown: number, total: number): string => `${shown} of ${total}`;

/**
 * The top of the list on a wide screen: Search, and on All tasks the quick add, side by side, with the count of what is showing.
 * The add line's preview sits under it. Inside one project there is no add line (the + Task button is there), so Search takes the width.
 */
function topBar(everything: boolean, shown: number, total: number): string {
  const q = everything ? quickBar('hub-quick topadd') : undefined;
  return (
    `<div class="hub-topbar">${searchBox()}${q ? q.form : ''}<span id="hub-count" class="hub-count" title="Tasks showing, of all tasks here">${countText(shown, total)}</span></div>` +
    (q ? quickBar('', true).below : '')
  );
}

/** Search and View (and the Filters button, which shows when the panel is folded) on one line. */
function findLine(tabs: [Tab, string][], withSearch = true): string {
  const f = hubState.filters;
  const n = filterCount(f);
  return (
    `<div class="hub-find"><button class="btn pill hub-filterbtn" data-hub-pane aria-label="Filters${n ? `, ${n} on` : ''}">Filters${n ? ` · ${n} on` : ''}</button>` +
    (withSearch ? searchBox() : '') +
    `${viewMenu(tabs)}</div>`
  );
}

/**
 * Under the tabs: the date counts (tiles on a phone, small pills on a wide screen once the filters panel is folded, since the panel has the
 * same counts) and the filters in use as removable chips. On a phone the search line comes first; on a wide screen it sits beside the tabs.
 */
function toolbar(all: HubTask[], tabs: [Tab, string][]): string {
  const f = hubState.filters;
  const counts = viewCounts(all, today(), state.index ? listFollowUps(state.index).length : 0);
  const dash = DATE_VIEWS;
  return (
    (isNarrow() ? findLine(tabs) : '') +
    (hubState.tab === 'tasks' || hubState.tab === 'board'
      ? `<div class="hub-dash" role="group" aria-label="Dates">${dash
          .map(
            ([v, l]) =>
              `<button class="cell${viewLit(f, v) ? ' on' : ''}" data-hub-view="${v}" aria-pressed="${viewLit(f, v)}" aria-label="${l} ${counts[v]}"><b>${counts[v]}</b><i>${l}</i></button>`,
          )
          .join('')}</div>`
      : '') +
    activeChips()
  );
}

/** Close out, or Reopen, for the project's header. */
function statusButton(d: ProjectDashboard): string {
  return d.active ? '<button class="btn" data-hub-close>Close out</button>' : '<button class="btn" data-hub-reopen>Reopen</button>';
}

/** A project that is a folder with an index.md can move as a folder. Returns that folder, or '' for a single-file project. */
function projectFolder(path: string): string {
  const n = state.index?.notes.get(path);
  return n && n.name.toLowerCase() === 'index' ? dirname(n.path) : '';
}
const folderName = (dir: string): string => dir.split('/').pop() ?? dir;
const archiveDir = (dir: string): string => `archive/${folderName(dir)}`;
const restoreDir = (dir: string): string => `projects/${folderName(dir)}`;

/** What moving the folder would do, in words, or why it cannot. */
function movePreview(dir: string, to: string): { html: string; ok: boolean } {
  const idx = state.index;
  if (!idx) return { html: '', ok: false };
  try {
    const plan = planFolderMove(idx, dir, to);
    const warn = plan.warnings.map((w) => `<div class="small">${esc(w)}</div>`).join('');
    return {
      ok: true,
      html: `${plan.files.length} file${plan.files.length === 1 ? '' : 's'} will move to <b>${esc(plan.to)}</b>${plan.edits.length ? `; ${plan.edits.length} link line${plan.edits.length === 1 ? '' : 's'} in ${new Set(plan.edits.map((e) => e.path)).size} note${new Set(plan.edits.map((e) => e.path)).size === 1 ? '' : 's'} will be updated so nothing breaks` : ''}. Nothing is deleted.${warn}`,
    };
  } catch (e) {
    return { ok: false, html: `<span class="err-text">${esc(errorMessage(e))}</span>` };
  }
}

/** The move-the-folder option, shared by the close-out and reopen confirmations. */
function moveOption(kind: 'close' | 'reopen', dir: string): string {
  const on = kind === 'close' ? hubState.closeMove : hubState.reopenMove;
  const to = (kind === 'close' ? hubState.closeTo : hubState.reopenTo) || (kind === 'close' ? archiveDir(dir) : restoreDir(dir));
  const prev = on ? movePreview(dir, to) : { html: '', ok: true };
  return (
    `<div class="mv-opt"><label class="check"><input type="checkbox" id="${kind}-move"${on ? ' checked' : ''}><span>Also move the project folder (<code>${esc(dir)}</code>) to</span></label> ` +
    `<input id="${kind}-to" class="inp" type="text" value="${esc(to)}" aria-label="Folder to move the project to" autocomplete="off"${on ? '' : ' disabled'}>` +
    `<div id="${kind}-preview" class="small muted" aria-live="polite">${prev.html}</div></div>`
  );
}

/** The close-out confirmation, a nudge when every task is done, or a note that the project is archived. */
function projectBanner(d: ProjectDashboard, open: number, total: number): string {
  const dir = d.note ? projectFolder(d.note.path) : '';
  if (hubState.busy)
    return `<div class="notice loading" role="status" aria-live="polite"><b>${esc(hubState.busy)}</b><span class="small muted">Files are being changed one at a time. This can take a little while on Dropbox or a phone. Keep this page open.</span></div>`;
  if (!d.active) {
    if (hubState.reopening) {
      return (
        `<div class="notice" role="group" aria-label="Reopen this project"><b>Reopen “${esc(d.title)}”?</b> It goes back on Home and the Tasks tab. Only the project note changes (<code>active: true</code>, <code>completed:</code> removed).` +
        (dir ? moveOption('reopen', dir) : '') +
        ' <button class="btn primary small" data-hub-reopen-go>Reopen</button> <button class="btn small" data-hub-close-cancel>Cancel</button></div>'
      );
    }
    return `<div class="notice small" role="status"><b>Archived.</b> This project is closed out${d.completed ? ` (${esc(fmtDate(d.completed))})` : ''}. Its open tasks still show in Tasks and Home. <button class="btn small" data-hub-reopen>Reopen</button></div>`;
  }
  if (hubState.closing) {
    return (
      `<div class="notice" role="group" aria-label="Close out this project"><b>Close out “${esc(d.title)}”?</b> It moves to the Archive: ${open ? `its ${open} open task${open === 1 ? '' : 's'} stay in Tasks and Home until you finish them. ` : ''}` +
      'The project note gets <code>active: false</code> and <code>completed:</code>. You can reopen it any time.' +
      (dir ? moveOption('close', dir) : '') +
      ' <button class="btn primary small" data-hub-close-go>Close out</button> <button class="btn small" data-hub-close-cancel>Cancel</button></div>'
    );
  }
  if (total > 0 && open === 0) {
    return '<div class="notice small" role="status">Every task here is done. <button class="btn small primary" data-hub-close>Close out this project</button></div>';
  }
  return '';
}

/** The lines tagged #followup in any note: they are not tasks, so they are listed on their own. */
function followupsHtml(): string {
  const list = state.index ? listFollowUps(state.index) : [];
  if (!list.length)
    return '<div class="empty">No follow-ups. Add <code>#followup</code> to any line, like <code>- Ask Dana about the logo files #followup</code>, and it shows up here.</div>';
  return `<p class="meta">${list.length} line${list.length === 1 ? '' : 's'} tagged <span class="mono">#followup</span>, from every note</p><ul class="tasks">${list
    .map(
      (f) =>
        `<li class="task" tabindex="-1"><div class="body"><div class="t">${esc(f.title)}</div><div class="chips"><button class="chip src mono" data-open="${esc(f.path)}" data-line="${f.line}" aria-label="Open ${esc(f.path)}">${esc(f.from)} · line ${f.line}</button></div></div></li>`,
    )
    .join('')}</ul>`;
}

/** The one line under a short row: date, people, tags, the project on All tasks, and a status that says something. */
function metaOf(t: HubTask): string {
  const bits: string[] = [];
  if (t.due) bits.push(fmtDate(t.due));
  if (notStarted(t.item, today())) bits.push(`starts ${fmtDate(t.item.start as string)}`);
  for (const w of t.people) bits.push(`@${w}`);
  for (const g of t.tags) bits.push(`#${g}`);
  if (hubState.project === ALL_PROJECTS && t.projects?.length) bits.push(t.projects[0] as string);
  if (t.status !== 'todo' && t.status !== 'done') bits.push(t.status);
  if (t.item.sub?.total) bits.push(`${t.item.sub.done} of ${t.item.sub.total}`);
  if (t.item.recur) bits.push(`↻ ${describeRecurrence(t.item.recur)}`);
  return bits.map(esc).join(' · ');
}

/** "2d late" for an open task whose date has passed. */
function ageOf(t: HubTask): { text: string; late: boolean } | undefined {
  if (!t.due || t.status === 'done' || t.due >= today() || notStarted(t.item, today())) return undefined;
  const days = Math.round((Date.parse(`${today()}T00:00:00Z`) - Date.parse(`${t.due}T00:00:00Z`)) / 86400000);
  return { text: `${days}d late`, late: true };
}

function groupsHtml(visible: HubTask[]): string {
  if (hubState.filters.followups) return followupsHtml();
  const groups = groupTasks(visible, hubState.groupBy, today(), justDone);
  if (!groups.length) return '<div class="empty">No tasks match. Clear a filter, or add one with <b>+ Task</b>.</div>';
  return groups
    .map((g) => {
      const key = `${hubState.groupBy}:${g.key}`;
      const collapsed = (g.key === 'done' || g.key === 'notstarted') !== hubState.toggled.has(key);
      const limit = hubState.limits.get(key) ?? PAGE;
      const pct = g.total ? Math.round((g.done / g.total) * 100) : 0;
      let h = `<section class="hub-group"><button class="grp${g.late ? ' late' : ''}" data-hub-collapse="${esc(key)}" aria-expanded="${!collapsed}"><span>${collapsed ? '▸' : '▾'} ${esc(g.title)} <span class="n">${g.items.length}</span></span><span class="gprog" title="${g.done} of ${g.total} done"><i style="width:${pct}%"></i></span></button>`;
      if (!collapsed) {
        h += `<ul class="tasks${tableOn() ? ' ttable' : cardsOn() ? ' tcards' : ''}">${g.items
          .slice(0, limit)
          .map((t) =>
            tableOn()
              ? tableRow(t)
              : cardsOn()
                ? cardRow(t)
                : hubState.detailed
                  ? row(t.item, { on: hubState.selected.has(t.item.id) })
                  : simpleRow(t.item, metaOf(t), ageOf(t), { on: hubState.selected.has(t.item.id) }),
          )
          .join('')}</ul>`;
        if (g.items.length > limit)
          h += `<button class="btn small" data-hub-more="${esc(key)}">Show ${Math.min(PAGE, g.items.length - limit)} more of ${g.items.length - limit}</button>`;
      }
      return `${h}</section>`;
    })
    .join('');
}

function bulkHtml(): string {
  const n = hubState.selected.size;
  const p = hubState.preview;
  let h = '';
  if (hubState.last && !p)
    h += `<div class="notice ok small" role="status">${esc(hubState.last.label)} <button class="btn small" data-hub-undo>Undo</button></div>`;
  if (hubState.trashed)
    h += `<div class="notice ok small" role="status">Moved “${esc(hubState.trashed.title)}” to the trash. <button class="btn small" data-hub-untrash>Undo</button></div>`;
  if (hubState.error) h += `<div class="notice err small">${esc(hubState.error)}</div>`;
  if (p) {
    const e = p.plan.edits;
    h +=
      `<div class="hub-preview card" role="dialog" aria-label="Review the change"><b>${esc(p.label)}</b><p class="small muted" style="margin:2px 0 6px">${e.length ? `${e.length} note${e.length === 1 ? '' : 's'} will change. Nothing is written until you press Apply.` : 'Nothing would change.'}${p.plan.skipped ? ` ${p.plan.skipped} selected task${p.plan.skipped === 1 ? '' : 's'} cannot take this change and ${p.plan.skipped === 1 ? 'is' : 'are'} left alone.` : ''}</p>` +
      `<ul class="plain small">${e
        .slice(0, 8)
        .map(
          (x) =>
            `<li><div class="mono muted">${esc(x.path)}:${x.line}</div><div class="diff"><div class="del"><span class="sg">−</span><span>${esc(x.was) || ' '}</span></div><div class="add"><span class="sg">+</span><span>${esc(x.now) || ' '}</span></div></div></li>`,
        )
        .join('')}${e.length > 8 ? `<li class="muted">and ${e.length - 8} more notes</li>` : ''}</ul>` +
      `<div class="row-gap"><button class="btn primary" data-hub-apply${e.length ? '' : ' disabled'}>Apply</button><button class="btn" data-hub-cancel>Cancel</button></div></div>`;
  }
  if (n && !p) {
    const i = hubState.inputs;
    h +=
      `<div class="hub-bulk" role="toolbar" aria-label="Change the selected tasks"><b>${n} selected</b>` +
      '<button class="btn small" data-hub-bulk="done">Done</button><button class="btn small" data-hub-bulk="reopen">Reopen</button>' +
      `<select id="bulk-status" class="inp" aria-label="Status">${STATUSES.map((s) => `<option${s === i.status ? ' selected' : ''}>${s}</option>`).join('')}</select><button class="btn small" data-hub-bulk="status">Set status</button>` +
      `<input id="bulk-due" class="inp date" type="date" aria-label="Due date" value="${esc(i.due)}"><button class="btn small" data-hub-bulk="due">Set due</button><button class="btn small" data-hub-bulk="nodue">Clear due</button>` +
      `<span class="small muted">Priority</span>${['A', 'B', 'C'].map((l) => `<button class="btn small" data-hub-bulk="pri-${l}" aria-label="Set priority ${l}">${l}</button>`).join('')}<select id="bulk-pri-more" class="inp" aria-label="Another priority letter"><option value="">D to Z</option>${PRIORITY_LETTERS.slice(
        3,
      )
        .map((l) => `<option value="${l}">${l}</option>`)
        .join('')}</select><button class="btn small" data-hub-bulk="pri-none">None</button>` +
      `<input id="bulk-person" class="inp" autocomplete="off" data-suggest="people" placeholder="@person" aria-label="Person" value="${esc(i.person)}"><button class="btn small" data-hub-bulk="person">Assign</button>` +
      `<input id="bulk-tag" class="inp" autocomplete="off" data-suggest="tags" placeholder="#tag" aria-label="Tag" value="${esc(i.tag)}"><button class="btn small" data-hub-bulk="tag">Tag</button>` +
      '<button class="btn small" data-hub-bulk-clear>Clear selection</button></div>';
  }
  return h;
}

/** The right column exists only while a task is selected: its detail, or the editor. Nothing selected, no column, and the list gets the full width. */
function statusColumn(): string {
  const sel = state.selected ? state.index?.getTask(state.selected) : undefined;
  if (wideEditor() && sel && notes.path === sel.path)
    return (
      '<aside class="hub-status has-task has-editor" aria-label="Task editor">' +
      `<div class="te-head"><h3 class="tp-title">${esc(sel.title)}</h3><button class="btn small primary" data-open="${esc(sel.path)}" data-line="${sel.line}" title="Open this note on its own page">Open in full ↗</button>${makeOwnButton(sel)}<button class="btn small" data-hub-sheet-close aria-label="Close the editor">✕</button></div>` +
      `<div class="path mono small muted">${esc(sel.path)}${sel.kind === 'inline' ? ` · line ${sel.line}` : ''}</div>${originHtml(sel)}` +
      `<details class="te-details"${hubState.detailsOpen ? ' open' : ''}><summary class="small" data-te-details>Details: the exact lines, reschedule${sel.kind === 'file' ? ', trash' : ''}</summary><div class="hub-taskpanel" aria-live="polite">${taskPanelHtml(true)}</div></details>` +
      '<div id="task-editor-slot" class="editor-slot te-slot"></div>' +
      `<div class="te-foot"><span id="note-status" class="status" role="status" data-state="${statusState(notes.status)}">${esc(notes.status)}</span></div></aside>`
    );
  const panel =
    hubState.tab === 'tasks' && state.selected && state.index?.getTask(state.selected)
      ? `<div class="hub-taskpanel" aria-live="polite"><button class="btn small hub-sheet-x" data-hub-sheet-close aria-label="Close task details">✕</button>${taskPanelHtml()}</div>`
      : '';
  if (panel) return `<aside class="hub-status has-task" aria-label="Task details">${panel}</aside>`;
  return '';
}

/** One closed line above the list: how far along, who has what, what is next. Open it for the detail. */
function overviewBar(all: HubTask[]): string {
  const s = summarize(all, today(), Date.now());
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
  const f = hubState.filters;
  const spark = Math.max(1, ...s.weekly);
  return (
    `<details class="ovbar"${hubState.statusOpen ? ' open' : ''}><summary><b>Overview</b> <span class="muted">· ${s.done} of ${s.total} done${s.overdue ? ` · ${s.overdue} overdue` : ''}</span></summary><div class="ovgrid">` +
    `<section><h3>Progress</h3><div class="prog"><i style="width:${pct}%"></i></div><p class="small muted" style="margin:4px 0 8px">${s.done} of ${s.total} done${s.total ? ` (${pct}%)` : ''} · ${s.overdue} overdue</p>` +
    (s.people.length
      ? `</section><section><h3>Who has what</h3><div class="chips">${s.people
          .slice(0, 10)
          .map(
            (p) =>
              `<button class="chip mono${p.name && f.people.includes(p.name) ? ' on' : ''}" ${p.name ? `data-hub-filter="people:${esc(p.name)}"` : 'disabled'}>${p.name ? `@${esc(p.name)}` : 'nobody'} ${p.open}</button>`,
          )
          .join('')}</div>`
      : '') +
    (s.next.length
      ? `</section><section><h3>Due soonest</h3><ol class="small hub-next">${s.next.map((t) => `<li><button class="link" data-open="${esc(t.item.path)}" data-line="${t.item.line}">${esc(t.item.title)}</button>${t.due ? ` <span class="muted">${esc(fmtDate(t.due))}</span>` : ''}</li>`).join('')}</ol>`
      : '') +
    `</section><section><h3>Done per week <span class="muted" title="From the day a task was finished where it says so, otherwise from when its note was last changed">(estimate)</span></h3><div class="spark" aria-label="Tasks finished in each of the last six weeks">${s.weekly.map((n) => `<i style="height:${Math.max(6, Math.round((n / spark) * 100))}%" title="${n} done"></i>`).join('')}</div>` +
    '</section></div></details>'
  );
}

export function html(path: string): string {
  const idx = state.index;
  const everything = path === ALL_PROJECTS;
  const d = idx ? (everything ? allDashboard(idx) : projectDashboard(idx, path, today(), justDone)) : undefined;
  if (!idx || !d) return '<div class="empty">That project is no longer there. <button class="btn" data-act="proj-back">All projects</button></div>';
  resetFor(path);
  const all = tasksOf(idx, path);
  const covered = projectNotes(idx, path);
  const visible = applyFilters(all, hubState.filters, justDone, today());
  const dir = !d.note ? '' : d.note.name.toLowerCase() === 'index' ? dirname(d.note.path) : '';
  const next = everything || !d.active ? undefined : nextActions(idx, today()).get(path);
  const name = !d.note ? '' : dir ? (dir.split('/').pop() as string) : d.note.name;
  const openCount = all.filter((t) => t.status !== 'done').length;
  const tabs: [Tab, string][] = [
    ['tasks', `Tasks ${openCount}`],
    ['board', 'Board'],
    ['notes', `Notes ${d.notes.length}`],
    ['activity', 'Activity'],
  ];
  const listTab = hubState.tab === 'tasks' || hubState.tab === 'board';
  const tbl = tableOn() && hubState.tab === 'tasks';
  const showPane = listTab && !(hubState.paneHidden && !isNarrow());
  // The table head sits above #hub-body, so redrawing the groups never wipes a line being typed.
  const head = tbl && !hubState.filters.followups ? tableHead() : '';
  const topbar = listTab && !isNarrow();
  let body = '';
  if (hubState.tab === 'tasks') body = `${toolbar(all, tabs)}${head}<div id="hub-body">${groupsHtml(visible)}</div>`;
  else if (hubState.tab === 'board') body = `${toolbar(all, tabs)}<div id="hub-body">${boardHtml(all, hubState.filters)}</div>`;
  else if (hubState.tab === 'notes')
    body = d.notes.length
      ? `<ul class="plain pnotes">${d.notes
          .slice(0, 80)
          .map(
            (n) =>
              `<li><button class="res-btn" data-open="${esc(n.path)}"><span class="rt">${esc(n.title)}</span><span class="chips"><span class="chip quiet">${esc(fmtDate(localDateOf(n.mtime)))}</span>${n.type ? `<span class="chip">${esc(n.type)}</span>` : ''}<span class="chip src mono">${esc(n.path)}</span></span></button></li>`,
          )
          .join(
            '',
          )}</ul>${d.followups.length ? `<h3 class="grp">Follow-ups <span>${d.followups.length}</span></h3><ul class="tasks">${d.followups.map((f) => `<li class="task" tabindex="-1"><div class="body"><div class="t">${esc(f.title)}</div><div class="chips"><button class="chip src mono" data-open="${esc(f.path)}" data-line="${f.line}">${esc(f.from)} · line ${f.line}</button></div></div></li>`).join('')}</ul>` : ''}`
      : '<div class="empty">No notes yet. Add one with <b>+ Note</b> or <b>+ Meeting</b>.</div>';
  else {
    const recent = [...covered].sort((a, b) => b.mtime - a.mtime).slice(0, 30);
    body = `<p class="small muted">Taken from when each note was last changed.</p><ul class="plain pnotes">${recent.map((n) => `<li><button class="res-btn" data-open="${esc(n.path)}"><span class="rt">${esc(n.title)}</span><span class="chips"><span class="chip quiet">${esc(ago(n.mtime))}</span><span class="chip src mono">${esc(n.path)}</span></span></button></li>`).join('')}</ul>`;
  }
  const log = logHtml();
  const side = statusColumn();
  return (
    `<div class="hubwrap${side ? '' : ' noside'}${hubState.selectMode || hubState.selected.size ? ' sel-on' : ''}${showPane ? '' : ' nopane'}${tbl ? ` tbl${everything ? ' allp' : ''}` : ''}${isNarrow() ? '' : ' wide'}${wideEditor() ? ' has-editor' : ''}">${showPane ? filtersPane(all, path, visible.length) : ''}${hubState.flyout && showPane ? '<div class="fly-back" data-hub-pane></div>' : ''}<div class="hub-main">` +
    `<div class="ed-head${everything ? ' all' : ''}"><div style="min-width:0"><h2 class="title">${esc(d.title)}</h2><div class="meta">${everything ? 'Every project' : d.active ? 'Active' : `Archived${d.completed ? ` · closed ${esc(fmtDate(d.completed))}` : ''}`}${d.created ? ` · started ${esc(fmtDate(d.created))}` : ''}${d.lastChange ? ` · last change ${esc(localDateOf(d.lastChange) === today() ? 'today' : fmtDate(localDateOf(d.lastChange)))}` : ''}</div>${next ? `<div class="small hub-nextaction"><b>Next:</b> <button class="link" data-open="${esc(next.path)}" data-line="${next.line}">${esc(next.title)}</button>${next.due ? ` <span class="muted">· ${esc(fmtDate(next.due))}</span>` : ''}</div>` : ''}</div>` +
    (everything
      ? '</div>'
      : `<div class="ed-actions"><button class="btn primary" data-act="proj-task" data-path="${esc(path)}">+ Task</button>` +
        `<span class="hub-wide-actions"><button class="btn" data-act="proj-note" data-path="${esc(path)}">+ Note</button><button class="btn" data-act="proj-meeting" data-name="${esc(name)}">+ Meeting</button>${statusButton(d)}<button class="btn" data-open="${esc(path)}">Open note</button></span>` +
        `<details class="hub-more"><summary class="btn" aria-label="More: new note, new meeting, open the project note">⋯</summary><div class="hub-more-box"><button class="btn" data-act="proj-note" data-path="${esc(path)}">+ Note</button><button class="btn" data-act="proj-meeting" data-name="${esc(name)}">+ Meeting</button>${statusButton(d)}<button class="btn" data-open="${esc(path)}">Open note</button></div></details></div></div>`) +
    (everything ? '' : projectBanner(d, openCount, all.length)) +
    (topbar ? topBar(everything, visible.length, all.length) : everything ? `${quickBar('hub-quick').form}${quickBar('', true).below}` : '') +
    (everything ? '' : projectAddRow(d.title)) +
    (d.summary && !everything ? `<p class="psummary">${esc(d.summary)}</p>` : '') +
    '<div class="tabsrow">' +
    `<div class="tabs" role="tablist">${tabs.map(([id, l]) => `<button role="tab" class="tab${hubState.tab === id ? ' on' : ''}" data-hub-tab="${id}" aria-selected="${hubState.tab === id}">${esc(l)}</button>`).join('')}</div>` +
    (listTab && !isNarrow() ? findLine(tabs, false) : '<button class="tab-link" data-nav="calendar" title="Tasks and dated notes by day">Calendar →</button>') +
    '</div>' +
    (isNarrow() ? '' : overviewBar(all)) + // a phone has no Overview bar: it is the first thing between you and the list
    `<div class="hub-content">${hubState.tab === 'tasks' || hubState.tab === 'board' ? `<div id="hub-bulk">${bulkHtml()}</div>` : ''}${body}</div>${log ? `<div class="plog" aria-live="polite">${log}</div>` : ''}</div>${side}</div>`
  );
}

/** The numbers for "All tasks": the same shape as one project's dashboard, worked out over every note. */
function allDashboard(idx: NonNullable<typeof state.index>): ProjectDashboard {
  const notes = [...idx.notes.values()];
  const tasks = hubTasks(idx, ALL_PROJECTS);
  return {
    note: undefined,
    title: 'All tasks',
    active: true,
    summary: 'Every task from every project, and from notes that belong to none. Group by Project to see them side by side.',
    created: undefined,
    open: [],
    overdue: tasks.filter((t) => t.status !== 'done' && t.due && t.due < today() && !notStarted(t.item, today())).length,
    done: tasks.filter((t) => t.status === 'done').length,
    total: tasks.length,
    notes: notes.filter((n) => !n.fileTask).sort((a, b) => b.mtime - a.mtime),
    followups: notes.flatMap((n) => n.followups.map((f) => ({ path: n.path, line: f.line, title: f.title, from: n.title }))),
    people: [],
    tags: [],
    lastChange: notes.reduce((m, n) => Math.max(m, n.mtime), 0),
  };
}

function refreshBody(): void {
  const idx = state.index;
  const el = document.getElementById('hub-body');
  if (!idx || !el) return render();
  const all = tasksOf(idx, hubState.project);
  const visible = applyFilters(all, hubState.filters, justDone, today());
  el.innerHTML = hubState.tab === 'board' ? boardHtml(all, hubState.filters) : groupsHtml(visible);
  const count = document.getElementById('hub-count');
  if (count) count.textContent = countText(visible.length, all.length);
}

function toggleFilter(kind: string, value: string): void {
  const f = hubState.filters;
  const list = f[kind as 'people' | 'tags' | 'statuses' | 'priorities'] as string[] | undefined;
  if (!list) return;
  const at = list.indexOf(value);
  if (at >= 0) list.splice(at, 1);
  else list.push(value);
  hubState.limits.clear();
}

/** Work out a bulk change for the ticked tasks and show it, without writing anything. */
async function planFor(kind: string): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index) return;
  const i = hubState.inputs;
  const map: Record<string, [BulkAction, string]> = {
    done: [{ kind: 'done', done: true, on: today() }, 'Mark done'],
    reopen: [{ kind: 'done', done: false, on: today() }, 'Reopen'],
    status: [{ kind: 'status', status: i.status as Status, on: today() }, `Set status to ${i.status}`],
    due: [{ kind: 'due', date: i.due || '' }, `Set due date to ${i.due}`],
    nodue: [{ kind: 'due', date: null }, 'Clear the due date'],
    person: [{ kind: 'person', name: i.person }, `Assign ${i.person.startsWith('@') ? i.person : `@${i.person}`}`],
    tag: [{ kind: 'tag', tag: i.tag }, `Add tag ${i.tag.startsWith('#') ? i.tag : `#${i.tag}`}`],
  };
  const pri = /^pri-([A-Z]|none)$/.exec(kind);
  if (pri)
    map[kind] = [
      { kind: 'priority', letter: pri[1] === 'none' ? null : (pri[1] as string) },
      pri[1] === 'none' ? 'Clear the priority' : `Set priority ${pri[1]}`,
    ];
  const pick = map[kind];
  if (!pick) return;
  hubState.error = '';
  try {
    const plan = await planBulk(storage, index, [...hubState.selected], pick[0]);
    hubState.preview = { label: `${pick[1]} · ${hubState.selected.size} task${hubState.selected.size === 1 ? '' : 's'}`, plan, action: pick[0] };
  } catch (e) {
    hubState.error = errorMessage(e);
  }
  render();
}

async function applyPreview(): Promise<void> {
  const { storage, index } = state;
  const p = hubState.preview;
  if (!storage || !index || !p) return;
  try {
    const changes = await around(() => applyBulk(storage, index, p.plan.edits));
    hubState.last = { label: `${p.label}: changed ${changes.length} note${changes.length === 1 ? '' : 's'}.`, edits: p.plan.edits };
    state.log = changes[changes.length - 1] ?? state.log;
    hubState.selected.clear();
    hubState.preview = undefined;
    hubState.error = '';
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    hubState.error = friendly ?? `Could not apply that. ${errorMessage(e)}`;
    hubState.preview = undefined;
  }
  render();
}

async function undoLast(): Promise<void> {
  const { storage, index } = state;
  const l = hubState.last;
  if (!storage || !index || !l) return;
  try {
    await around(() => applyBulk(storage, index, l.edits, 'back'));
    hubState.last = undefined;
    hubState.error = '';
  } catch (e) {
    hubState.error = `Could not undo, a note has changed since. ${errorMessage(e)}`;
    hubState.last = undefined;
  }
  render();
}

// After a quick add on the Tasks screen, show a view that includes the new task (its date decides which).
quickHooks.added = (due) => {
  if (state.screen !== 'projects' || hubState.tab !== 'tasks') return;
  const cur = currentView(hubState.filters);
  if (cur === 'all') return;
  const t = today();
  const next: QuickView = !due ? 'all' : due <= addDays(t, 7) ? 'today' : 'upcoming';
  if (cur !== next) hubState.filters = filtersForView(hubState.filters, next);
};

/** Hooks the project screen sets, so it follows the project when its folder moves. */
export const hubHooks: { moved?: (newPath: string) => void } = {};

/**
 * Close out the open project, or reopen it, then (if asked) move its folder. The note is written first, so if the
 * move fails the project is still correctly closed or reopened, and the message says what did not happen.
 */
async function setActive(active: boolean): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index || !hubState.project || hubState.busy) return;
  hubState.closing = false;
  hubState.reopening = false;
  const dir = projectFolder(hubState.project);
  const wantMove = dir && (active ? hubState.reopenMove : hubState.closeMove);
  const to = (active ? hubState.reopenTo || restoreDir(dir) : hubState.closeTo || archiveDir(dir)).trim();
  hubState.busy = active ? 'Reopening the project…' : 'Closing out the project…';
  render();
  await new Promise((r) => setTimeout(r, 0)); // let the browser paint the working state before the slow part
  try {
    state.log = await setProjectActive(storage, index, hubState.project, active, today());
    hubState.error = '';
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    hubState.error = friendly ?? `Could not save that change. ${errorMessage(e)}`;
    hubState.busy = '';
    render();
    return;
  }
  if (wantMove) {
    hubState.busy = `${active ? 'Reopened' : 'Closed out'}. Moving the folder to ${to}…`;
    render();
    await new Promise((r) => setTimeout(r, 0));
    try {
      const r = await applyFolderMove(storage, index, planFolderMove(index, dir, to));
      openedRenamed(r.from, r.to);
      const links = new Set(r.changes.map((c) => c.path)).size;
      hubState.project = `${r.to}/${hubState.project.split('/').pop() as string}`;
      hubHooks.moved?.(hubState.project);
      state.log = {
        message: `Moved ${r.moved} file${r.moved === 1 ? '' : 's'} to ${r.to}${r.changes.length ? ` and updated ${r.changes.length} link line${r.changes.length === 1 ? '' : 's'} in ${links} note${links === 1 ? '' : 's'}` : ''}.`,
      };
    } catch (e) {
      const friendly = writeFailure(e);
      if (friendly) await rescan();
      hubState.error = `The project is ${active ? 'reopened' : 'closed out'}, but its folder was not moved. ${friendly ?? errorMessage(e)}`;
    }
  }
  hubState.busy = '';
  render();
}

async function move(id: string, status: string): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index) return;
  try {
    state.log = await around(() => setTaskStatus(storage, index, id, status, { completedOn: today() }));
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
  }
  render();
}

/** Move a task that is its own note to the trash, with Undo. A task line inside a note has no file of its own, so it has no such button. */
async function trashTask(path: string): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index) return;
  try {
    const plan = planDelete(index, path, new Date().toISOString().slice(0, 19).replace(/:/g, '-'));
    const r = await deleteNote(storage, index, plan, { trash: true });
    hubState.trashed = r.trashedTo ? { title: plan.title, trashPath: r.trashedTo, originalPath: path } : undefined;
    state.selected = undefined;
    state.context = undefined;
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    hubState.error = friendly ?? `Could not move it to the trash. ${errorMessage(e)}`;
  }
  render();
}

async function untrash(): Promise<void> {
  const { storage, index } = state;
  const t = hubState.trashed;
  if (!storage || !index || !t) return;
  try {
    await restoreNote(storage, index, { trashPath: t.trashPath, originalPath: t.originalPath, stamp: '', size: 0 });
    hubState.trashed = undefined;
  } catch (e) {
    hubState.error = `Could not put it back. ${errorMessage(e)}`;
  }
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  const q = <T extends string>(attr: string): T | undefined => (target.closest(`[${attr}]`) as HTMLElement | null)?.getAttribute(attr) as T | undefined;
  // A click anywhere but the View menu closes it.
  if (hubState.viewOpen && !target.closest('.hub-viewmenu')) {
    hubState.viewOpen = false;
    document.querySelector('.hub-viewmenu')?.removeAttribute('open');
  }
  const cardOpen = target.closest<HTMLElement>('[data-card-open]');
  if (cardOpen?.dataset.cardOpen && !target.closest('button')) {
    await openNote(cardOpen.dataset.cardOpen, { line: Number(cardOpen.dataset.line) });
    return true;
  }
  const statusSum = target.closest<HTMLElement>('.ovbar > summary');
  if (statusSum) {
    hubState.statusOpen = !(statusSum.parentElement as HTMLDetailsElement).open;
    return false;
  }
  if (target.closest('[data-hub-selectmode]')) {
    hubState.selectMode = !hubState.selectMode;
    if (!hubState.selectMode) {
      hubState.selected.clear();
      hubState.preview = undefined;
    }
    render();
    return true;
  }
  const secSum = target.closest<HTMLElement>('.fsec > summary');
  if (secSum) {
    const d = secSum.parentElement as HTMLDetailsElement;
    if (d.open) hubState.secs.delete(d.dataset.sec ?? '');
    else hubState.secs.add(d.dataset.sec ?? ''); // the click is about to toggle it
    return false;
  }
  const viewSum = target.closest<HTMLElement>('.hub-viewmenu > summary');
  if (viewSum) {
    hubState.viewOpen = !(viewSum.parentElement as HTMLDetailsElement).open;
    return false;
  }
  if (target.closest('[data-hub-pane]')) {
    if (isNarrow()) hubState.flyout = !hubState.flyout;
    else hubState.paneHidden = !hubState.paneHidden;
    render();
    return true;
  }
  if (target.closest('[data-te-details]')) {
    hubState.detailsOpen = !hubState.detailsOpen;
    render();
    return true;
  }
  if (target.closest('[data-hub-sheet-close]')) {
    state.selected = undefined;
    state.context = undefined;
    await closeEditor();
    render();
    return true;
  }
  const own = q('data-task-own');
  if (own) {
    await makeOwn(own);
    return true;
  }
  const trash = q('data-task-trash');
  if (trash) {
    await closeEditor(); // the file is about to leave its folder, so the editor lets go of it first
    await trashTask(trash);
    return true;
  }
  if (target.closest('[data-hub-untrash]')) {
    await untrash();
    return true;
  }
  const sel = target.closest<HTMLInputElement>('[data-hub-select]');
  if (sel) {
    const id = sel.getAttribute('data-hub-select') as string;
    if (hubState.selected.has(id)) hubState.selected.delete(id);
    else hubState.selected.add(id);
    hubState.preview = undefined;
    render();
    return true;
  }
  if (q('data-hub-close') !== undefined) {
    hubState.closing = true;
    hubState.closeTo = '';
    render();
    return true;
  }
  if (q('data-hub-reopen') !== undefined) {
    // A folder under archive/ may be moved back, so ask; any other project just reopens.
    if (projectFolder(hubState.project).startsWith('archive/')) {
      hubState.reopening = true;
      hubState.reopenTo = '';
      render();
    } else await setActive(true);
    return true;
  }
  if (q('data-hub-close-cancel') !== undefined) {
    hubState.closing = false;
    hubState.reopening = false;
    render();
    return true;
  }
  if (q('data-hub-close-go') !== undefined || q('data-hub-reopen-go') !== undefined) {
    await setActive(q('data-hub-reopen-go') !== undefined);
    return true;
  }
  if (target.closest('[data-hub-selectall]')) {
    const idx = state.index;
    if (idx) for (const t of applyFilters(tasksOf(idx, hubState.project), hubState.filters, justDone, today())) hubState.selected.add(t.item.id);
    render();
    return true;
  }
  if (target.closest('[data-hub-bulk-clear]')) {
    hubState.selected.clear();
    hubState.preview = undefined;
    render();
    return true;
  }
  const bulk = q('data-hub-bulk');
  if (bulk) {
    await planFor(bulk);
    return true;
  }
  if (target.closest('[data-hub-cancel]')) {
    hubState.preview = undefined;
    render();
    return true;
  }
  if (target.closest('[data-hub-apply]')) {
    await applyPreview();
    return true;
  }
  if (target.closest('[data-hub-undo]')) {
    await undoLast();
    return true;
  }
  const tab = q<Tab>('data-hub-tab');
  if (tab) {
    justDone.clear(); // a task just ticked stays struck in place only until you change what is listed
    state.log = undefined;
    hubState.tab = tab;
    hubState.viewOpen = false;
    render();
    return true;
  }
  const filter = q('data-hub-filter');
  if (filter) {
    justDone.clear(); // a task just ticked stays struck in place only until you change what is listed
    state.log = undefined; // the readout of the last change goes when you look at something else
    const i = filter.indexOf(':');
    toggleFilter(filter.slice(0, i), filter.slice(i + 1));
    render();
    return true;
  }
  if (target.closest('[data-hub-export]')) {
    exportCsv();
    return true;
  }
  const density = q<'cards' | 'compact'>('data-hub-density');
  if (density) {
    hubState.density = density;
    try {
      localStorage.setItem('plainfile-task-density', density);
    } catch {
      /* a remembered choice is a convenience */
    }
    render(); // the View menu stays open while you change things in it
    return true;
  }
  const view = q<QuickView>('data-hub-view');
  if (view) {
    justDone.clear();
    state.log = undefined;
    const half = viewAfterNowClick(hubState.filters, view); // a lit half of "late or due today" drops, leaving the other
    hubState.filters = filtersForView(hubState.filters, half ?? (currentView(hubState.filters) === view && view !== 'all' ? 'all' : view));
    hubState.limits.clear();
    render();
    return true;
  }
  const created = q<CreatedFilter>('data-hub-created');
  if (created) {
    state.log = undefined;
    hubState.filters.created = hubState.filters.created === created ? undefined : created;
    hubState.filters.createdFrom = hubState.filters.createdTo = undefined; // a quick choice replaces a range
    render();
    return true;
  }
  if (target.closest('[data-hub-created-clear]')) {
    state.log = undefined;
    hubState.filters.createdFrom = hubState.filters.createdTo = undefined;
    render();
    return true;
  }
  const due = q<NonNullable<Filters['due']>>('data-hub-due');
  if (due) {
    state.log = undefined;
    hubState.filters.due = hubState.filters.due === due ? undefined : due;
    hubState.filters.dueFrom = hubState.filters.dueTo = undefined; // a quick choice replaces a range
    render();
    return true;
  }
  if (target.closest('[data-hub-due-clear]')) {
    state.log = undefined;
    hubState.filters.dueFrom = hubState.filters.dueTo = undefined;
    render();
    return true;
  }
  if (target.closest('[data-hub-clear]')) {
    state.log = undefined;
    hubState.filters = newFilters(hubState.filters.hideDone);
    render();
    return true;
  }
  const col = q('data-hub-collapse');
  if (col) {
    if (hubState.toggled.has(col)) hubState.toggled.delete(col);
    else hubState.toggled.add(col);
    refreshBody();
    return true;
  }
  const more = q('data-hub-more');
  if (more) {
    hubState.limits.set(more, (hubState.limits.get(more) ?? PAGE) + PAGE);
    refreshBody();
    return true;
  }
  const mv = q('data-hub-move');
  if (mv) {
    const [id, status] = mv.split('|');
    if (id && status) await move(id, status);
    return true;
  }
  return false;
}

export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id === 'close-to' || t.id === 'reopen-to') {
    const close = t.id === 'close-to';
    if (close) hubState.closeTo = t.value;
    else hubState.reopenTo = t.value;
    const dir = projectFolder(hubState.project);
    const prev = document.getElementById(close ? 'close-preview' : 'reopen-preview');
    if (prev && dir) prev.innerHTML = movePreview(dir, t.value.trim() || (close ? archiveDir(dir) : restoreDir(dir))).html;
    return true;
  }
  const field: Record<string, 'due' | 'person' | 'tag'> = { 'bulk-due': 'due', 'bulk-person': 'person', 'bulk-tag': 'tag' };
  if (field[t.id]) {
    hubState.inputs[field[t.id] as 'due' | 'person' | 'tag'] = t.value;
    return true;
  }
  if (t.id === 'hub-q') {
    justDone.clear(); // a task just ticked stays struck in place only until you change what is listed
    hubState.filters.text = t.value;
    hubState.limits.clear();
    refreshBody();
    return true;
  }
  return false;
}

export function change(e: Event): boolean {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  if (t.id === 'close-move' || t.id === 'reopen-move') {
    if (t.id === 'close-move') hubState.closeMove = (t as HTMLInputElement).checked;
    else hubState.reopenMove = (t as HTMLInputElement).checked;
    render();
    return true;
  }
  if (t.id === 'bulk-pri-more') {
    const letter = (t as HTMLSelectElement).value;
    (t as HTMLSelectElement).value = '';
    if (/^[D-Z]$/.test(letter)) void planFor(`pri-${letter}`);
    return true;
  }
  if (t.id === 'bulk-status') {
    hubState.inputs.status = t.value;
    return true;
  }
  if (t.id === 'bulk-due') {
    hubState.inputs.due = t.value;
    return true;
  }
  if (t.id === 'created-from' || t.id === 'created-to') {
    justDone.clear(); // a task just ticked stays struck in place only until you change what is listed
    state.log = undefined;
    const v = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : undefined;
    const f = hubState.filters;
    if (t.id === 'created-from') f.createdFrom = v;
    else f.createdTo = v;
    // An end that falls before the other is swapped away rather than showing nothing.
    if (f.createdFrom && f.createdTo && f.createdFrom > f.createdTo) [f.createdFrom, f.createdTo] = [f.createdTo, f.createdFrom];
    if (hasCreatedRange(f)) f.created = undefined; // a range replaces a quick choice
    render();
    return true;
  }
  if (t.id === 'due-from' || t.id === 'due-to') {
    justDone.clear();
    state.log = undefined;
    const v = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : undefined;
    const f = hubState.filters;
    if (t.id === 'due-from') f.dueFrom = v;
    else f.dueTo = v;
    if (f.dueFrom && f.dueTo && f.dueFrom > f.dueTo) [f.dueFrom, f.dueTo] = [f.dueTo, f.dueFrom]; // swapped rather than showing nothing
    if (hasDueRange(f) && DUE_FILTERS.some(([x]) => x === f.due)) f.due = undefined; // a range replaces a quick choice
    render();
    return true;
  }
  if (t.id === 'hub-group') {
    justDone.clear(); // a task just ticked stays struck in place only until you change what is listed
    state.log = undefined;
    hubState.viewOpen = false;
    document.querySelector('.hub-viewmenu')?.removeAttribute('open');
    hubState.groupBy = t.value as GroupBy;
    hubState.limits.clear();
    hubState.toggled.clear();
    refreshBody();
    return true;
  }
  if (t.id === 'hub-showdone') {
    justDone.clear(); // a task just ticked stays struck in place only until you change what is listed
    state.log = undefined;
    hubState.filters.hideDone = !(t as HTMLInputElement).checked;
    render();
    return true;
  }
  if (t.id === 'hub-detailed') {
    hubState.detailed = (t as HTMLInputElement).checked;
    try {
      localStorage.setItem('plainfile-detailed-rows', hubState.detailed ? '1' : '0');
    } catch {
      /* a remembered choice is a convenience */
    }
    render();
    return true;
  }
  return false;
}
