import { dirname } from '../src/index';
import { applyMove, cleanFolder, folderList, planMove, type MovePlan } from '../src/move';
import { flush, notes, openNote } from './notes';
import { openedRenamed } from './opened';
import { errorMessage, render, state } from './store';
import { esc } from './util';

/** A folder as people say it: `meetings/`, or the top level of the folder you opened. */
const where = (folder: string): string => (folder ? `${folder}/` : 'the top level');

/** The Move dialog: pick a folder, see exactly what will change, then move. Undo moves it back. */
export const mv = {
  path: undefined as string | undefined,
  query: '',
  plan: undefined as MovePlan | undefined,
  error: '',
  busy: false,
  /** The snackbar after a move: where it went, so it can be moved back. */
  done: undefined as undefined | { title: string; from: string; to: string },
  timer: 0,
};

/** Open the Move dialog for a note. With a folder (a note dropped on a folder in the tree) it goes straight to the preview. */
export async function openMove(path: string, folder?: string): Promise<void> {
  await flush();
  Object.assign(mv, { path, query: '', plan: undefined, error: '', busy: false });
  render();
  if (folder !== undefined) choose(folder);
  else document.getElementById('mv-dest')?.focus();
}

function close(): void {
  mv.path = undefined;
  mv.plan = undefined;
  render();
}

function choose(folder: string): void {
  const { index } = state;
  if (!index || !mv.path) return;
  try {
    mv.plan = planMove(index, mv.path, folder);
    mv.error = '';
  } catch (e) {
    mv.plan = undefined;
    mv.error = errorMessage(e);
  }
  render();
}

/** Most rows the picker draws; typing narrows it. */
const PICK_MAX = 400;

/** Every folder that matches what was typed, the top level first, with how many notes each holds. */
function allFolders(): { folder: string; notes: number }[] {
  const idx = state.index;
  if (!idx || !mv.path) return [];
  const q = mv.query.trim().toLowerCase();
  const list = [{ folder: '', notes: [...idx.notes.values()].filter((n) => !dirname(n.path)).length }, ...folderList(idx)];
  return list.filter((f) => !q || f.folder.toLowerCase().includes(q));
}

/** The folders a note can move to: all of them except the one it is in. */
function folders(): { folder: string; notes: number }[] {
  const here = mv.path ? dirname(mv.path) : '';
  return allFolders().filter((f) => f.folder !== here);
}

/** One picker row: indented by depth and named by its last part when nothing is typed (a tree), the whole path when narrowed. */
function pickRow(f: { folder: string; notes: number }, here: string, flat: boolean): string {
  const depth = f.folder ? f.folder.split('/').length - 1 : 0;
  const name = !f.folder ? '(top level)' : flat ? f.folder : (f.folder.split('/').pop() ?? f.folder);
  const count = `${f.notes} note${f.notes === 1 ? '' : 's'}`;
  const cur = f.folder === here;
  return (
    `<li><button class="mv-row${cur ? ' cur' : ''}" ${cur ? 'disabled aria-disabled="true"' : `data-mv-pick="${esc(f.folder)}"`} style="--d:${flat ? 0 : depth}" aria-label="${esc(f.folder || 'Top level')}, ${count}${cur ? ', where it is now' : ''}" title="${esc(f.folder || 'The top level of the folder')}">` +
    `<span class="mv-name">${esc(name)}</span><span class="mv-n">${cur ? 'it is here' : count}</span></button></li>`
  );
}

export function html(): string {
  let h = '';
  const idx = state.index;
  if (mv.path && idx) {
    const note = idx.notes.get(mv.path);
    const title = esc(note?.title ?? mv.path);
    const here = dirname(mv.path);
    let body = '';
    if (!mv.plan) {
      body += `<h2>Move “${title}”</h2><p class="muted small" style="margin:0 0 8px">It is in <span class="mono">${esc(where(here))}</span> now. Pick the folder to move it to, or type a new folder name.</p>`;
      const typed = mv.query.trim();
      let clean = '';
      try {
        clean = typed ? cleanFolder(typed) : '';
      } catch {
        clean = '';
      }
      const list = folders();
      const shown = allFolders().slice(0, PICK_MAX);
      body +=
        `<div class="fld"><label for="mv-dest">Move to folder</label><input id="mv-dest" class="inp" type="text" autocomplete="off" spellcheck="false" placeholder="projects/website-relaunch" value="${esc(mv.query)}"></div>` +
        `<ul class="plain mvlist">` +
        (clean && !list.some((f) => f.folder === clean) && clean !== dirname(mv.path)
          ? `<li><button class="mv-row mv-new" data-mv-pick="${esc(clean)}"><span class="mv-name">+ New folder “${esc(clean)}”</span><span class="mv-n">Created when you move</span></button></li>`
          : '') +
        shown.map((f) => pickRow(f, here, !!mv.query.trim())).join('') +
        '</ul>' +
        (allFolders().length > PICK_MAX
          ? `<p class="muted small" style="margin:0 0 8px">Showing the first ${PICK_MAX} folders. Type to narrow the list.</p>`
          : '') +
        (shown.length ? '' : '<p class="muted small" style="margin:0 0 8px">No folder matches. Press Enter to make it.</p>');
    } else {
      const p = mv.plan;
      const edits = [...p.outbound, ...p.inbound];
      const dest = dirname(p.to);
      const file = p.to.split('/').pop() ?? p.to;
      body +=
        `<h2>Move “${title}” to <span class="mono">${esc(where(dest))}</span></h2>` +
        `<dl class="mvfromto"><dt>From</dt><dd class="mono">${esc(where(here))}</dd><dt>To</dt><dd class="mono"><b>${esc(where(dest))}</b></dd></dl>` +
        `<p class="muted small" style="margin:0 0 8px">It is saved as <span class="mono" style="overflow-wrap:anywhere">${esc(p.to)}</span>${file === (mv.path.split('/').pop() ?? '') ? '. The file name does not change.' : '.'}</p>` +
        `<div class="grp">${edits.length ? `${p.inbound.length + p.outbound.length} link${p.inbound.length + p.outbound.length === 1 ? '' : 's'} will be updated so they still work` : 'Nothing else changes'}</div>` +
        (edits.length
          ? `<ul class="plain small mvedits">${edits
              .slice(0, 8)
              .map(
                (e) =>
                  `<li><div class="mono muted">${esc(e.path === p.from ? p.to : e.path)}:${e.line}</div><div class="diff"><div class="del"><span class="sg">−</span><span>${esc(e.before)}</span></div><div class="add"><span class="sg">+</span><span>${esc(e.after)}</span></div></div></li>`,
              )
              .join('')}${edits.length > 8 ? `<li class="muted">and ${edits.length - 8} more</li>` : ''}</ul>`
          : '<p class="muted small" style="margin:0">Links to this note keep working, and its tasks move with it.</p>') +
        p.warnings.map((w) => `<div class="notice small">${esc(w)}</div>`).join('') +
        `<div class="row-gap"><button class="btn primary" data-act="mv-go"${mv.busy ? ' disabled' : ''}>${mv.busy ? 'Moving…' : `Move to ${esc(where(dest))}`}</button><button class="btn" data-act="mv-back">Pick a different folder</button></div>`;
    }
    if (mv.error) body += `<div class="notice err small">${esc(mv.error)}</div>`;
    h += `<div class="modal-back" data-mv-backdrop><div class="modal" role="dialog" aria-modal="true" aria-label="Move note">${body}<button class="modal-x btn small" data-act="mv-close" aria-label="Close">Close</button></div></div>`;
  }
  if (mv.done) {
    h += `<div class="snack" role="status"><span>Moved “${esc(mv.done.title)}” to <span class="mono">${esc(mv.done.to)}</span></span><button class="btn small" data-act="mv-undo">Undo</button><button class="btn small" data-act="mv-dismiss" aria-label="Dismiss">×</button></div>`;
  }
  return h;
}

async function go(from: string, folder: string, title: string, undo: boolean): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index) return;
  mv.busy = true;
  mv.error = '';
  render();
  try {
    const plan = planMove(index, from, folder);
    const r = await applyMove(storage, index, plan, new Set(plan.inbound.map((e) => e.id)));
    openedRenamed(r.from, r.to);
    window.clearTimeout(mv.timer);
    mv.path = undefined;
    mv.plan = undefined;
    mv.busy = false;
    mv.done = undo ? undefined : { title, from: r.from, to: r.to };
    if (mv.done) mv.timer = window.setTimeout(() => ((mv.done = undefined), render()), 15000);
    if (notes.path === from || notes.path === undefined || undo) await openNote(r.to);
    else render();
  } catch (e) {
    mv.busy = false;
    mv.error = `Could not move it. ${errorMessage(e)}`;
    render();
  }
}

export async function click(target: HTMLElement): Promise<boolean> {
  const pick = target.closest<HTMLElement>('[data-mv-pick]');
  if (pick && mv.path) {
    choose(pick.dataset.mvPick ?? '');
    return true;
  }
  if (target.matches('[data-mv-backdrop]')) {
    close();
    return true;
  }
  const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
  switch (act) {
    case 'mv-close':
      close();
      return true;
    case 'mv-back':
      mv.plan = undefined;
      mv.error = '';
      render();
      document.getElementById('mv-dest')?.focus();
      return true;
    case 'mv-go':
      if (mv.path && mv.plan && !mv.busy) {
        const from = mv.path;
        const title = state.index?.notes.get(from)?.title ?? from;
        await go(from, dirname(mv.plan.to), title, false);
      }
      return true;
    case 'mv-undo':
      if (mv.done) {
        const { from, to, title } = mv.done;
        await go(to, dirname(from), title, true);
      }
      return true;
    case 'mv-dismiss':
      mv.done = undefined;
      render();
      return true;
  }
  return false;
}

export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id !== 'mv-dest') return false;
  mv.query = t.value;
  render(); // the page keeps the cursor in the box
  return true;
}

/** Enter in the folder box picks the top match, or the typed (new) folder. */
export function keydown(e: KeyboardEvent): boolean {
  if (!mv.path) return false;
  if (e.key === 'Escape') {
    close();
    return true;
  }
  if (e.key === 'Enter' && (e.target as HTMLElement).id === 'mv-dest') {
    e.preventDefault();
    const typed = mv.query.trim();
    let clean = '';
    try {
      clean = cleanFolder(typed);
    } catch (err) {
      mv.error = errorMessage(err);
      render();
      return true;
    }
    const exact = folders().find((f) => f.folder === clean);
    choose(exact ? exact.folder : typed ? clean : (folders()[0]?.folder ?? ''));
    return true;
  }
  return false;
}
