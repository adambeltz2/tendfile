import { applyFolderMove, planFolderMove, type FolderMovePlan } from '../src/folder-move';
import { dirname } from '../src/index';
import { flush, notes, openNote } from './notes';
import { renamedFolder } from './folder-tree';
import { openedRenamed } from './opened';
import { errorMessage, render, state } from './store';
import { esc, closestEl } from './util';

/** A folder as people say it: `meetings/`. */
const slash = (folder: string): string => `${folder}/`;

/** The Rename folder dialog: type a new name, see exactly what will change, then rename. Undo renames it back. */
export const fr = {
  path: undefined as string | undefined,
  name: '',
  plan: undefined as FolderMovePlan | undefined,
  error: '',
  busy: false,
  /** The folder is being moved into another folder (dragged in the tree) rather than renamed. */
  moving: false,
  /** The snackbar after a rename or move: both paths, so it can be put back. */
  done: undefined as undefined | { from: string; to: string; moved?: boolean },
  timer: 0,
  /** The small menu on a folder row (right-click or long press). */
  menu: undefined as undefined | { path: string; x: number; y: number },
};

const lastName = (path: string): string => path.split('/').pop() ?? path;

/** Open the dialog for a folder (right-click, F2 or the ⋯ in the tree). */
export async function openFolderRename(path: string): Promise<void> {
  await flush();
  Object.assign(fr, { path, name: lastName(path), plan: undefined, error: '', busy: false, moving: false });
  render();
  const box = document.getElementById('fr-name') as HTMLInputElement | null;
  box?.focus();
  box?.select();
}

/**
 * Open the dialog for moving a folder into another folder (`into` is empty for the top level), straight to the preview. The folder keeps its
 * name. When it cannot move there (into itself, or a folder or file of that name is already there) the dialog says why.
 */
export async function openFolderMove(from: string, into: string): Promise<void> {
  await flush();
  const to = into ? `${into}/${lastName(from)}` : lastName(from);
  Object.assign(fr, { path: from, name: lastName(from), plan: undefined, error: '', busy: false, moving: true });
  const idx = state.index;
  try {
    if (!idx) throw new Error('No folder is open.');
    if (dirname(from) === into) throw new Error('It is already there.');
    if (idx.allFolders().some((f) => f.toLowerCase() === to.toLowerCase())) throw new Error(`A folder called ${slash(to)} is already there.`);
    fr.plan = planFolderMove(idx, from, to);
  } catch (e) {
    fr.error = errorMessage(e);
  }
  render();
}

/** Right-click, or a long press on a phone, on a folder in the tree. Returns true if it opened the menu. */
export function contextMenu(e: MouseEvent): boolean {
  const row = closestEl<HTMLElement>(e.target, '#note-list [data-tree-folder]');
  const path = row?.dataset.treeFolder;
  if (!path || !state.index) return false;
  e.preventDefault();
  fr.menu = { path, x: e.clientX, y: e.clientY };
  render();
  document.querySelector<HTMLElement>('.ctx [role="menuitem"]')?.focus();
  return true;
}

function close(): void {
  fr.path = undefined;
  fr.plan = undefined;
  render();
}

/** The new path for a typed name, or the reason it cannot be used. The folder stays where it is: only its last name changes. */
function target(from: string, raw: string): string {
  const name = raw.trim();
  if (!name) throw new Error('Type a new name for the folder.');
  if (/[\\/]/.test(name)) throw new Error('A folder name cannot contain a slash. Rename changes only the last part of the name.');
  if (name === '.' || name === '..') throw new Error('That is not a folder name.');
  if (name.startsWith('.')) throw new Error('Folders that start with a dot are hidden from tendfile.');
  if (/[:?*"<>|]/.test(name)) throw new Error('A folder name cannot contain any of : ? * " < > |');
  if (name === lastName(from)) throw new Error('That is already its name.');
  const parent = dirname(from);
  const to = parent ? `${parent}/${name}` : name;
  // A name that differs only in capitals is the same folder on some systems, so it cannot be done safely in one step.
  if (name.toLowerCase() === lastName(from).toLowerCase()) throw new Error('Only the capital letters differ. Rename it to something else first, then to this.');
  const idx = state.index;
  if (idx?.allFolders().some((f) => f.toLowerCase() === to.toLowerCase())) throw new Error(`A folder called ${slash(to)} is already there.`);
  if (idx && [...idx.files].some((f) => f.toLowerCase() === to.toLowerCase())) throw new Error(`A file called ${to} is already there.`);
  return to;
}

function review(): void {
  const { index } = state;
  if (!index || !fr.path) return;
  try {
    fr.plan = planFolderMove(index, fr.path, target(fr.path, fr.name));
    fr.error = '';
  } catch (e) {
    fr.plan = undefined;
    fr.error = errorMessage(e);
  }
  render();
  if (!fr.plan) document.getElementById('fr-name')?.focus();
}

export function html(): string {
  let h = '';
  if (fr.menu) {
    const left = Math.max(8, Math.min(fr.menu.x, window.innerWidth - 262));
    const top = Math.max(8, Math.min(fr.menu.y, window.innerHeight - 100));
    h += `<div class="menu-back" data-fr-menu-back><div class="ctx" role="menu" aria-label="Folder actions" style="left:${left}px;top:${top}px"><div class="ctx-t">${esc(slash(fr.menu.path))}</div><button role="menuitem" data-fr-menu="rename"><span>Rename…</span><span class="k">F2</span></button></div></div>`;
  }
  if (fr.path && state.index) {
    let body = '';
    if (!fr.plan && fr.moving) {
      body += `<h2>Move the folder “${esc(lastName(fr.path))}”</h2><p class="muted small" style="margin:0 0 8px">It cannot move there.</p>`;
    } else if (!fr.plan) {
      const n = [...state.index.files].filter((f) => f.startsWith(`${fr.path}/`)).length;
      body +=
        `<h2>Rename the folder “${esc(lastName(fr.path))}”</h2>` +
        `<p class="muted small" style="margin:0 0 8px"><span class="mono">${esc(slash(fr.path))}</span> holds ${n} file${n === 1 ? '' : 's'}. Only its name changes: it stays inside <span class="mono">${esc(dirname(fr.path) ? slash(dirname(fr.path)) : 'the top level')}</span>.</p>` +
        `<form data-fr-form><div class="fld"><label for="fr-name">New name</label><input id="fr-name" class="inp" type="text" autocomplete="off" spellcheck="true" value="${esc(fr.name)}"></div>` +
        `<div class="row-gap"><button type="submit" class="btn primary" data-act="fr-review">Review</button><button type="button" class="btn" data-act="fr-close">Cancel</button></div></form>`;
    } else {
      const p = fr.plan;
      const to = (path: string): string => (path.startsWith(`${p.from}/`) ? `${p.to}${path.slice(p.from.length)}` : path);
      const edits = p.edits;
      body +=
        (fr.moving
          ? `<h2>Move the folder “${esc(lastName(p.from))}” into <span class="mono">${esc(dirname(p.to) ? slash(dirname(p.to)) : 'the top level')}</span></h2>`
          : `<h2>Rename “${esc(lastName(p.from))}” to “${esc(lastName(p.to))}”</h2>`) +
        `<dl class="mvfromto"><dt>From</dt><dd class="mono">${esc(slash(p.from))}</dd><dt>To</dt><dd class="mono"><b>${esc(slash(p.to))}</b></dd></dl>` +
        `<p class="muted small" style="margin:0 0 8px">${p.files.length} file${p.files.length === 1 ? '' : 's'} and ${p.folders.length} folder${p.folders.length === 1 ? '' : 's'} (empty ones too) move with it. Nothing inside them changes except links that would stop working.</p>` +
        `<div class="grp">${edits.length ? `${edits.length} link line${edits.length === 1 ? '' : 's'} will be updated so they still work${p.outsideNotes ? `, in ${p.outsideNotes} other note${p.outsideNotes === 1 ? '' : 's'}` : ''}` : 'No links need updating'}</div>` +
        (edits.length
          ? `<ul class="plain small mvedits">${edits
              .slice(0, 8)
              .map(
                (e) =>
                  `<li><div class="mono muted">${esc(to(e.path))}:${e.line}</div><div class="diff"><div class="del"><span class="sg">−</span><span>${esc(e.before)}</span></div><div class="add"><span class="sg">+</span><span>${esc(e.after)}</span></div></div></li>`,
              )
              .join('')}${edits.length > 8 ? `<li class="muted">and ${edits.length - 8} more</li>` : ''}</ul>`
          : '') +
        p.warnings.map((w) => `<div class="notice small">${esc(w)}</div>`).join('') +
        `<div class="row-gap"><button class="btn primary" data-act="fr-go"${fr.busy ? ' disabled' : ''}>${fr.busy ? (fr.moving ? 'Moving…' : 'Renaming…') : fr.moving ? 'Move folder' : 'Rename folder'}</button>${fr.moving ? '<button class="btn" data-act="fr-close">Cancel</button>' : '<button class="btn" data-act="fr-back">Change the name</button>'}</div>`;
    }
    if (fr.error) body += `<div class="notice err small" role="alert">${esc(fr.error)}</div>`;
    h += `<div class="modal-back" data-fr-backdrop><div class="modal" role="dialog" aria-modal="true" aria-label="${fr.moving ? 'Move folder' : 'Rename folder'}">${body}<button class="modal-x btn small" data-act="fr-close" aria-label="Close">Close</button></div></div>`;
  }
  if (fr.done) {
    h += `<div class="snack" role="status"><span>${fr.done.moved ? 'Moved' : 'Renamed'} <span class="mono">${esc(slash(fr.done.from))}</span> to <span class="mono">${esc(slash(fr.done.to))}</span></span><button class="btn small" data-act="fr-undo">Undo</button><button class="btn small" data-act="fr-dismiss" aria-label="Dismiss">×</button></div>`;
  }
  return h;
}

async function go(from: string, to: string, undo: boolean): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index) return;
  fr.busy = true;
  fr.error = '';
  render();
  try {
    const open = notes.path;
    await applyFolderMove(storage, index, planFolderMove(index, from, to));
    openedRenamed(from, to);
    window.clearTimeout(fr.timer);
    fr.path = undefined;
    fr.plan = undefined;
    fr.busy = false;
    fr.done = undo ? undefined : { from, to, moved: fr.moving };
    if (fr.done) fr.timer = window.setTimeout(() => ((fr.done = undefined), render()), 15000);
    renamedFolder(from, to);
    // A note that was open in the folder is open at its new path.
    if (open && open.startsWith(`${from}/`)) await openNote(`${to}${open.slice(from.length)}`);
    else render();
  } catch (e) {
    fr.busy = false;
    fr.error = `Could not rename it. ${errorMessage(e)}`;
    render();
  }
}

export async function click(target: HTMLElement): Promise<boolean> {
  if (target.closest('[data-fr-menu="rename"]') && fr.menu) {
    const path = fr.menu.path;
    fr.menu = undefined;
    await openFolderRename(path);
    return true;
  }
  if (target.matches('[data-fr-menu-back]')) {
    fr.menu = undefined;
    render();
    return true;
  }
  if (target.matches('[data-fr-backdrop]')) {
    close();
    return true;
  }
  const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
  switch (act) {
    case 'fr-close':
      close();
      return true;
    case 'fr-review':
      return true; // the form's submit does it
    case 'fr-back':
      fr.plan = undefined;
      fr.error = '';
      render();
      document.getElementById('fr-name')?.focus();
      return true;
    case 'fr-go':
      if (fr.path && fr.plan && !fr.busy) await go(fr.path, fr.plan.to, false);
      return true;
    case 'fr-undo':
      if (fr.done) {
        const { from, to } = fr.done;
        await go(to, from, true);
      }
      return true;
    case 'fr-dismiss':
      fr.done = undefined;
      render();
      return true;
  }
  return false;
}

/** Typing keeps the name; the preview is worked out only when asked for. */
export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id !== 'fr-name') return false;
  fr.name = t.value;
  if (fr.error) {
    fr.error = '';
    document.querySelector('.modal [role="alert"]')?.remove();
  }
  return true;
}

/** Submitting the name box shows the preview. */
export function submit(form: HTMLFormElement): boolean {
  if (!form.matches('[data-fr-form]')) return false;
  review();
  return true;
}

export function keydown(e: KeyboardEvent): boolean {
  if (fr.menu) {
    if (e.key === 'Escape') {
      fr.menu = undefined;
      render();
      return true;
    }
    return false;
  }
  if (!fr.path) return false;
  if (e.key === 'Escape') {
    close();
    return true;
  }
  return false;
}
