import { fmtDate } from '../src/dates';
import { addDays } from '../src/query';
import type { TaskItem } from '../src/index';
import { daysSince, reschedule, setPriority, waitOn } from '../src/home';
import { setTaskStatus, setTaskTitle } from '../src/writeback';
import { makeTaskNote, taskOrigin } from '../src/tasklink';
import { describeRecurrence, parseRepeatField, type Recurrence } from '../src/recur';
import { QUICK_DESTS, type QuickDest } from '../src/inline-capture';
import { errorMessage, loadContext, planQuickLine, quickAddLine, render, rescan, state, today, writeFailure } from './store';
import { around, openNote } from './notes';
import { logHtml, toggleTask } from './tasks';
import { esc, closestEl } from './util';

/** Set by the Tasks screen: called after a quick add, so it can switch to a view that shows the new task. */
export const quickHooks: { added?: (due: string | undefined) => void } = {};

const DEST_KEY = 'plainfile-quick-dest';
export const quick = { text: '', error: '', dest: loadDest() };

const DEST_LABEL: Record<QuickDest, string> = { task: 'Task note', journal: "Today's journal", project: 'Project note' };

/** The place a quick-added task goes, remembered on this device. A task note is the default. */
function loadDest(): QuickDest {
  try {
    const v = localStorage.getItem(DEST_KEY);
    return QUICK_DESTS.find((d) => d === v) ?? 'task';
  } catch {
    return 'task';
  }
}

/** The place for this add row: a project's own row has no journal choice, so a saved journal choice falls back to a task note there. */
function destFor(fixed?: string): QuickDest {
  return fixed && quick.dest === 'journal' ? 'task' : quick.dest;
}

/** The project a row files into (set on a project's own add row), read from the form that holds the typed line. */
function fixedProject(): string | undefined {
  return document.querySelector<HTMLElement>('[data-quick]')?.dataset.quickProject || undefined;
}

/**
 * The one-line quick add used on Home and on the Tasks tab: the form, a live preview of
 * how the line will be filed, and the last error. Home puts the form beside the date, so the parts come separately.
 */
export function quickBar(cls = '', compact = false, fixed?: string): { form: string; below: string } {
  const dest = destFor(fixed);
  const options = QUICK_DESTS.filter((d) => !(fixed && d === 'journal'))
    .map((d) => `<option value="${d}"${d === dest ? ' selected' : ''}>${esc(DEST_LABEL[d])}</option>`)
    .join('');
  return {
    form: `<form class="quick ${cls}" data-quick${fixed ? ` data-quick-project="${esc(fixed)}"` : ''}><label class="sr" for="quick-text">Add a task</label><input id="quick-text" class="inp" type="text" autocomplete="off" data-suggest="line" placeholder="${fixed ? 'Add to this project: Call Dana @dana #launch due:friday' : 'Quick add: Call Dana +Website @dana #launch due:friday'}" value="${esc(quick.text)}"><label class="sr" for="quick-dest">Save it as</label><select id="quick-dest" class="inp qdest" title="Where the task is saved">${options}</select><button class="btn primary" type="submit">Add</button></form>`,
    below: `<div id="quick-preview" class="qprev small muted" aria-live="polite">${compact && !quick.text.trim() ? '' : quickPreview(quick.text, fixed)}</div>${quick.error ? `<div class="notice err small">${esc(quick.error)}</div>` : ''}`,
  };
}

const STATUS_WORDS = ['doing', 'waiting', 'todo', 'in-progress', 'blocked'];
const DATE_WORDS = ['today', 'tomorrow', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'next', 'in'];

/** Could this be the start of a word that would be accepted? An empty value is. Digits and dashes may be the start of a date. */
function couldBeginWord(value: string, words: string[], digits: boolean): boolean {
  const v = value.toLowerCase();
  return v === '' || words.some((w) => w.startsWith(v)) || (digits && /^[\d+-][\d-]*$/.test(v));
}

/** The hint to show, instead of an error, while the last word typed is a due:, start: or status: that is not finished yet (no space after it, and it could still become a word that is understood). */
export function unfinishedField(line: string, parsed: { badDue?: string; badStart?: string; badStatus?: string }): string | undefined {
  if (/\s$/.test(line)) return undefined;
  const last = /(?:^|\s)(due|start|status):(\S*)$/i.exec(line);
  if (!last) return undefined;
  const key = (last[1] as string).toLowerCase();
  const raw = last[2] ?? '';
  const value = raw || '(nothing)';
  if (key === 'due' && parsed.badDue === value && couldBeginWord(raw, DATE_WORDS, true))
    return 'Keep typing the date: due:today, due:tomorrow, due:mon or due:2026-11-30.';
  if (key === 'start' && parsed.badStart === value && couldBeginWord(raw, DATE_WORDS, true))
    return 'Keep typing the date: start:tomorrow, start:mon or start:2026-11-30.';
  if (key === 'status' && parsed.badStatus === value && couldBeginWord(raw, STATUS_WORDS, false))
    return 'Keep typing the status: status:doing, status:waiting or status:todo.';
  return undefined;
}

/** One line under the box saying how the typed text will be filed: where it goes, who, what tags, which day. */
export function quickPreview(line: string, fixed?: string): string {
  const dest = destFor(fixed);
  if (!line.trim())
    return dest === 'journal'
      ? '<span class="qhint">One line is enough: <code>Email Sam @sam #tag due:tomorrow</code>. It is added as a checkbox line to today\'s journal, which is made if there is none yet.</span>'
      : dest === 'project'
        ? '<span class="qhint">One line is enough: <code>Email Sam +Project @sam #tag due:tomorrow</code>. It is added as a checkbox line to the project\'s note.</span>'
        : fixed
          ? '<span class="qhint">One line is enough: <code>Email Sam @sam #tag due:tomorrow</code>. It becomes a task note filed in this project, dated today.</span>'
          : '<span class="qhint">One line is enough: <code>Email Sam +Project @sam #tag due:tomorrow</code>. It becomes a task note, shown in your Inbox (or filed in the project), dated today.</span>';
  const { parsed, project, error } = planQuickLine(line, dest, fixed);
  const typing = unfinishedField(line, parsed);
  if (typing) return `<span class="qhint">${esc(typing)}</span>`;
  if (error) return `<span class="err-text">${esc(error)}</span>`;
  const what = esc(parsed.title || parsed.text);
  const bits =
    dest === 'journal'
      ? [`Checkbox line "${what}" in <b>today's journal</b>`]
      : dest === 'project'
        ? [`Checkbox line "${what}" in the note of <b>${esc(project ? project.title : '')}</b>`]
        : [`Task note "${what}" in <b>${esc(project ? project.title : 'Inbox')}</b>`];
  if (parsed.priority) bits.push(`priority <b>${esc(parsed.priority)}</b>`);
  if (parsed.status) bits.push(`status <b>${esc(parsed.status)}</b>`);
  if (parsed.rec) bits.push(`repeats <b>${esc(describeRecurrence(parseRepeatField(parsed.rec) as Recurrence))}</b>`);
  if (parsed.due) bits.push(`due <b>${esc(fmtDate(parsed.due))}</b>`);
  if (parsed.people.length) bits.push(`with ${parsed.people.map((p) => `<b>@${esc(p)}</b>`).join(' ')}`);
  if (parsed.tags.length) bits.push(`tagged ${parsed.tags.map((x) => `<b>#${esc(x)}</b>`).join(' ')}`);
  return bits.join(' · ');
}

/* ---------- rendering ---------- */

/** The chosen task's title in a box, to change it in place. Only the title changes: its dates, people and tags stay exactly as they are. */
export function renameHtml(): string {
  const t = state.selected ? state.index?.getTask(state.selected) : undefined;
  if (!t) return '';
  return (
    '<h2 style="margin-top:14px">Rename</h2>' +
    `<form data-rename class="row-gap" style="margin-top:0"><input id="rename-text" class="inp" autocomplete="off" value="${esc(t.title)}" aria-label="New title for this task" style="flex:1;min-width:0"> <button class="btn small" type="submit">Save title</button></form>`
  );
}

/** Save the title typed in the Rename box (Enter or Save title). */
export async function submitRename(): Promise<void> {
  const { storage, index } = state;
  const id = state.selected;
  const box = document.getElementById('rename-text') as HTMLInputElement | null;
  if (!storage || !index || !id || !box) return;
  try {
    state.log = await around(() => setTaskTitle(storage, index, id, box.value));
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.log = { message: friendly ?? errorMessage(e) };
  }
  await loadContext(id).catch(() => undefined);
  render();
}

/** Which task's "Waiting on…" box is open. */
let waitFor: string | undefined;

/**
 * "Waiting on…" for the selected open task: one click and a name marks it waiting on that person (status, the day it began and `@name`
 * together, in one guarded write). A task that is already waiting shows since when and who, with a way back.
 */
export function waitingHtml(): string {
  const t = state.selected ? state.index?.getTask(state.selected) : undefined;
  if (!t || t.done) return '';
  if (t.status === 'waiting') {
    const days = daysSince(t.waiting ?? t.created, today());
    const since = t.waiting ?? t.created;
    const who = t.who.map((w) => `@${w.replace(/^@/, '')}`).join(' ');
    return (
      '<h2 style="margin-top:14px">Waiting on</h2>' +
      `<p class="small" style="margin:0 0 6px">${who ? `<b>${esc(who)}</b>` : 'Nobody named'}${since && days !== undefined ? ` · since ${esc(fmtDate(since))} (${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`})` : ''}</p>` +
      '<div class="row-gap" style="margin-top:0"><button class="btn small" data-wait-done>No longer waiting</button></div>'
    );
  }
  if (waitFor === t.id)
    return (
      '<h2 style="margin-top:14px">Waiting on</h2>' +
      '<form data-wait class="row-gap" style="margin-top:0"><input id="wait-who" class="inp" type="text" autocomplete="off" data-suggest="people" data-suggest-one data-suggest-sep="" placeholder="Who? (a name, or leave empty)" aria-label="Who you are waiting on" style="flex:1;min-width:0"> ' +
      '<button class="btn small primary" type="submit">Mark waiting</button><button class="btn small" type="button" data-wait-cancel>Cancel</button></form>'
    );
  return '<h2 style="margin-top:14px">Waiting on</h2><div class="row-gap" style="margin-top:0"><button class="btn small" data-wait-open title="Mark this task as waiting on someone. It then shows on Home under Waiting on, and Reschedule becomes the day to follow up.">Waiting on…</button></div>';
}

/** Save the name typed in the Waiting on box. */
export async function submitWaiting(): Promise<void> {
  const { storage, index } = state;
  const t = state.selected ? index?.getTask(state.selected) : undefined;
  const box = document.getElementById('wait-who') as HTMLInputElement | null;
  if (!storage || !index || !t || !box) return;
  const who = box.value;
  waitFor = undefined;
  try {
    state.log = await around(() => waitOn(storage, index, t, who, today()));
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
  }
  if (state.selected) await loadContext(state.selected).catch(() => undefined);
  render();
}

async function stopWaiting(): Promise<void> {
  const { storage, index } = state;
  const t = state.selected ? index?.getTask(state.selected) : undefined;
  if (!storage || !index || !t) return;
  try {
    state.log = await around(() => setTaskStatus(storage, index, t.id, 'todo', { completedOn: today() }));
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
  }
  if (state.selected) await loadContext(state.selected).catch(() => undefined);
  render();
}

/** Move the chosen task's due date with one click: tomorrow, next Monday, in a week, a date you pick, or none. */
export function rescheduleHtml(): string {
  const t = state.selected ? state.index?.getTask(state.selected) : undefined;
  if (!t || t.done) return '';
  const d = today();
  const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
  const nextMonday = addDays(d, (8 - dow) % 7 || 7);
  const btn = (label: string, date: string): string => `<button class="btn small" data-resched="${date}">${label}</button>`;
  return (
    `<h2 style="margin-top:14px">${t.status === 'waiting' ? 'Follow up' : 'Reschedule'}</h2><div class="row-gap" style="margin-top:0" role="group" aria-label="${t.status === 'waiting' ? 'Day to follow up' : 'Reschedule this task'}">` +
    `${btn('Tomorrow', addDays(d, 1))}${btn('Next Monday', nextMonday)}${btn('In a week', addDays(d, 7))}${btn('No date', '')}</div>` +
    `<label class="small muted" style="display:block;margin-top:6px">Pick a date <input type="date" class="inp date" data-resched-pick value="${esc(t.due ?? '')}" aria-label="Pick a new due date"></label>`
  );
}

async function moveDue(date: string): Promise<void> {
  const { storage, index } = state;
  const t = state.selected ? index?.getTask(state.selected) : undefined;
  if (!storage || !index || !t) return;
  try {
    state.log = await around(() => reschedule(storage, index, t, date || null));
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
  }
  // The task may now be due elsewhere, so its id (path:line) is unchanged but the lists are not.
  if (state.selected) await loadContext(state.selected).catch(() => undefined);
  render();
}

/** Set (A, B, C) or clear the selected task's priority. */
async function movePriority(letter: string | null): Promise<void> {
  const { storage, index } = state;
  const t = state.selected ? index?.getTask(state.selected) : undefined;
  if (!storage || !index || !t) return;
  try {
    state.log = await around(() => setPriority(storage, index, t, letter));
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
  }
  if (state.selected) await loadContext(state.selected).catch(() => undefined);
  render();
}

/** The panel for the selected task: its lines in the file, Open note, and Reschedule. Used on the Tasks screen. */
export function taskPanelHtml(inEditor = false): string {
  return source(false, true, !inEditor);
}

/** For a task that is its own note: the note it came from, and the heading it sat under, as a link back to the line. */
export function originHtml(task: TaskItem): string {
  if (task.kind !== 'file' || !state.index) return '';
  const o = taskOrigin(state.index, task.path);
  if (!o) return '';
  const where = `${esc(o.title)}${o.heading ? ` › ${esc(o.heading)}` : ''}`;
  return `<p class="small te-from" style="margin:2px 0 6px"><span class="muted">From</span> <button class="link" data-open="${esc(o.path)}"${o.line ? ` data-line="${o.line}"` : ''}>${where}</button></p>`;
}

/** The button that turns a checkbox line into a task note of its own and leaves a link in its place. Only for a line. */
export function makeOwnButton(task: TaskItem): string {
  return task.kind === 'inline'
    ? `<button class="btn small" data-task-own="${esc(task.id)}" title="Make a task note from this line and leave a link to it here. Ticking either one ticks both.">Make this its own task note</button>`
    : '';
}

/** Make the selected checkbox line its own task note, then show that note. The line it came from shows as the readout. */
export async function makeOwn(id: string): Promise<{ title: string; path: string } | undefined> {
  const { storage, index } = state;
  if (!storage || !index) return undefined;
  try {
    const r = await around(() => makeTaskNote(storage, index, id, today()));
    state.log = {
      ...r.line,
      more: [{ path: r.note.path, line: r.note.line, before: '', after: `${r.note.after}  (new task note)` }],
    };
    // On the Tasks screen the new note opens beside the list. From the Notes editor you stay where you are.
    if (state.screen !== 'notes') {
      state.selected = r.taskId;
      await select(r.taskId);
    } else render();
    return { title: index.notes.get(r.path)?.title ?? r.path, path: r.path };
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.log = { message: friendly ?? `Could not make that task note. ${errorMessage(e)}` };
  }
  render();
  return undefined;
}

function source(withLog = true, withTrash = false, withActions = true): string {
  const c = state.context;
  const task = withTrash && state.selected ? state.index?.getTask(state.selected) : undefined;
  let h = task
    ? `<h3 class="tp-title">${esc(task.title)}</h3><p class="tp-kind">${task.kind === 'file' ? 'Task note' : `Task line ${task.line}`} · ${esc(task.path)}</p>${withActions ? originHtml(task) : ''}<h2>In your file</h2>`
    : '<h2>In your file</h2>';
  if (!c)
    h +=
      '<p class="muted small" style="margin:0">Select a task to see the exact lines in its file. Tick the box and the change shows here. Click the selected task again, or press E, to open its note.</p>';
  else {
    h += `<div class="path">${esc(c.path)}</div><div class="lines">`;
    c.lines.forEach((l, i) => {
      const n = c.start + i;
      h += `<div class="ln${n === c.hi ? ' hi' : ''}"><span class="n">${n}</span><span>${esc(l) || ' '}</span></div>`;
    });
    // A task that is its own note can go to the trash; a task line inside another note has no file of its own to remove.
    const own = withTrash && state.selected && state.index?.getTask(state.selected)?.kind === 'file';
    h += `</div><div class="row-gap"><button class="btn small primary" data-open="${esc(c.path)}" data-line="${c.hi}">Open note</button>${withActions && task ? makeOwnButton(task) : ''}${own ? `<button class="btn small" data-task-trash="${esc(c.path)}">Move to Trash</button>` : ''}</div>`;
    h += renameHtml() + waitingHtml() + rescheduleHtml();
  }
  if (withLog) h += logHtml();
  return h;
}

/* ---------- events ---------- */

/** The Tasks screen sets this to open the task's file in its split-view editor when there is room for it. */
export const selectHooks: { opened?: (id: string) => Promise<void> } = {};

export async function select(id: string): Promise<void> {
  state.selected = id;
  await loadContext(id);
  await selectHooks.opened?.(id);
  render();
}

/**
 * Add the typed line as a task. The box is emptied the moment you press Enter, so the next line can be typed while
 * the save finishes (it used to be cleared afterwards, which could wipe a line typed in the meantime). If the save
 * fails, the line is put back, unless you have already started typing something else.
 */
export async function submitQuick(): Promise<void> {
  const line = quick.text;
  if (!line.trim()) return;
  const fixed = fixedProject();
  const dest = destFor(fixed);
  const due = planQuickLine(line, dest, fixed).parsed.due;
  quick.text = '';
  const box = document.getElementById('quick-text') as HTMLInputElement | null;
  if (box) box.value = '';
  const prev = document.getElementById('quick-preview');
  if (prev) prev.innerHTML = quickPreview('', fixed);
  const err = await quickAddLine(line, dest, fixed);
  quick.error = err ?? '';
  if (err) {
    if (!quick.text) quick.text = line;
  } else {
    // Show the new task: in Today if it is due within the week, otherwise in the Inbox.
    quickHooks.added?.(due);
    if (state.selected) await loadContext(state.selected).catch(() => undefined);
  }
  render();
  if (!err) document.getElementById('quick-text')?.focus();
}

export async function click(target: HTMLElement): Promise<boolean> {
  if (target.closest('[data-wait-open]')) {
    waitFor = state.selected;
    render();
    document.getElementById('wait-who')?.focus();
    return true;
  }
  if (target.closest('[data-wait-cancel]')) {
    waitFor = undefined;
    render();
    return true;
  }
  if (target.closest('[data-wait-done]')) {
    await stopWaiting();
    return true;
  }
  const rs = target.closest<HTMLElement>('[data-resched]');
  if (rs) {
    await moveDue(rs.dataset.resched ?? '');
    return true;
  }
  const tg = target.closest<HTMLElement>('[data-toggle]');
  if (tg?.dataset.toggle) {
    await toggleTask(tg.dataset.toggle);
    return true;
  }
  return false;
}

export function change(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id === 'quick-dest') {
    quick.dest = t.value as QuickDest;
    try {
      localStorage.setItem(DEST_KEY, quick.dest);
    } catch {
      // Not remembered.
    }
    const prev = document.getElementById('quick-preview');
    if (prev) prev.innerHTML = quickPreview(quick.text, fixedProject());
    return true;
  }
  if (!t.matches?.('[data-resched-pick]') || !t.value) return false;
  void moveDue(t.value);
  return true;
}

export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id === 'quick-text') {
    quick.text = t.value;
    const prev = document.getElementById('quick-preview');
    if (prev) prev.innerHTML = quickPreview(t.value, fixedProject());
    return true;
  }
  return false;
}

/**
 * Keys for working down the list without the mouse: j and k move to the next and previous task, x ticks it, e opens
 * its note. Only when no box has the focus and no modifier is held, so typing is never affected.
 */
export function listKey(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
  const k = e.key.toLowerCase();
  if (!['j', 'k', 'x', 'e', '1', '2', '3', '0'].includes(k)) return false;
  if (closestEl(e.target, 'input, textarea, select, button:not(.cb), [contenteditable="true"]')) return false;
  const rows = [...document.querySelectorAll<HTMLElement>('.main li.task[data-id], .hub-content li.task[data-id]')];
  if (!rows.length) return false;
  const at = rows.findIndex((r) => r.dataset.id === state.selected);
  if (k === 'j' || k === 'k') {
    const next = rows[k === 'j' ? Math.min(rows.length - 1, at + 1) : Math.max(0, at < 0 ? 0 : at - 1)];
    if (next?.dataset.id) void select(next.dataset.id);
    e.preventDefault();
    return true;
  }
  const id = state.selected;
  const task = id ? state.index?.getTask(id) : undefined;
  if (!task) return false;
  e.preventDefault();
  if (k === 'x') void toggleTask(task.id);
  else if ('1230'.includes(k)) void movePriority(k === '1' ? 'A' : k === '2' ? 'B' : k === '3' ? 'C' : null);
  else void openNote(task.path, { line: task.line });
  return true;
}

export function keydown(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement;
  if ((e.key === 'Enter' || e.key === ' ') && t.dataset.id && t.classList.contains('task')) {
    e.preventDefault();
    void select(t.dataset.id);
    return true;
  }
  return false;
}
