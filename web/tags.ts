import type { FileEdit } from '../src/bulk';
import { applyTagChange, checkTagChange, lookAlikes, nestedTags, normTag, planTagChange, tagRows, type TagChange, type TagRow } from '../src/tag-manager';
import { around } from './notes';
import { errorMessage, render, rescan, state, writeFailure } from './store';
import { esc } from './util';

/**
 * Tags: every tag in the vault with how many notes use it; rename one, merge several into one, or delete one, with the lines that
 * would change shown first, and Undo after. Tags that look alike (`launch-plan`, `launch_plan`) are offered for merging. It is a view
 * over your files: a tag is only ever the `tags:` list and the `#words` of the notes, and nothing is stored apart from them.
 */
type Pending = {
  change: TagChange;
  /** Rename and merge ask for the new name first; delete goes straight to the preview. */
  stage: 'name' | 'preview';
  edits: FileEdit[];
  error: string;
  busy?: boolean;
};

export const tagsState = {
  filter: '',
  sort: 'count' as 'count' | 'name',
  once: false,
  pending: undefined as Pending | undefined,
  /** The last change made here, kept for Undo until the next one. */
  done: undefined as { label: string; edits: FileEdit[]; undone?: boolean } | undefined,
};

const MAX_FILES = 40;

function visible(rows: TagRow[]): TagRow[] {
  const f = normTag(tagsState.filter);
  const list = rows.filter((r) => (!f || r.tag.includes(f)) && (!tagsState.once || r.count === 1));
  return tagsState.sort === 'name' ? [...list].sort((a, b) => a.tag.localeCompare(b.tag)) : list;
}

const notes = (n: number): string => `${n} note${n === 1 ? '' : 's'}`;

function rowHtml(r: TagRow): string {
  const t = esc(r.tag);
  return (
    `<tr><td><button class="link" data-search-q="tag:${t}" title="Search the notes with this tag"><b>#${t}</b></button></td><td>${notes(r.count)}</td>` +
    `<td class="tag-acts"><button class="btn small" data-tag-rename="${t}">Rename or merge…</button><button class="btn small" data-tag-delete="${t}">Delete…</button></td></tr>`
  );
}

function listHtml(rows: TagRow[]): string {
  const list = visible(rows);
  if (!list.length) return '<p class="muted small">No tag matches.</p>';
  return `<div class="table-wrap"><table class="portfolio tags-t"><thead><tr><th>Tag</th><th>Used in</th><th></th></tr></thead><tbody>${list.map(rowHtml).join('')}</tbody></table></div>`;
}

function likeHtml(rows: TagRow[]): string {
  const groups = lookAlikes(rows);
  if (!groups.length) return '';
  return (
    '<div class="notice tags-alike" role="group" aria-label="Tags that look alike"><b>These look alike</b>' +
    '<ul class="plain small" style="margin:6px 0 0">' +
    groups
      .slice(0, 12)
      .map((g) => {
        const [keep, ...rest] = g as [TagRow, ...TagRow[]];
        return (
          `<li class="row-gap" style="margin:3px 0">${g.map((r) => `<span class="chip">#${esc(r.tag)} <span class="muted">${r.count}</span></span>`).join(' ')}` +
          `<button class="btn small" data-tag-alike="${esc(keep.tag)}" data-tag-from="${esc(rest.map((r) => r.tag).join(','))}">Merge into #${esc(keep.tag)}</button></li>`
        );
      })
      .join('') +
    '</ul></div>'
  );
}

/** When the tag has tags under it (`work/q1` under `work`), the choice to take them along, each keeping the rest of its name. */
function nestedHtml(from: string[], on: boolean | undefined): string {
  const kids = state.index ? nestedTags(state.index, from) : [];
  if (!kids.length) return '';
  const shown = kids
    .slice(0, 4)
    .map((t) => `#${esc(t)}`)
    .join(', ');
  return (
    `<label class="small" style="display:block;margin:6px 0"><input type="checkbox" data-tag-nested${on ? ' checked' : ''}> ` +
    `Also rename the ${kids.length} tag${kids.length === 1 ? '' : 's'} under ${from.length > 1 ? 'them' : 'it'} (${shown}${kids.length > 4 ? ', …' : ''}); each keeps the rest of its name.</label>`
  );
}

function pendingHtml(p: Pending): string {
  const c = p.change;
  const from = c.kind === 'rename' ? c.from : c.tags;
  const what = from.map((t) => `#${esc(t)}`).join(', ');
  if (p.stage === 'name' && c.kind === 'rename') {
    return (
      `<div class="notice tag-pending" role="group" aria-label="Rename a tag"><div class="fld"><label for="tag-new">${from.length > 1 ? `Merge ${what} into` : `Rename ${what} to`}</label>` +
      `<input id="tag-new" class="inp" type="text" autocomplete="off" data-suggest="tags" value="${esc(c.to)}" placeholder="new-tag"> ` +
      '<span class="muted small">An existing tag merges them. Nothing is written until you have seen the lines that change.</span></div>' +
      nestedHtml(c.from, c.nested) +
      (p.error ? `<div class="notice err small">${esc(p.error)}</div>` : '') +
      `<div class="row-gap"><button class="btn primary" data-tag-preview${p.busy ? ' disabled' : ''}>${p.busy ? 'Looking…' : 'Show what changes'}</button><button class="btn" data-tag-cancel>Cancel</button></div></div>`
    );
  }
  const verb =
    c.kind === 'delete'
      ? `Delete ${what}`
      : from.length > 1
        ? `Merge ${what} into #${esc(normTag(c.kind === 'rename' ? c.to : ''))}`
        : `Rename ${what} to #${esc(normTag(c.kind === 'rename' ? c.to : ''))}`;
  const withKids = c.kind === 'rename' && c.nested && state.index && nestedTags(state.index, c.from).length ? ' and the tags under it' : '';
  const lines = p.edits
    .slice(0, MAX_FILES)
    .map(
      (e) =>
        `<li><button class="link mono small" data-open="${esc(e.path)}" title="Open this note">${esc(e.path)}</button><span class="mono small muted">:${e.line}</span><div class="diff"><div class="del"><span class="sg">−</span><span>${esc(e.was)}</span></div><div class="add"><span class="sg">+</span><span>${esc(e.now)}</span></div></div></li>`,
    )
    .join('');
  return (
    `<div class="notice tag-pending" role="group" aria-label="What would change"><b>${verb}${withKids}</b> · ${p.edits.length ? `${notes(p.edits.length)} would change` : 'nothing would change'}` +
    (p.edits.length
      ? `<ul class="plain tag-lines">${lines}</ul>${p.edits.length > MAX_FILES ? `<p class="muted small">and ${p.edits.length - MAX_FILES} more</p>` : ''}`
      : '') +
    (p.error ? `<div class="notice err small">${esc(p.error)}</div>` : '') +
    `<div class="row-gap">${
      p.edits.length
        ? `<button class="btn primary" data-tag-apply${p.busy ? ' disabled' : ''}>${p.busy ? 'Writing…' : `${c.kind === 'delete' ? 'Delete from' : 'Change'} ${notes(p.edits.length)}`}</button>`
        : ''
    }<button class="btn" data-tag-cancel>${p.edits.length ? 'Cancel' : 'Close'}</button></div></div>`
  );
}

function doneHtml(): string {
  const d = tagsState.done;
  if (!d) return '';
  return (
    `<div class="diff plain tag-done" role="status"><div class="cap">What changed on disk</div>${esc(d.label)} ` +
    (d.undone ? '<span class="muted">Undone.</span>' : '<button class="btn small" data-tag-undo>Undo</button>') +
    `<ul class="plain small">${d.edits
      .slice(0, MAX_FILES)
      .map(
        (e) =>
          `<li><button class="link mono small" data-open="${esc(e.path)}" title="Open this note">${esc(e.path)}</button><span class="mono small muted">:${e.line}</span><div class="del"><span class="sg">−</span><span>${esc(d.undone ? e.now : e.was)}</span></div><div class="add"><span class="sg">+</span><span>${esc(d.undone ? e.was : e.now)}</span></div></li>`,
      )
      .join('')}</ul></div>`
  );
}

export function html(): string {
  const idx = state.index;
  if (!idx) return '';
  const rows = tagRows(idx);
  const head = `<h2 class="title">Tags</h2><p class="meta">${rows.length} tag${rows.length === 1 ? '' : 's'} in the <code>tags:</code> lists and <code>#words</code> of your notes. Capitals do not matter: <code>#Launch</code> and <code>#launch</code> are one tag.</p>`;
  if (!rows.length)
    return `<div class="frame" style="grid-template-columns:minmax(0,1fr)"><section class="main tags">${head}<div class="empty">No tags yet. Write <code>#launch</code> in a note, or add it to a note's <code>tags:</code> line.</div></section></div>`;
  const sort = (id: typeof tagsState.sort, text: string): string =>
    `<button class="btn small" data-tags-sort="${id}" aria-pressed="${tagsState.sort === id}">${text}</button>`;
  return (
    `<div class="frame" style="grid-template-columns:minmax(0,1fr)"><section class="main tags">${head}` +
    (tagsState.pending ? pendingHtml(tagsState.pending) : '') +
    doneHtml() +
    likeHtml(rows) +
    `<div class="row-gap" style="margin:8px 0"><input id="tags-filter" class="inp" type="search" placeholder="Filter tags" aria-label="Filter tags" value="${esc(tagsState.filter)}" autocomplete="off">` +
    `<span class="small muted">Sort</span>${sort('count', 'Most used')}${sort('name', 'A to Z')}<button class="btn small" data-tags-once aria-pressed="${tagsState.once}" title="Tags that only one note uses">Used once</button></div>` +
    `<div id="tags-list">${listHtml(rows)}</div>` +
    '<p class="muted small">Rename and merge change the tag everywhere it is written: the <code>tags:</code> list and every <code>#word</code>, except in code. Each change is shown as the lines before and after, and Undo puts every note back exactly.</p>' +
    '</section></div>'
  );
}

/** From a `#tag` card in a note: start renaming (or merging) that tag, as if its Rename button here had been pressed. The lines that would change are shown before anything is written. */
export function startRename(tag: string): void {
  tagsState.pending = { change: { kind: 'rename', from: [tag], to: tag, nested: true }, stage: 'name', edits: [], error: '' };
  tagsState.done = undefined;
  render();
  const box = document.getElementById('tag-new') as HTMLInputElement | null;
  box?.focus();
  box?.select();
}

export function openList(): void {
  tagsState.pending = undefined;
}

/** The filter box changed: redraw only the list, so the box keeps its place. */
export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id === 'tags-filter') {
    tagsState.filter = t.value;
    const box = document.getElementById('tags-list');
    if (box && state.index) box.innerHTML = listHtml(tagRows(state.index));
    return true;
  }
  if (t.matches('[data-tag-nested]') && tagsState.pending?.change.kind === 'rename') {
    tagsState.pending.change = { ...tagsState.pending.change, nested: t.checked };
    return true;
  }
  if (t.id === 'tag-new' && tagsState.pending?.change.kind === 'rename') {
    tagsState.pending.change = { ...tagsState.pending.change, to: t.value };
    return true;
  }
  return false;
}

export function keydown(e: KeyboardEvent): void {
  if (e.key === 'Enter' && (e.target as HTMLElement).id === 'tag-new') {
    e.preventDefault();
    void preview();
  }
  if (e.key === 'Escape' && tagsState.pending) {
    tagsState.pending = undefined;
    render();
  }
}

async function preview(): Promise<void> {
  const { storage, index } = state;
  const p = tagsState.pending;
  if (!storage || !index || !p || p.busy) return;
  const bad = checkTagChange(p.change);
  if (bad) {
    p.error = bad;
    render();
    return;
  }
  p.busy = true;
  p.error = '';
  render();
  try {
    p.edits = await planTagChange(storage, index, p.change);
    p.stage = 'preview';
  } catch (e) {
    p.error = errorMessage(e);
  }
  p.busy = false;
  render();
}

async function apply(): Promise<void> {
  const { storage, index } = state;
  const p = tagsState.pending;
  if (!storage || !index || !p || p.busy || !p.edits.length) return;
  p.busy = true;
  p.error = '';
  render();
  const c = p.change;
  const label =
    c.kind === 'delete'
      ? `Deleted ${c.tags.map((t) => `#${t}`).join(', ')} from ${notes(p.edits.length)}.`
      : `${c.from.length > 1 ? 'Merged' : 'Renamed'} ${c.from.map((t) => `#${t}`).join(', ')}${c.nested && nestedTags(index, c.from).length ? ' and the tags under it' : ''} to #${normTag(c.to)} in ${notes(p.edits.length)}.`;
  try {
    await around(() => applyTagChange(storage, index, p.edits));
    tagsState.done = { label, edits: p.edits };
    tagsState.pending = undefined;
  } catch (e) {
    p.busy = false;
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    p.error = friendly ? `${friendly} Nothing after that note was written.` : `Could not change the tag. ${errorMessage(e)}`;
    p.stage = 'name';
  }
  render();
}

async function undo(): Promise<void> {
  const { storage, index } = state;
  const d = tagsState.done;
  if (!storage || !index || !d || d.undone) return;
  try {
    await around(() => applyTagChange(storage, index, d.edits, 'back'));
    d.undone = true;
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.error = friendly ?? `Could not undo. ${errorMessage(e)}`;
  }
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  const q = (attr: string): string | undefined => target.closest<HTMLElement>(`[${attr}]`)?.getAttribute(attr) ?? undefined;
  const ren = q('data-tag-rename');
  if (ren !== undefined) {
    tagsState.pending = { change: { kind: 'rename', from: [ren], to: ren, nested: true }, stage: 'name', edits: [], error: '' };
    tagsState.done = undefined;
    render();
    document.getElementById('tag-new')?.focus();
    (document.getElementById('tag-new') as HTMLInputElement | null)?.select();
    return true;
  }
  const del = q('data-tag-delete');
  if (del !== undefined) {
    tagsState.pending = { change: { kind: 'delete', tags: [del] }, stage: 'preview', edits: [], error: '' };
    tagsState.done = undefined;
    await preview();
    return true;
  }
  if (target.closest('[data-tag-alike]')) {
    const to = q('data-tag-alike') ?? '';
    const from = (q('data-tag-from') ?? '').split(',').filter(Boolean);
    tagsState.pending = { change: { kind: 'rename', from, to }, stage: 'preview', edits: [], error: '' };
    tagsState.done = undefined;
    await preview();
    return true;
  }
  if (target.closest('[data-tag-preview]')) {
    await preview();
    return true;
  }
  if (target.closest('[data-tag-apply]')) {
    await apply();
    return true;
  }
  if (target.closest('[data-tag-cancel]')) {
    tagsState.pending = undefined;
    render();
    return true;
  }
  if (target.closest('[data-tag-undo]')) {
    await undo();
    return true;
  }
  const sort = q('data-tags-sort') as typeof tagsState.sort | undefined;
  if (sort) {
    tagsState.sort = sort;
    render();
    return true;
  }
  if (target.closest('[data-tags-once]')) {
    tagsState.once = !tagsState.once;
    render();
    return true;
  }
  return false;
}
