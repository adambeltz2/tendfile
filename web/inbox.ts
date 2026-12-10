import { fmtDate } from '../src/dates';
import { deleteNote, listTrash, planDelete, restoreNote } from '../src/delete';
import { daysSince, fileItem, reschedule } from '../src/home';
import { deferItem, inboxItems, keepNote } from '../src/inbox';
import { tendHints, type TendHint } from '../src/legacy-folders';
import { dirname } from '../src/index';
import { listProjects } from '../src/projects';
import { planTend, tendMany, type TendPlanItem } from '../src/tend';
import { addDays } from '../src/query';
import { projectRef, errorMessage, render, rescan, state, today, writeFailure } from './store';
import { logHtml } from './tasks';
import { quickBar } from './today';
import { esc } from './util';

const PAGE = 50;

/**
 * The Inbox: what you captured and have not decided about yet. Each card offers a few plain choices (file it, plan it,
 * put it off, keep it as a note, throw it away), and each choice is the same guarded edit made anywhere else. Nothing
 * is stored about the Inbox itself: it is simply the notes that do not say what they are (no `type:`) and the tasks
 * that have no decision on them. A file brought in from outside lands here, wherever it sits.
 */
export const inbox = {
  error: '',
  /** What was just done, in a few words, and (for a discard) how to take it back. */
  said: '' as string,
  undo: undefined as { title: string; trashPath: string } | undefined,
  /** The project and tags typed for each card, kept while the list redraws. */
  draft: new Map<string, { project: string; tags: string; type?: string }>(),
  /** How many cards are drawn (a big import is shown a page at a time). */
  shown: PAGE,
  /** A group of notes waiting for "Write to N notes", with what it would write. */
  confirm: undefined as { key: string; paths: string[]; type?: string; project?: string; items: TendPlanItem[] } | undefined,
};

const draftFor = (path: string): { project: string; tags: string; type?: string } => inbox.draft.get(path) ?? { project: '', tags: '' };
const stamp = (): string => new Date().toISOString().slice(0, 19).replace(/:/g, '-');

/** How many items are waiting, for the tab's badge. */
export function inboxCount(): number {
  return state.index ? inboxItems(state.index, today()).length : 0;
}

const when = (created: string | undefined): string => {
  const d = daysSince(created, today());
  return d === undefined ? '' : d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

/** The kinds a note can be said to be from the Inbox. `note` is the plain answer. */
const TYPES: [string, string][] = [
  ['note', 'Note'],
  ['person', 'Person'],
  ['meeting', 'Meeting'],
  ['topic', 'Topic'],
  ['task', 'Task'],
  ['journal', 'Journal'],
];

interface HintGroup {
  key: string;
  why: string;
  type?: string;
  project?: string;
  paths: string[];
}

/** Untended notes that share a folder hint, biggest first, so a whole import can be tended in a few clicks. */
function hintGroups(all: { kind: string; path: string }[], hints: Map<string, TendHint>): HintGroup[] {
  const by = new Map<string, HintGroup>();
  for (const it of all) {
    const h = it.kind === 'note' ? hints.get(it.path) : undefined;
    if (!h) continue;
    const dir = dirname(it.path);
    const key = `${h.type ?? ''}|${h.project ?? ''}|${dir}`;
    const g = by.get(key) ?? { key, why: dir ? `in ${dir}/` : 'at the top', type: h.type, project: h.project, paths: [] };
    g.paths.push(it.path);
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => b.paths.length - a.paths.length || a.key.localeCompare(b.key)).slice(0, 6);
}

/** What a tend of many notes shows on the readout: the first change in full, and a few more. */
function logOf(done: { path: string; line: number; before: string; after: string; written: boolean }[]): typeof state.log {
  const [first, ...rest] = done;
  return first ? { ...first, more: rest.slice(0, 7).map(({ path, line, before, after }) => ({ path, line, before, after })) } : undefined;
}

export function html(): string {
  const idx = state.index;
  if (!idx) return '';
  const all = inboxItems(idx, today());
  const items = all.slice(0, inbox.shown);
  const hints = tendHints(idx);
  const projects = listProjects(idx);
  const qb = quickBar('inbox-quick');
  const head =
    '<h2 class="title">Inbox</h2>' +
    `<p class="meta">${all.length ? `${all.length} thing${all.length === 1 ? '' : 's'} to decide about. Each choice changes only that note, and nothing moves.` : 'Everything you captured has been decided about.'}</p>` +
    qb.form +
    qb.below;
  const msg =
    (inbox.error ? `<div class="notice err small">${esc(inbox.error)}</div>` : '') +
    (inbox.said
      ? `<div class="notice small" role="status">${esc(inbox.said)}${inbox.undo ? ' <button class="btn small" data-inbox-undo>Undo</button>' : ''}</div>`
      : '') +
    logHtml();
  const groups = hintGroups(all, hints);
  const groupHtml = groups.length
    ? `<div class="notice small" data-inbox-groups><b>Looks like…</b> These notes sit where notes of a kind used to be kept. Nothing is changed until you say so.${groups
        .map((g, i) => {
          const c = inbox.confirm?.key === g.key ? inbox.confirm : undefined;
          return (
            `<div class="rv-ctl" style="margin-top:6px"><span>${g.paths.length} ${esc(g.why)} look${g.paths.length === 1 ? 's' : ''} like ${g.project && !g.type ? 'part of ' + esc(g.project) : 'a ' + esc(g.type ?? 'note')}</span>` +
            `<button class="btn small" data-inbox-group="${i}">Tend ${g.paths.length}…</button></div>` +
            (c
              ? `<div class="diff"><div class="cap">What would be written</div>${c.items
                  .map(
                    (it) =>
                      `<div class="muted">${esc(it.path)}</div><div class="add"><span class="sg">+</span><span>${esc(it.added > 1 ? `${it.added} lines: ${c.type ? `type: ${c.type}` : ''}${c.type && c.project ? ', ' : ''}${c.project ? `project: ${c.project}` : ''}` : it.after)}</span></div>`,
                  )
                  .join(
                    '',
                  )}${c.paths.length > c.items.length ? `<div class="muted">and ${c.paths.length - c.items.length} more, the same</div>` : ''}<div class="rv-ctl" style="margin-top:6px"><button class="btn small primary" data-inbox-group-go="${i}">Write to ${c.paths.length} note${c.paths.length === 1 ? '' : 's'}</button><button class="btn small" data-inbox-group-cancel>Cancel</button></div></div>`
              : '')
          );
        })
        .join('')}</div>`
    : '';
  const quick = (attr: string, id: string): string =>
    [
      ['Today', today()],
      ['Tomorrow', addDays(today(), 1)],
      ['Next week', addDays(today(), 7)],
    ]
      .map(([l, d]) => `<button class="btn small" ${attr}="${esc(id)}|${d}">${l}</button>`)
      .join('');
  const cards = items
    .map((it) => {
      const d = draftFor(it.path);
      const age = when(it.created);
      const key = esc(it.path);
      const plan =
        it.kind === 'task' && it.id
          ? `<div class="rv-move"><b>Do it</b>${quick('data-inbox-due', it.id)}<label class="rv-pick"><input class="inp" type="date" data-inbox-date="${esc(it.id)}" aria-label="Pick a date for ${esc(it.title)}"></label></div>`
          : '';
      return (
        `<div class="rv-card" data-inbox-card="${key}"><div class="rv-t"><button class="link" data-open="${key}">${esc(it.title)}</button> <span class="chip quiet">${it.kind === 'task' ? 'task' : 'note'}</span>${age ? ` <span class="muted small">${esc(age)}</span>` : ''}</div>` +
        (it.kind === 'note'
          ? `<div class="rv-ctl"><label class="muted small" for="inbox-type-${key}">It is a</label><select class="inp" id="inbox-type-${key}" data-inbox-type="${key}" aria-label="What ${esc(it.title)} is">${TYPES.map(([v, l]) => `<option value="${v}"${(d.type ?? hints.get(it.path)?.type ?? 'note') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>${hints.get(it.path)?.why ? `<span class="muted small">(looks like it: ${esc(hints.get(it.path)?.why ?? '')})</span>` : ''}</div>`
          : '') +
        `<div class="rv-ctl"><select class="inp" data-inbox-project="${key}" aria-label="Project for ${esc(it.title)}"><option value="">No project</option>${projects
          .map((p) => `<option value="${esc(projectRef(p).name)}"${d.project === projectRef(p).name ? ' selected' : ''}>${esc(p.title)}</option>`)
          .join('')}</select>` +
        `<input class="inp" data-inbox-tags="${key}" data-suggest="tags" autocomplete="off" placeholder="#tags" aria-label="Tags for ${esc(it.title)}" value="${esc(d.tags)}"><button class="btn small primary" data-inbox-file="${key}">File</button></div>` +
        plan +
        `<div class="rv-move"><b>Not now</b>${[
          ['Tomorrow', addDays(today(), 1)],
          ['Next week', addDays(today(), 7)],
        ]
          .map(([l, dd]) => `<button class="btn small" data-inbox-later="${key}|${dd}">${l}</button>`)
          .join('')}</div>` +
        `<div class="rv-ctl">${it.kind === 'note' ? `<button class="btn small" data-inbox-keep="${key}" title="Says it is an ordinary note (type: note). The file stays where it is.">Keep as a note</button>` : ''}<button class="btn small" data-inbox-discard="${key}" title="Move it to the trash. You can undo.">Discard</button></div></div>`
      );
    })
    .join('');
  return `<div class="frame" style="grid-template-columns:minmax(0,1fr)"><section class="main inbox">${head}${msg}${groupHtml}${all.length ? `<div class="rv-cards">${cards}</div>${all.length > items.length ? `<div class="rv-ctl" style="margin-top:10px"><button class="btn small" data-inbox-more>Show ${Math.min(PAGE, all.length - items.length)} more (${all.length - items.length} not shown)</button></div>` : ''}` : '<div class="empty">The Inbox is clear. A quick note, or a task with no project, shows up here until you decide what it is.</div>'}</section></div>`;
}

async function run(fn: () => Promise<unknown>, said: string): Promise<void> {
  inbox.error = '';
  inbox.said = '';
  inbox.undo = undefined;
  try {
    await fn();
    inbox.said = said;
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    inbox.error = friendly ?? `Could not save that change. ${errorMessage(e)}`;
  }
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  const { storage, index } = state;
  const get = (attr: string): string | undefined => (target.closest(`[${attr}]`) as HTMLElement | null)?.getAttribute(attr) ?? undefined;
  if (!storage || !index) return false;
  const file = get('data-inbox-file');
  if (file) {
    const d = draftFor(file);
    const title = index.notes.get(file)?.title ?? file;
    const tags = d.tags.split(/[\s,]+/).filter(Boolean);
    const isNote = !index.notes.get(file)?.fileTask;
    const type = isNote
      ? (d.type ??
        tendHints(
          index,
          [index.notes.get(file)].filter((n): n is NonNullable<typeof n> => !!n),
        ).get(file)?.type ??
        'note')
      : undefined;
    if (!isNote && !d.project && !tags.length) {
      inbox.error = 'Pick a project or type a tag first, or choose another button.';
      render();
      return true;
    }
    await run(
      async () => {
        state.log = await fileItem(storage, index, file, { project: d.project || undefined, tags, type });
      },
      `Filed “${title}”${d.project ? ` in ${listProjects(index).find((p) => projectRef(p).name === d.project)?.title ?? d.project}` : ''}.`,
    );
    inbox.draft.delete(file);
    return true;
  }
  const due = get('data-inbox-due');
  if (due !== undefined) {
    const [id, day] = due.split('|');
    const task = index.getTask(id ?? '');
    if (task)
      await run(
        async () => {
          state.log = await reschedule(storage, index, task, day || null);
        },
        `“${task.title}” is due ${day === today() ? 'today' : fmtDate(day as string)}.`,
      );
    return true;
  }
  const later = get('data-inbox-later');
  if (later !== undefined) {
    const [path, day] = later.split('|');
    const title = index.notes.get(path ?? '')?.title ?? path ?? '';
    await run(
      async () => {
        state.log = await deferItem(storage, index, path as string, day as string);
      },
      `“${title}” will come back to the Inbox on ${fmtDate(day as string)}.`,
    );
    return true;
  }
  const keep = get('data-inbox-keep');
  if (keep) {
    const title = index.notes.get(keep)?.title ?? keep;
    await run(async () => {
      state.log = await keepNote(storage, index, keep);
    }, `Kept “${title}” as a note. It stays where it is.`);
    return true;
  }
  if (target.closest('[data-inbox-more]')) {
    inbox.shown += PAGE;
    render();
    return true;
  }
  const groupAt = get('data-inbox-group');
  if (groupAt !== undefined) {
    const g = hintGroups(inboxItems(index, today()), tendHints(index))[Number(groupAt)];
    if (!g) return true;
    const opts = { type: g.type, project: g.project };
    try {
      const plan = await planTend(storage, index, g.paths, opts, 3);
      inbox.confirm = { key: g.key, paths: g.paths, type: g.type, project: g.project, items: plan.items };
      inbox.error = '';
    } catch (e) {
      inbox.error = `Could not read those notes. ${errorMessage(e)}`;
    }
    render();
    return true;
  }
  const go = get('data-inbox-group-go');
  if (go !== undefined) {
    const c = inbox.confirm;
    if (!c) return true;
    inbox.confirm = undefined;
    inbox.error = '';
    inbox.said = '';
    try {
      const r = await tendMany(storage, index, c.paths, { type: c.type, project: c.project });
      state.log = logOf(r.done);
      inbox.said = `Tended ${r.done.length} note${r.done.length === 1 ? '' : 's'}.${r.skipped.length ? ` ${r.skipped.length} changed on disk and were left alone. Check for changes, then try again.` : ''}`;
      if (r.skipped.length) await rescan();
    } catch (e) {
      inbox.error = `Could not save that change. ${errorMessage(e)}`;
    }
    render();
    return true;
  }
  if (target.closest('[data-inbox-group-cancel]')) {
    inbox.confirm = undefined;
    render();
    return true;
  }
  const discard = get('data-inbox-discard');
  if (discard) {
    const title = index.notes.get(discard)?.title ?? discard;
    inbox.error = '';
    try {
      const plan = planDelete(index, discard, stamp());
      const r = await deleteNote(storage, index, plan, { trash: true });
      state.log = undefined;
      inbox.said = `Moved “${title}” to the trash.`;
      inbox.undo = r.trashedTo ? { title, trashPath: r.trashedTo } : undefined;
    } catch (e) {
      const friendly = writeFailure(e);
      if (friendly) await rescan();
      inbox.said = '';
      inbox.error = friendly ?? `Could not discard that. ${errorMessage(e)}`;
    }
    render();
    return true;
  }
  if (target.closest('[data-inbox-undo]')) {
    const u = inbox.undo;
    if (u) {
      try {
        const item = (await listTrash(storage)).find((i) => i.trashPath === u.trashPath);
        if (item) await restoreNote(storage, index, item);
        inbox.said = `Put “${u.title}” back.`;
        inbox.undo = undefined;
      } catch (e) {
        inbox.error = `Could not put it back. ${errorMessage(e)}`;
      }
      render();
    }
    return true;
  }
  return false;
}

export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  const tags = t.dataset.inboxTags;
  if (tags) {
    inbox.draft.set(tags, { ...draftFor(tags), tags: t.value });
    return true;
  }
  return false;
}

export function change(e: Event): boolean {
  const t = e.target as HTMLSelectElement;
  const proj = t.dataset.inboxProject;
  if (proj) {
    inbox.draft.set(proj, { ...draftFor(proj), project: t.value });
    return true;
  }
  const typeFor = t.dataset.inboxType;
  if (typeFor) {
    inbox.draft.set(typeFor, { ...draftFor(typeFor), type: t.value });
    return true;
  }
  const date = t.dataset.inboxDate;
  if (date && t.value) {
    const { storage, index } = state;
    const task = index?.getTask(date);
    if (storage && index && task)
      void run(
        async () => {
          state.log = await reschedule(storage, index, task, t.value);
        },
        `“${task.title}” is due ${fmtDate(t.value)}.`,
      );
    return true;
  }
  return false;
}

/** Start with a clean slate each time the Inbox is opened. */
export function startInbox(): void {
  Object.assign(inbox, { error: '', said: '', undo: undefined, shown: PAGE, confirm: undefined });
}
