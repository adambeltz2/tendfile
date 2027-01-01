import { frontmatterText } from '../src/frontmatter';
import { duplicateNote } from '../src/move';
import { copyFormatted, printDocument } from './export';
import { MOD } from './keys';
import { loadScreen, screens } from './lazy-screens';
import * as move from './move';
import { applyProperty, flush, notes, openNote } from './notes';
import { click as notesClick } from './notes-click';
import { setStatus as setNoteStatus } from './notes-state';
import { makeOwn } from './today';
import * as rename from './rename';
import * as templateSave from './template-save';
import { errorMessage, render, state } from './store';
import { esc, closestEl } from './util';

/**
 * The actions on a note, in one place: the ⋯ menu in the note's header, the menu on a right-click or
 * long-press in the note list, and the command palette all run them from here.
 */
export type NoteAction =
  | 'copyrich'
  | 'image'
  | 'print'
  | 'open'
  | 'xray'
  | 'find'
  | 'foldall'
  | 'unfoldall'
  | 'fold1'
  | 'fold2'
  | 'fold3'
  | 'explore'
  | 'history'
  | 'move'
  | 'rename'
  | 'savetemplate'
  | 'duplicate'
  | 'pin'
  | 'copylink'
  | 'frontmatter'
  | 'maketask'
  | 'textwidth'
  | 'delete';

export const KEYS: Partial<Record<NoteAction, string>> = {
  xray: `${MOD}Shift+X`,
  find: `${MOD}F`,
  foldall: `${MOD}Alt+[`,
  unfoldall: `${MOD}Alt+]`,
  explore: `${MOD}Shift+E`,
  move: `${MOD}Shift+M`,
  rename: 'F2',
};

export const menu = {
  open: undefined as
    undefined | { path: string; inNote: boolean; x: number; y: number; /** A right-click on a checkbox line in the editor: its line number. */ line?: number },
};

export function isPinned(path: string): boolean {
  const v = state.index?.notes.get(path)?.frontmatter.pinned;
  return v === true || String(v).toLowerCase() === 'true';
}

function hasFrontmatter(path: string): boolean {
  const text = path === notes.path ? notes.handle?.getText() : undefined;
  if (text !== undefined) return frontmatterText(text) !== null;
  const n = state.index?.notes.get(path);
  return !!n && Object.keys(n.frontmatter).length > 0;
}

interface Item {
  action: NoteAction;
  label: string;
}

const WIDTH_KEY = 'plainfile:textwidth';

/** Whether text runs the full width of the editor (the default; a reading width, where lines stop at about 100 characters, is the choice). Tables are always full width. */
export function textWidthFull(): boolean {
  try {
    return localStorage.getItem(WIDTH_KEY) !== 'reading';
  } catch {
    return true;
  }
}

export function applyTextWidth(): void {
  document.documentElement.toggleAttribute('data-textwide', textWidthFull());
}

export function itemsFor(path: string, inNote: boolean, line?: number): (Item | '-')[] {
  const items: (Item | '-')[] = [];
  const here: Item = { action: 'maketask', label: 'Make this its own task note' };
  // Away from the Notes screen (the Tasks pane) a right-click on a task line offers only this.
  if (line !== undefined && state.screen !== 'notes') return [here];
  if (line !== undefined) items.push(here, '-');
  if (inNote)
    items.push(
      { action: 'find', label: 'Find in this note' },
      { action: 'xray', label: 'Show raw markdown (X-ray)' },
      { action: 'explore', label: 'Explore related' },
      { action: 'history', label: 'History' },
      { action: 'textwidth', label: textWidthFull() ? 'Use a reading width for text' : 'Let text fill the width' },
      '-',
    );
  else items.push({ action: 'open', label: 'Open' }, '-');
  items.push(
    { action: 'move', label: 'Move to…' },
    { action: 'rename', label: 'Rename' },
    { action: 'duplicate', label: 'Duplicate' },
    { action: 'savetemplate', label: 'Save as template…' },
    { action: 'pin', label: isPinned(path) ? 'Unpin' : 'Pin to top' },
    { action: 'copylink', label: 'Copy link' },
    '-',
    { action: 'copyrich', label: 'Copy as formatted text' },
    { action: 'print', label: 'Print or save as PDF' },
    '-',
  );
  if (inNote) items.push({ action: 'foldall', label: 'Fold all headings' }, { action: 'unfoldall', label: 'Unfold all headings' }, '-');
  if (inNote) items.push({ action: 'image', label: 'Insert image…' });
  if (inNote && !hasFrontmatter(path)) items.push({ action: 'frontmatter', label: 'Add default frontmatter' });
  items.push({ action: 'delete', label: 'Delete…' });
  return items;
}

export function html(): string {
  const m = menu.open;
  if (!m) return '';
  const list = itemsFor(m.path, m.inNote, m.line);
  const rows = list
    .map((i) =>
      i === '-'
        ? '<hr>'
        : `<button role="menuitem" data-menu-act="${i.action}"><span>${esc(i.label)}</span><span class="k">${esc(KEYS[i.action] ?? '')}</span></button>`,
    )
    .join('');
  const left = Math.max(8, Math.min(m.x, window.innerWidth - 262));
  const top = Math.max(8, Math.min(m.y, window.innerHeight - (list.reduce((h, i) => h + (i === '-' ? 7 : 33), 0) + 44)));
  return `<div class="menu-back" data-menu-back><div class="ctx" role="menu" aria-label="Note actions" style="left:${left}px;top:${top}px"><div class="ctx-t">${esc(state.index?.notes.get(m.path)?.title ?? m.path)}</div>${rows}</div></div>`;
}

export function openMenu(path: string, inNote: boolean, x: number, y: number, line?: number): void {
  menu.open = { path, inNote, x, y, line };
  render();
  fitOnScreen();
  document.querySelector<HTMLElement>('.ctx [role="menuitem"]')?.focus();
}

/** Once drawn, nudge the menu up so its last item is on screen. The height depends on the list, so it is measured, not guessed. */
function fitOnScreen(): void {
  const el = document.querySelector<HTMLElement>('.ctx');
  if (!el) return;
  const over = el.getBoundingClientRect().bottom - (window.innerHeight - 8);
  if (over > 0) el.style.top = `${Math.max(8, el.getBoundingClientRect().top - over)}px`;
}

export function closeMenu(): void {
  if (!menu.open) return;
  menu.open = undefined;
  render();
}

/** Run an action on a note, opening it first when it is not the one in the editor. */
export async function run(action: NoteAction, path: string, line = menu.open?.line): Promise<void> {
  menu.open = undefined;
  const fake = (act: string, data: Record<string, string> = {}): HTMLElement => {
    const b = document.createElement('button');
    b.dataset.act = act;
    for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
    return b;
  };
  if (action === 'maketask') {
    // Save what is typed first, so the line numbers are the ones in the index, then make sure the line is still a plain task.
    await flush();
    const id = `${path}:${line ?? 0}`;
    if (state.index?.getTask(id)?.kind !== 'inline') {
      setNoteStatus('That line is no longer a task line, so nothing was made.');
      return render();
    }
    const made = await makeOwn(id);
    if (made) setNoteStatus(`Made “${made.title}” its own task note.`);
    else if (state.log && 'message' in state.log) setNoteStatus(state.log.message);
    return render();
  }
  const noOpen = new Set<NoteAction>(['textwidth', 'copylink', 'open', 'copyrich', 'print']);
  if (!noOpen.has(action) && notes.path !== path) await openNote(path);
  switch (action) {
    case 'open':
      return openNote(path);
    case 'find':
      return notes.handle?.find();
    case 'foldall':
    case 'unfoldall':
    case 'fold1':
    case 'fold2':
    case 'fold3':
      render(); // closes the menu; the fold itself is drawn by the editor
      if (action === 'unfoldall') notes.handle?.unfoldAll();
      else notes.handle?.foldAll(action === 'foldall' ? undefined : Number(action.slice(4)));
      return;
    case 'xray':
      await notesClick(fake('xray'));
      return render();
    case 'history':
      await notesClick(fake('history-toggle'));
      return render();
    case 'explore':
      await loadScreen('explore');
      return screens.explore?.focus(path);
    case 'move':
      return move.openMove(path);
    case 'rename':
      return void (await rename.openRename(path));
    case 'savetemplate':
      return templateSave.openSaveTemplate(path);
    case 'duplicate': {
      const { storage, index } = state;
      if (!storage || !index) return;
      try {
        await openNote(await duplicateNote(storage, index, path));
      } catch (e) {
        state.error = `Could not duplicate. ${errorMessage(e)}`;
        render();
      }
      return;
    }
    case 'textwidth':
      try {
        localStorage.setItem(WIDTH_KEY, textWidthFull() ? 'reading' : 'full');
      } catch {
        /* a private window just forgets the choice */
      }
      applyTextWidth();
      return render();
    case 'pin':
      applyProperty('pinned', isPinned(path) ? null : 'true');
      return render();
    case 'copyrich':
    case 'print': {
      const note = state.index?.notes.get(path);
      if (!note) return;
      const open = notes.path === path && notes.handle;
      const selection = open ? (notes.handle?.getSelection() ?? '') : '';
      const md = selection.trim() ? selection : open ? (notes.handle?.getText() ?? '') : ((await state.storage?.read(path)) ?? '');
      const title = note.title;
      notes.status = action === 'copyrich' ? await copyFormatted(md, path) : await printDocument(md, title, path);
      return render();
    }
    case 'copylink': {
      const n = state.index?.notes.get(path);
      if (!n) return;
      const clash = [...(state.index?.notes.values() ?? [])].some((x) => x.path !== path && x.name.toLowerCase() === n.name.toLowerCase());
      const link = `[[${clash ? path.replace(/\.md$/i, '') : n.name}]]`;
      try {
        await navigator.clipboard.writeText(link);
        notes.status = `Copied ${link}`;
      } catch {
        notes.status = `Link: ${link}`;
      }
      return render();
    }
    case 'image': {
      // A file picker, for phones and anywhere pasting an image is awkward.
      const pick = document.createElement('input');
      pick.type = 'file';
      pick.accept = 'image/*';
      pick.multiple = true;
      pick.addEventListener('change', () => void notes.handle?.insertImageFiles([...(pick.files ?? [])]));
      pick.click();
      return;
    }
    case 'frontmatter':
      await notesClick(fake('add-frontmatter'));
      return render();
    case 'delete':
      await notesClick(fake('delete-note'));
      return render();
  }
}

export async function click(target: HTMLElement): Promise<boolean> {
  const m = menu.open;
  const act = target.closest<HTMLElement>('[data-menu-act]')?.dataset.menuAct as NoteAction | undefined;
  if (m && act) {
    await run(act, m.path);
    return true;
  }
  if (m && target.matches('[data-menu-back]')) {
    closeMenu();
    return true;
  }
  const more = target.closest<HTMLElement>('[data-act="note-menu"]');
  if (more && notes.path) {
    const r = more.getBoundingClientRect();
    openMenu(notes.path, true, r.right - 250, r.bottom + 4);
    return true;
  }
  return false;
}

const LINK_LINE = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+\[\[[^\]]+\]\]\s*$/;
const TASK_LINE = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+\S/;

/**
 * Right-click on a checkbox line in the open note's editor: a menu with "Make this its own task note". Any other right-click in the
 * editor keeps the browser's own menu (spelling, copy, paste), and so does Shift+right-click on a task line.
 */
export function editorContextMenu(e: MouseEvent): boolean {
  const view = notes.handle?.view;
  const path = notes.path;
  if (!view || !path || e.shiftKey || !closestEl(e.target, '.cm-content')) return false;
  const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
  if (pos === null) return false;
  const line = view.state.doc.lineAt(pos);
  if (!TASK_LINE.test(line.text) || LINK_LINE.test(line.text)) return false; // a line that is only a link to a task note is one already
  e.preventDefault();
  openMenu(path, true, e.clientX, e.clientY, line.number);
  return true;
}

/** Right-click, or a long press on a phone, on a note in the list. Returns true if it opened a menu. */
export function contextMenu(e: MouseEvent): boolean {
  const item = closestEl<HTMLElement>(e.target, '.note-item, .note-quick');
  const path = item?.dataset.note;
  if (!path || !state.index) return false;
  e.preventDefault();
  openMenu(path, false, e.clientX, e.clientY);
  return true;
}

/** Keys: the arrows move through an open menu, Esc closes it. Returns true if the key was used. */
export function keydown(e: KeyboardEvent): boolean {
  if (!menu.open) return false;
  if (e.key === 'Escape') {
    closeMenu();
    return true;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const items = [...document.querySelectorAll<HTMLElement>('.ctx [role="menuitem"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    e.preventDefault();
    return true;
  }
  return false;
}
