import { allFolderPaths, ancestorsOf, buildTree, visibleRows, type TreeFolder, type TreeRow } from '../src/folder-tree';
import { makeFolder } from '../src/folders';
import { dirname } from '../src/index';
import { isUntended } from '../src/note-kind';
import { kindIcon } from './kind-icon';
import { notes } from './notes-state';
import { errorMessage, state } from './store';
import { esc, closestEl } from './util';

/**
 * The folder tree in the Notes list: folders and notes in one tree, read from the folder. It is a view of where files sit,
 * so it writes nothing. Which folders are open is remembered in this browser, a small vault starts fully open, and the
 * open note's folders open themselves.
 */
const KEY = 'plainfile.treeopen';
/** A vault up to this many notes starts with every folder open; a bigger one starts closed. */
const OPEN_ALL_UP_TO = 300;
/** Rows shown per page. */
export const TREE_PAGE = 300;

/** Set by the Notes screen: draws the whole list again (the tree is part of it). */
export const hooks = {
  list: (): string => '',
  /** Set by the app: opens the Move dialog for a note, straight to the preview when a folder is given. */
  move: (_path: string, _folder?: string): void => {},
  /** Set by the app: opens the Rename folder dialog for a folder. */
  rename: (_folder: string): void => {},
  /** Set by the app: opens the Move dialog for several notes, straight to the preview when a folder is given. */
  moveMany: (_paths: string[], _folder?: string): void => {},
  /** Set by the app: opens the folder move preview for a folder dropped into another folder (empty: the top level). */
  moveFolder: (_from: string, _into: string): void => {},
};

export const treeState = {
  /** The open folders, or undefined while the person has not opened or closed one yet (then the default applies). */
  open: load(),
  /** Show only untended notes, and the folders that hold them. */
  untendedOnly: false,
  /** The open note the tree last opened the folders of, so closing one of them is not undone at the next redraw. */
  revealed: '',
  /** The row that takes the Tab key, and the one to put focus back on after a redraw. */
  focus: '',
  refocus: false,
  /** The New folder box is open, with what it says about the last try. */
  creating: false,
  newError: '',
  /** What the last New folder did, shown until the next action. */
  said: '',
  /** The notes being dragged (one, or all the picked ones), so a folder can tell a drop is for it. */
  dragging: [] as string[],
  /** The folder being dragged. */
  draggingFolder: '',
  /** The notes picked with Ctrl/Cmd+click (or x), to move together. */
  picked: new Set<string>(),
};

function load(): Set<string> | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;
    return Array.isArray(v) ? new Set(v.filter((x): x is string => typeof x === 'string')) : undefined;
  } catch {
    return undefined;
  }
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...(treeState.open ?? [])]));
  } catch {
    /* the open folders are just not remembered */
  }
}

let memo: { version: number; index: unknown; root: TreeFolder } | undefined;
function tree(): TreeFolder | undefined {
  const idx = state.index;
  if (!idx) return undefined;
  if (!memo || memo.index !== idx || memo.version !== idx.version) memo = { version: idx.version, index: idx, root: buildTree(idx) };
  return memo.root;
}

const SVG =
  'viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const CHEVRON = `<svg class="tchev" ${SVG.replace('width="14" height="14"', 'width="12" height="12"')}><path d="M6 4l4 4-4 4"/></svg>`;
const FOLDER = `<svg class="tfold" ${SVG}><path d="M2 4.5h4l1.5 1.5H14v6.5H2z"/></svg>`;

/** What the New folder box starts with: the folder the cursor is on, so a folder made there is inside it. */
let newDraft = '';

const rowKey = (r: TreeRow): string => (r.kind === 'folder' ? `f:${r.folder.path}` : `n:${r.note.path}`);

function rowHtml(r: TreeRow, tab: string): string {
  const lv = `style="--lv:${r.level}"`;
  if (r.kind === 'folder') {
    const f = r.folder;
    // An open folder with nothing in it says so, so the notes below it are not taken for its contents.
    const hint = r.open && !f.folders.length && !f.notes.length ? `<div class="trow-empty" aria-hidden="true" style="--lv:${r.level + 1}">Empty</div>` : '';
    return (
      `<div class="nrow tfolder${f.count ? '' : ' tbare'}" draggable="true" role="treeitem" aria-level="${r.level}" aria-expanded="${r.open}" data-tree-folder="${esc(f.path)}" data-tree-row="${esc(rowKey(r))}" tabindex="${tab === rowKey(r) ? 0 : -1}" ${lv}>` +
      `${CHEVRON}${FOLDER}<span class="tname">${esc(f.name)}</span><span class="tcount">${f.count}</span></div>${hint}`
    );
  }
  const n = r.note;
  const un = isUntended(n);
  return (
    `<div class="item note-item nrow tnote${un ? ' untended' : ''}${treeState.picked.has(n.path) ? ' picked' : ''}" draggable="true" aria-selected="${treeState.picked.has(n.path)}" role="treeitem" aria-level="${r.level}" data-note="${esc(n.path)}" data-tree-row="${esc(rowKey(r))}" aria-current="${n.path === notes.path}" tabindex="${tab === rowKey(r) ? 0 : -1}" title="${esc(n.title)}"${un ? ' aria-description="Untended: it does not say what it is"' : ''} ${lv}>` +
    `<span class="note-title">${kindIcon(n)}${esc(n.title)}</span></div>`
  );
}

/** The tree for the Notes list, with the Untended filter above it. Empty when there is no folder open. */
export function treeHtml(): string {
  const root = tree();
  if (!root) return '';
  if (!treeState.open) treeState.open = new Set(root.count <= OPEN_ALL_UP_TO ? allFolderPaths(root) : []);
  // Open the folders above the open note, once for each note, so a note opened from elsewhere is found in the tree.
  if (notes.path && notes.path !== treeState.revealed) {
    treeState.revealed = notes.path;
    let added = false;
    for (const a of ancestorsOf(notes.path)) if (!treeState.open.has(a)) (treeState.open.add(a), (added = true));
    if (added) save();
  }
  // A picked note that is gone (moved, renamed, deleted) is no longer picked.
  for (const p of treeState.picked) if (!state.index?.notes.has(p)) treeState.picked.delete(p);
  const rows = visibleRows(root, treeState.open, treeState.untendedOnly);
  const limit = notes.listPages * TREE_PAGE;
  const shown = rows.slice(0, limit);
  const keys = shown.map(rowKey);
  const current = notes.path ? `n:${notes.path}` : '';
  const tab = keys.includes(treeState.focus) ? treeState.focus : keys.includes(current) ? current : (keys[0] ?? '');
  const pill =
    root.untended || treeState.untendedOnly
      ? `<button class="btn small tree-untended" data-tree-untended aria-pressed="${treeState.untendedOnly}" title="Show only the notes that do not say what they are (no type). Open the Inbox to tend them.">Untended <span class="n">${root.untended}</span></button>`
      : '';
  const newBtn = `<button class="btn small" data-tree-new title="Make a folder. Nothing is written inside it.">New folder</button>`;
  const form = treeState.creating
    ? `<form class="tree-new row-gap" data-tree-new-form><label class="sr" for="tree-new-name">New folder name</label><input id="tree-new-name" class="inp" type="text" autocomplete="off" spellcheck="false" placeholder="projects/website-relaunch" value="${esc(newDraft)}"><button type="submit" class="btn small primary">Create</button><button type="button" class="btn small" data-tree-new-cancel>Cancel</button></form>`
    : '';
  const picked = treeState.picked.size
    ? `<div class="tree-picked row-gap" role="status"><span><b>${treeState.picked.size}</b> picked</span><button class="btn small primary" data-tree-move-picked>Move…</button><button class="btn small" data-tree-clear-picked>Clear</button></div>`
    : '';
  let h = `<div class="tree-tools">${newBtn}${pill}</div>${form}${picked}`;
  if (treeState.newError) h += `<div class="notice err small" role="alert">${esc(treeState.newError)}</div>`;
  if (treeState.said) h += `<p class="muted small tree-said" role="status">${esc(treeState.said)}</p>`;
  h += shown.length
    ? `<div class="tree" role="tree" aria-label="Folders and notes">${shown.map((r) => rowHtml(r, tab)).join('')}</div>`
    : `<p class="muted small">${treeState.untendedOnly ? 'Every note says what it is.' : 'No notes yet.'}</p>`;
  if (rows.length > limit)
    h += `<p class="muted small" style="margin:10px 0 4px">Showing ${limit} of ${rows.length} rows. Close folders to see less.</p><button class="btn small" data-act="notes-more">Show ${Math.min(TREE_PAGE, rows.length - limit)} more</button>`;
  return h;
}

/** Redraw the list (after opening or closing a folder), and keep the keyboard where it was. */
function redraw(): void {
  const list = document.getElementById('note-list');
  if (!list) return;
  const scroll = list.scrollTop;
  list.innerHTML = hooks.list();
  list.scrollTop = scroll;
  if (treeState.refocus) {
    treeState.refocus = false;
    list.querySelector<HTMLElement>(`[data-tree-row="${CSS.escape(treeState.focus)}"]`)?.focus();
  }
}

/** Open or close a folder, and remember it. */
export function toggleFolder(path: string, want?: boolean): void {
  const root = tree();
  if (!root) return;
  if (!treeState.open) treeState.open = new Set(root.count <= OPEN_ALL_UP_TO ? allFolderPaths(root) : []);
  const open = want ?? !treeState.open.has(path);
  if (open) treeState.open.add(path);
  else treeState.open.delete(path);
  save();
  treeState.focus = `f:${path}`;
  treeState.refocus = true;
  redraw();
}

/** A folder was renamed: its open folders (and the one the keyboard is on) carry the new name, so the tree looks the same. */
export function renamedFolder(from: string, to: string): void {
  const remap = (p: string): string => (p === from ? to : p.startsWith(`${from}/`) ? `${to}${p.slice(from.length)}` : p);
  if (treeState.open) {
    treeState.open = new Set([...treeState.open].map(remap));
    save();
  }
  if (treeState.focus.startsWith('f:')) treeState.focus = `f:${remap(treeState.focus.slice(2))}`;
  else if (treeState.focus.startsWith('n:')) treeState.focus = `n:${remap(treeState.focus.slice(2))}`;
  treeState.revealed = remap(treeState.revealed);
}

export function toggleUntended(): void {
  treeState.untendedOnly = !treeState.untendedOnly;
  treeState.focus = '';
  redraw();
}

/** A click on a folder row or the Untended pill. Returns true when it handled it. */
export function treeClick(target: HTMLElement): boolean {
  if (target.closest('[data-tree-new]')) {
    treeState.creating = true;
    treeState.newError = '';
    treeState.said = '';
    newDraft = treeState.focus.startsWith('f:') ? `${treeState.focus.slice(2)}/` : '';
    redraw();
    const box = document.getElementById('tree-new-name') as HTMLInputElement | null;
    box?.focus();
    box?.setSelectionRange(box.value.length, box.value.length);
    return true;
  }
  if (target.closest('[data-tree-new-cancel]')) {
    treeState.creating = false;
    treeState.newError = '';
    redraw();
    return true;
  }
  if (target.closest('[data-tree-move-picked]')) {
    hooks.moveMany([...treeState.picked]);
    return true;
  }
  if (target.closest('[data-tree-clear-picked]')) {
    treeState.picked.clear();
    redraw();
    return true;
  }
  if (target.closest('[data-tree-untended]')) {
    toggleUntended();
    return true;
  }
  const f = target.closest<HTMLElement>('[data-tree-folder]');
  if (f) {
    toggleFolder(f.dataset.treeFolder ?? '');
    return true;
  }
  return false;
}

/** Pick a note, or let it go, to move it together with the others picked. */
function togglePick(path: string): void {
  if (!treeState.picked.delete(path)) treeState.picked.add(path);
  treeState.focus = `n:${path}`;
  treeState.refocus = true;
  redraw();
}

/** Ctrl or Cmd+click on a note in the tree picks it instead of opening it. Returns true when it was one. */
export function treePick(e: MouseEvent): boolean {
  if (!e.ctrlKey && !e.metaKey) return false;
  const path = closestEl<HTMLElement>(e.target, '#note-list .tnote')?.dataset.note;
  if (!path) return false;
  e.preventDefault();
  togglePick(path);
  return true;
}

/**
 * Arrow keys in the tree: Up and Down move, Right opens a folder (or steps into it), Left closes it (or steps out to it),
 * Home and End go to the ends, Enter or Space opens a note or toggles a folder. Returns true when the key was used.
 */
export function treeKeydown(e: KeyboardEvent): boolean {
  if ((e.target as HTMLElement).id === 'tree-new-name') {
    if (e.key === 'Escape') {
      e.preventDefault();
      treeState.creating = false;
      treeState.newError = '';
      redraw();
      return true;
    }
    return false; // Enter submits the form
  }
  const row = closestEl<HTMLElement>(e.target, '#note-list [role="treeitem"]');
  if (!row || e.ctrlKey || e.metaKey || e.altKey) return false;
  const rows = [...document.querySelectorAll<HTMLElement>('#note-list [role="treeitem"]')];
  const i = rows.indexOf(row);
  const go = (to: HTMLElement | undefined): boolean => {
    if (!to) return true;
    treeState.focus = to.dataset.treeRow ?? '';
    rows.forEach((r) => (r.tabIndex = r === to ? 0 : -1));
    to.focus();
    return true;
  };
  const folder = row.dataset.treeFolder;
  const isOpen = row.getAttribute('aria-expanded') === 'true';
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      return go(rows[i + 1]);
    case 'ArrowUp':
      e.preventDefault();
      return go(rows[i - 1]);
    case 'Home':
      e.preventDefault();
      return go(rows[0]);
    case 'End':
      e.preventDefault();
      return go(rows[rows.length - 1]);
    case 'ArrowRight':
      if (folder === undefined) return true;
      e.preventDefault();
      if (!isOpen) toggleFolder(folder, true);
      else if (rows[i + 1] && Number(rows[i + 1]!.getAttribute('aria-level')) > Number(row.getAttribute('aria-level'))) go(rows[i + 1]);
      return true;
    case 'ArrowLeft': {
      e.preventDefault();
      if (folder !== undefined && isOpen) {
        toggleFolder(folder, false);
        return true;
      }
      const level = Number(row.getAttribute('aria-level'));
      for (let k = i - 1; k >= 0; k--) if (Number(rows[k]!.getAttribute('aria-level')) < level) return go(rows[k]);
      return true;
    }
    case 'F2':
      if (folder === undefined) return false;
      e.preventDefault();
      hooks.rename(folder);
      return true;
    case 'm':
      if (folder !== undefined || e.shiftKey || !row.dataset.note) return false;
      e.preventDefault();
      if (treeState.picked.size > 1 || (treeState.picked.size === 1 && !treeState.picked.has(row.dataset.note)))
        hooks.moveMany([...new Set([...treeState.picked, row.dataset.note])]);
      else hooks.move(row.dataset.note);
      return true;
    case 'x':
      if (folder !== undefined || e.shiftKey || !row.dataset.note) return false;
      e.preventDefault();
      togglePick(row.dataset.note);
      return true;
    case 'Enter':
    case ' ':
      e.preventDefault();
      if (folder !== undefined) toggleFolder(folder);
      else row.click();
      return true;
    default:
      return false;
  }
}

/** Make the folder named in the New folder box, open it in the tree, and say what was (and was not) written. */
export async function createFolder(): Promise<void> {
  const { storage, index } = state;
  const box = document.getElementById('tree-new-name') as HTMLInputElement | null;
  if (!storage || !index || !box) return;
  newDraft = box.value;
  try {
    const r = await makeFolder(storage, index, box.value);
    if (!treeState.open) treeState.open = new Set(allFolderPaths(buildTree(index)));
    for (const a of ancestorsOf(`${r.path}/x`)) treeState.open.add(a);
    save();
    treeState.creating = false;
    treeState.newError = '';
    treeState.said = r.created ? `Made the folder ${r.path}/. Nothing was written inside it.` : `${r.path}/ is already there.`;
    treeState.focus = `f:${r.path}`;
    treeState.refocus = true;
  } catch (e) {
    treeState.newError = errorMessage(e);
  }
  redraw();
  if (treeState.newError) document.getElementById('tree-new-name')?.focus();
}

/* ---------- dragging notes and folders onto a folder ---------- */

export function treeDragStart(e: DragEvent): void {
  if (!e.dataTransfer) return;
  const note = closestEl<HTMLElement>(e.target, '#note-list .tnote')?.dataset.note;
  const folder = closestEl<HTMLElement>(e.target, '#note-list .tfolder')?.dataset.treeFolder;
  if (note) {
    // A picked note takes the others picked along; an unpicked one goes alone.
    treeState.dragging = treeState.picked.has(note) ? [...treeState.picked] : [note];
    treeState.draggingFolder = '';
    e.dataTransfer.setData('text/plain', `tree:${note}`);
  } else if (folder) {
    treeState.dragging = [];
    treeState.draggingFolder = folder;
    e.dataTransfer.setData('text/plain', `tree-folder:${folder}`);
  } else return;
  e.dataTransfer.effectAllowed = 'move';
  // The Top level target is added after the drag has started (drawing it cannot cancel the drag) and at the end of the tree, so no row moves from under the pointer.
  window.setTimeout(() => {
    const tree = document.querySelector('#note-list .tree');
    if (!tree || tree.querySelector('.ttop') || (!treeState.dragging.length && !treeState.draggingFolder)) return;
    tree.insertAdjacentHTML(
      'beforeend',
      `<div class="nrow tfolder ttop" data-tree-folder="" data-tree-top>${FOLDER}<span class="tname">Top level</span></div>`,
    );
  }, 0);
}

const clearOver = (): void => document.querySelectorAll('#note-list .tfolder.over').forEach((c) => c.classList.remove('over'));

/** Whether what is being dragged can go into `folder` (empty: the top level). */
function fits(folder: string): boolean {
  const from = treeState.draggingFolder;
  if (from) return folder !== dirname(from) && folder !== from && !`${folder}/`.startsWith(`${from}/`);
  return treeState.dragging.some((p) => dirname(p) !== folder);
}

export function treeDragOver(e: DragEvent): void {
  if (!treeState.dragging.length && !treeState.draggingFolder) return;
  const f = closestEl<HTMLElement>(e.target, '#note-list [data-tree-folder]');
  if (!f || !fits(f.dataset.treeFolder ?? '')) return;
  e.preventDefault();
  clearOver();
  f.classList.add('over');
}

export function treeDragEnd(): void {
  treeState.dragging = [];
  treeState.draggingFolder = '';
  clearOver();
  document.querySelector('#note-list .ttop')?.remove();
}

/** A drop only opens the Move preview. Nothing moves until it is confirmed there. */
export function treeDrop(e: DragEvent): void {
  const paths = treeState.dragging;
  const from = treeState.draggingFolder;
  const f = closestEl<HTMLElement>(e.target, '#note-list [data-tree-folder]')?.dataset.treeFolder;
  const ok = f !== undefined && fits(f);
  treeDragEnd();
  if (!ok || f === undefined) return;
  e.preventDefault();
  if (from) hooks.moveFolder(from, f);
  else if (paths.length > 1) hooks.moveMany(paths, f);
  else if (paths[0]) hooks.move(paths[0], f);
}
