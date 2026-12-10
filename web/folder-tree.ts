import { allFolderPaths, ancestorsOf, buildTree, visibleRows, type TreeFolder, type TreeRow } from '../src/folder-tree';
import { isUntended } from '../src/note-kind';
import { kindIcon } from './kind-icon';
import { notes } from './notes-state';
import { state } from './store';
import { esc } from './util';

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
export const hooks = { list: (): string => '' };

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

const rowKey = (r: TreeRow): string => (r.kind === 'folder' ? `f:${r.folder.path}` : `n:${r.note.path}`);

function rowHtml(r: TreeRow, tab: string): string {
  const lv = `style="--lv:${r.level}"`;
  if (r.kind === 'folder') {
    const f = r.folder;
    return (
      `<div class="nrow tfolder${f.count ? '' : ' tbare'}" role="treeitem" aria-level="${r.level}" aria-expanded="${r.open}" data-tree-folder="${esc(f.path)}" data-tree-row="${esc(rowKey(r))}" tabindex="${tab === rowKey(r) ? 0 : -1}" ${lv}>` +
      `${CHEVRON}${FOLDER}<span class="tname">${esc(f.name)}</span><span class="tcount">${f.count}</span></div>`
    );
  }
  const n = r.note;
  const un = isUntended(n);
  return (
    `<div class="item note-item nrow tnote${un ? ' untended' : ''}" role="treeitem" aria-level="${r.level}" data-note="${esc(n.path)}" data-tree-row="${esc(rowKey(r))}" aria-current="${n.path === notes.path}" tabindex="${tab === rowKey(r) ? 0 : -1}" title="${esc(n.title)}"${un ? ' aria-description="Untended: it does not say what it is"' : ''} ${lv}>` +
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
  let h = pill ? `<div class="tree-tools">${pill}</div>` : '';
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

export function toggleUntended(): void {
  treeState.untendedOnly = !treeState.untendedOnly;
  treeState.focus = '';
  redraw();
}

/** A click on a folder row or the Untended pill. Returns true when it handled it. */
export function treeClick(target: HTMLElement): boolean {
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

/**
 * Arrow keys in the tree: Up and Down move, Right opens a folder (or steps into it), Left closes it (or steps out to it),
 * Home and End go to the ends, Enter or Space opens a note or toggles a folder. Returns true when the key was used.
 */
export function treeKeydown(e: KeyboardEvent): boolean {
  const row = (e.target as HTMLElement).closest<HTMLElement>('#note-list [role="treeitem"]');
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
