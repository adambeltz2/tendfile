import { isPinned, KEYS, run, type NoteAction } from './menu';
import { notes } from './notes';
import { openedNotes } from './opened';
import { openedAgo } from '../src/recent-opened';
import { render, state } from './store';
import { MOD } from './keys';
import { esc } from './util';
import { fmtDate } from '../src/dates';
import { looksLikeTask, parseQuickLine } from '../src/quickline';
import { search } from '../src/query';
import { today } from './store';

/**
 * The command palette: one box to open a note by name, create one, jump to a screen, or run an action
 * on the open note (or on a note you name: "move kick" offers to move the note matching "kick").
 */
export const pal = { open: false, q: '', sel: 0 };

export type PaletteItem =
  | { kind: 'note'; label: string; hint: string; path: string }
  | { kind: 'create'; label: string; hint: string; title: string }
  | { kind: 'screen'; label: string; hint: string; screen: string }
  | { kind: 'new-task'; label: string; hint: string }
  | { kind: 'add-task'; label: string; hint: string; line: string }
  | { kind: 'make-task-note'; label: string; hint: string; id: string }
  | { kind: 'hit'; label: string; hint: string; path: string; line?: number }
  | { kind: 'search-all'; label: string; hint: string; q: string }
  | { kind: 'action'; label: string; hint: string; action: NoteAction; path: string };

const SCREENS: [string, string][] = [
  ['home', 'Home'],
  ['inbox', 'Inbox'],
  ['today', 'Today'],
  ['tasks-all', 'All tasks'],
  ['calendar', 'Calendar'],
  ['people', 'People'],
  ['topics', 'Topics'],
  ['tags', 'Tags'],
  ['templates', 'Templates'],
  ['settings', 'Settings'],
  ['projects', 'Projects'],
  ['notes', 'Notes'],
  ['explore', 'Explore'],
  ['search', 'Search'],
  ['health', 'Vault health'],
  ['guide', 'Cheat sheet'],
];

const VERBS: Record<string, NoteAction> = {
  move: 'move',
  rename: 'rename',
  duplicate: 'duplicate',
  delete: 'delete',
  pin: 'pin',
  open: 'open',
  explore: 'explore',
};

/** How well a note matches what was typed: lower is better, undefined is no match. Letters in order also count. */
function score(title: string, path: string, q: string): number | undefined {
  const t = title.toLowerCase();
  const p = path.toLowerCase();
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  if (t.split(/\W+/).some((w) => w.startsWith(q))) return 2;
  if (t.includes(q)) return 3;
  if (p.includes(q)) return 4;
  let i = 0;
  for (const c of t) if (c === q[i] && ++i === q.length) return 5;
  return undefined;
}

/** The notes opened before this one, newest first: what Go to… lists before anything is typed. The note you are in is not offered, as you are already there. */
function openedBefore(limit: number): { title: string; path: string; when: string }[] {
  const idx = state.index;
  if (!idx) return [];
  const now = Date.now();
  return openedNotes()
    .filter((o) => o.path !== notes.path)
    .slice(0, limit)
    .map((o) => ({ title: idx.notes.get(o.path)?.title ?? o.path, path: o.path, when: openedAgo(o.at, now) }));
}

function matchNotes(q: string, limit: number): { title: string; path: string }[] {
  const idx = state.index;
  if (!idx) return [];
  const all = [...idx.notes.values()];
  if (!q)
    return all
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, limit)
      .map((n) => ({ title: n.title, path: n.path }));
  return all
    .map((n) => ({ n, s: score(n.title, n.path, q) }))
    .filter((x): x is { n: (typeof all)[number]; s: number } => x.s !== undefined)
    .sort((a, b) => a.s - b.s || b.n.mtime - a.n.mtime)
    .slice(0, limit)
    .map(({ n }) => ({ title: n.title, path: n.path }));
}

/** The "Add task" row: what the typed line would make, in a few words. */
function addTaskItem(raw: string): PaletteItem {
  const p = parseQuickLine(raw, today());
  const bits = [p.project ? `in ${p.project}` : 'in Inbox'];
  if (p.priority) bits.push(`priority ${p.priority}`);
  if (p.status) bits.push(p.status);
  if (p.due) bits.push(`due ${fmtDate(p.due)}`);
  if (p.start) bits.push(`starts ${fmtDate(p.start)}`);
  if (p.rec) bits.push('repeats');
  for (const w of p.people) bits.push(`@${w}`);
  for (const g of p.tags) bits.push(`#${g}`);
  return { kind: 'add-task', label: `Add task: ${p.title || p.text}`, hint: bits.join(' · '), line: raw };
}

/** The checkbox line under the cursor in the open note, if the index knows it as an ordinary inline task. */
function cursorTask(path: string): { id: string; line: number } | undefined {
  const view = notes.handle?.view;
  if (!view) return undefined;
  const line = view.state.doc.lineAt(view.state.selection.main.head).number;
  const id = `${path}:${line}`;
  return state.index?.getTask(id)?.kind === 'inline' ? { id, line } : undefined;
}

/** Which heading a row sits under: the notes you can open, the screens you can go to, or the things it can do. */
export type PaletteGroup = 'note' | 'screen' | 'action' | 'text';
export const GROUP_TITLE: Record<PaletteGroup, string> = { note: 'Notes', screen: 'Screens', action: 'Actions', text: 'In your notes and tasks' };

/** What the notes are called in the list: what you opened last, until something is typed. */
function noteHeading(): string {
  return !pal.q.trim() && openedBefore(1).length ? 'Recently opened' : GROUP_TITLE.note;
}

export function groupOf(it: PaletteItem): PaletteGroup {
  if (it.kind === 'note') return 'note';
  if (it.kind === 'screen') return 'screen';
  if (it.kind === 'hit' || it.kind === 'search-all') return 'text';
  return 'action';
}

/** The rows gathered under their headings, keeping the order of the best row in each group (so the first row stays first). */
function grouped(list: PaletteItem[]): PaletteItem[] {
  const order: PaletteGroup[] = [];
  for (const it of list) if (!order.includes(groupOf(it))) order.push(groupOf(it));
  return [...list].sort((a, b) => order.indexOf(groupOf(a)) - order.indexOf(groupOf(b)));
}

export function items(): PaletteItem[] {
  const idx = state.index;
  if (!idx) return [];
  const raw = pal.q.trim();
  const q = raw.toLowerCase();
  const out: PaletteItem[] = [];
  const verb = /^(\w+)\s+(.+)$/.exec(q);
  const verbAction = verb ? VERBS[verb[1] as string] : undefined;
  const label = (a: NoteAction, title: string): string =>
    (
      ({
        move: `Move “${title}” to a folder…`,
        rename: `Rename “${title}”`,
        duplicate: `Duplicate “${title}”`,
        delete: `Delete “${title}”…`,
        pin: `${'Pin or unpin'} “${title}”`,
        open: `Open “${title}”`,
        explore: `Explore “${title}”`,
      }) as Record<string, string>
    )[a] ?? title;
  if (verbAction && verb) {
    for (const n of matchNotes(verb[2] as string, 3))
      out.push({ kind: 'action', action: verbAction, path: n.path, label: label(verbAction, n.title), hint: n.path });
  }
  const cur = notes.path;
  if (cur && q) {
    const t = idx.notes.get(cur)?.title ?? cur;
    const acts: [NoteAction, string][] = [
      ['move', 'Move this note to a folder…'],
      ['rename', 'Rename this note'],
      ['duplicate', 'Duplicate this note'],
      ['pin', isPinned(cur) ? 'Unpin this note' : 'Pin this note to top'],
      ['find', 'Find in this note'],
      ['foldall', 'Fold all headings'],
      ['fold1', 'Fold headings at level 1 (show the outline of the next level)'],
      ['fold2', 'Fold headings at level 2'],
      ['fold3', 'Fold headings at level 3'],
      ['unfoldall', 'Unfold all headings'],
      ['xray', 'Toggle X-ray'],
      ['explore', 'Explore related notes'],
      ['copylink', 'Copy a link to this note'],
      ['copyrich', 'Copy as formatted text (for Word or email)'],
      ['print', 'Print this note or save it as PDF'],
      ['delete', 'Delete this note…'],
    ];
    for (const [a, l] of acts)
      if (l.toLowerCase().includes(q) || a.includes(q)) out.push({ kind: 'action', action: a, path: cur, label: l, hint: KEYS[a] ?? t });
  }
  // With a checkbox line under the cursor in the open note, it can become a task note of its own.
  const at = notes.handle && cur ? cursorTask(cur) : undefined;
  if (at && q && 'make this task line its own task note'.includes(q))
    out.push({ kind: 'make-task-note', id: at.id, label: 'Make this task line its own task note', hint: `line ${at.line}` });
  // Nothing typed: the notes you opened last (a fresh folder has none yet, so then the ones changed last).
  const opened = q ? [] : openedBefore(8);
  if (opened.length) for (const n of opened) out.push({ kind: 'note', label: n.title, hint: `${n.when} · ${n.path}`, path: n.path });
  else for (const n of matchNotes(q, q ? 8 : 6)) out.push({ kind: 'note', label: n.title, hint: n.path, path: n.path });
  if (!q || 'new task'.includes(q) || 'task'.includes(q)) out.push({ kind: 'new-task', label: 'New task…', hint: 'Quick add' });
  for (const [id, name] of SCREENS)
    if (!q || `go to ${name}`.toLowerCase().includes(q)) out.push({ kind: 'screen', screen: id, label: `Go to ${name}`, hint: 'Screen' });
  const made = raw && !idx.notes.has(raw) && ![...idx.notes.values()].some((n) => n.title.toLowerCase() === q);
  if (made) out.push({ kind: 'create', label: `New note “${raw}”`, hint: 'Create it', title: raw });
  // A sentence is most likely a task, so "Add task" leads; a short word is most likely a note, so it comes last.
  // But not when it names a screen, an action or a note: "go to search" must go there, not add a task.
  if (raw && !verbAction) {
    const named = out.some((i) => i.kind === 'screen' || i.kind === 'action' || (i.kind === 'note' && i.label.toLowerCase().includes(q)));
    if (looksLikeTask(raw) && !named) out.unshift(addTaskItem(raw));
    else out.push(addTaskItem(raw));
  }
  return [...grouped(out.slice(0, 14)), ...textMatches(raw, verbAction !== undefined, out)];
}

/** How many matches from inside your notes and tasks the box shows under its own results. */
const TEXT_HITS = 3;

/**
 * Below the box's own results (notes by title, screens, actions): the first few notes and tasks that mention what was typed, found
 * the way Search finds them (so `tag:launch` and `due:today` work here too), and a way to open them all in Search. A note already
 * listed by its title is not repeated.
 */
let textMemo: { q: string; version: number; key: string; out: PaletteItem[] } | undefined;
function textMatches(raw: string, isVerb: boolean, listed: PaletteItem[]): PaletteItem[] {
  const idx = state.index;
  if (!idx || raw.length < 3 || isVerb) return [];
  // The list is asked for several times for one keystroke (drawing, the arrow keys, Enter), so the search is done once.
  const key = listed.map((i) => (i.kind === 'note' || i.kind === 'action' ? i.path : '')).join('|');
  if (textMemo && textMemo.q === raw && textMemo.version === idx.version && textMemo.key === key) return textMemo.out;
  const out = findText(idx, raw, listed);
  textMemo = { q: raw, version: idx.version, key, out };
  return out;
}

function findText(idx: NonNullable<typeof state.index>, raw: string, listed: PaletteItem[]): PaletteItem[] {
  const have = new Set(listed.flatMap((i) => (i.kind === 'note' || i.kind === 'action' ? [i.path] : [])));
  const hits = search(idx, raw, today(), TEXT_HITS + have.size + 1)
    .filter((h) => !(h.kind === 'note' && have.has(h.path)))
    .slice(0, TEXT_HITS);
  if (!hits.length) return [];
  const found: PaletteItem[] = hits.map((h) =>
    h.kind === 'task'
      ? { kind: 'hit', label: `Task: ${h.title}`, hint: [h.due ? fmtDate(h.due) : '', h.path].filter(Boolean).join(' · '), path: h.path, line: h.line }
      : { kind: 'hit', label: h.title, hint: h.snippet || h.path, path: h.path },
  );
  found.push({ kind: 'search-all', label: `Search all notes and tasks for “${raw}”`, hint: `${MOD}K`, q: raw });
  return found;
}

export function html(): string {
  if (!pal.open) return '';
  const list = items();
  pal.sel = Math.min(pal.sel, Math.max(0, list.length - 1));
  return (
    '<div class="modal-back pal-back" data-pal-backdrop><div class="modal pal" role="dialog" aria-modal="true" aria-label="Go to">' +
    `<input id="pal-q" class="inp" type="text" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="pal-list" placeholder="Go to a note or screen, or search your text" value="${esc(pal.q)}">` +
    `<ul id="pal-list" class="plain pal-list" role="listbox">${list
      .map(
        (it, i) =>
          `${i === 0 || groupOf(list[i - 1] as PaletteItem) !== groupOf(it) ? `<li class="pal-sec small muted" role="presentation">${groupOf(it) === 'note' ? noteHeading() : GROUP_TITLE[groupOf(it)]}</li>` : ''}<li><button role="option" class="pal-item" data-pal="${i}" aria-selected="${i === pal.sel}"><b>${esc(it.label)}</b><span class="mono small">${esc(it.hint)}</span></button></li>`,
      )
      .join('')}${list.length ? '' : '<li class="muted small" style="padding:8px">Nothing matches.</li>'}</ul>` +
    '<p class="muted small" style="margin:8px 0 0">↑ ↓ to choose, Enter to run, Esc to close.</p></div></div>'
  );
}

export function openPalette(): void {
  if (!state.index) return;
  pal.open = true;
  pal.q = '';
  pal.sel = 0;
  render();
  document.getElementById('pal-q')?.focus();
}

export function closePalette(): void {
  if (!pal.open) return;
  pal.open = false;
  render();
}

export type Runner = (item: PaletteItem) => Promise<void>;
let runner: Runner | undefined;
export function setRunner(r: Runner): void {
  runner = r;
}

async function activate(i: number): Promise<void> {
  const item = items()[i];
  if (!item) return;
  pal.open = false;
  if (item.kind === 'action') await run(item.action, item.path);
  else await runner?.(item);
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  if (!pal.open) return false;
  if (target.matches('[data-pal-backdrop]')) {
    closePalette();
    return true;
  }
  const i = target.closest<HTMLElement>('[data-pal]')?.dataset.pal;
  if (i !== undefined) {
    await activate(Number(i));
    return true;
  }
  return target.closest('.pal') !== null;
}

export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id !== 'pal-q') return false;
  pal.q = t.value;
  pal.sel = 0;
  render();
  return true;
}

export function keydown(e: KeyboardEvent): boolean {
  if (!pal.open) return false;
  const n = items().length;
  if (e.key === 'Escape') {
    closePalette();
    return true;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    pal.sel = n ? (pal.sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n : 0;
    e.preventDefault();
    render();
    document.querySelector('.pal-item[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    return true;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    void activate(pal.sel);
    return true;
  }
  return false;
}
