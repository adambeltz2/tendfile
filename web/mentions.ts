import { applyBulk, type FileEdit } from '../src/bulk';
import { findMentions, planMentionLink, type Mention } from '../src/mentions';
import type { VaultIndex } from '../src/index';
import type { Note } from '../src/parse';
import { errorMessage, state } from './store';
import { esc } from './util';

/**
 * "Mentioned, not linked" in the Links tab of a note: other notes that say its name without linking to it, each with the line and a button
 * that turns those words into a link. It is worked out only while that tab is open, and kept until the notes change.
 */
let cache: { version: number; path: string; list: Mention[]; more: boolean } | undefined;
let done: { for: string; edit: FileEdit; undone: boolean; error?: string } | undefined;

function mentions(idx: VaultIndex, me: Note): { list: Mention[]; more: boolean } {
  if (!cache || cache.version !== idx.version || cache.path !== me.path) cache = { version: idx.version, path: me.path, ...findMentions(idx, me) };
  return cache;
}

/** The line with the words marked, cut to a window around them when it is long. */
function lineHtml(m: Mention): string {
  const from = Math.max(0, m.col - 60);
  const to = Math.min(m.text.length, m.col + m.matched.length + 80);
  return `${from > 0 ? '…' : ''}${esc(m.text.slice(from, m.col))}<mark>${esc(m.matched)}</mark>${esc(m.text.slice(m.col + m.matched.length, to))}${to < m.text.length ? '…' : ''}`;
}

function doneHtml(path: string): string {
  if (!done || done.for !== path) return ''; // the readout belongs to the note it was made from
  const e = done.edit;
  return (
    `<div class="diff plain mention-done" role="status"><div class="cap">What changed on disk</div>` +
    `<div class="muted">${esc(e.path)} · line ${e.line}</div>` +
    (done.error
      ? `<div class="notice err small">${esc(done.error)}</div>`
      : `<div class="del"><span class="sg">−</span><span>${esc(e.was)}</span></div><div class="add"><span class="sg">+</span><span>${esc(e.now)}</span></div>` +
        (done.undone ? '<span class="muted small">Undone.</span>' : '<button class="btn small" data-act="mention-undo">Undo</button>')) +
    '</div>'
  );
}

export function html(idx: VaultIndex, me: Note): string {
  const r = mentions(idx, me);
  let h = `<h2 style="margin-top:16px">Mentioned, not linked${r.list.length ? ` <span class="n">${r.list.length}${r.more ? '+' : ''}</span>` : ''}</h2>${doneHtml(me.path)}`;
  if (!r.list.length) return h + '<p class="muted small" style="margin:0">No other note says this name without linking to it.</p>';
  h += '<ul class="plain mentions">';
  r.list.forEach((m, i) => {
    h +=
      `<li class="mention"><button class="link" data-open="${esc(m.path)}" data-line="${m.line}" title="${esc(m.path)}:${m.line}">${esc(m.title)}</button>` +
      `<div class="backline small mono">${lineHtml(m)}</div>` +
      `<button class="btn small primary" data-act="mention-link" data-i="${i}" aria-label="Make it a link in ${esc(m.title)}, line ${m.line}">Make it a link</button></li>`;
  });
  return `${h}</ul>${r.more ? '<p class="muted small">There are more. Make some into links and the rest show.</p>' : ''}`;
}

/** Press on "Make it a link" (act `link`, with the row number) or "Undo" (act `undo`). `around` saves the open note first and picks up what changed after. */
export async function act(what: 'link' | 'undo', i: number, around: <T>(w: () => Promise<T>) => Promise<T>): Promise<void> {
  const { index, storage } = state;
  if (!index || !storage) return;
  try {
    if (what === 'link') {
      const me = [...index.notes.values()].find((n) => n.path === cache?.path);
      const m = cache?.list[i];
      const edit = me && m ? planMentionLink(index, m, me) : undefined;
      if (!edit) {
        done = undefined;
        cache = undefined;
        return;
      }
      await around(() => applyBulk(storage, index, [edit], 'forward'));
      done = { for: cache?.path ?? '', edit, undone: false };
    } else if (done && !done.undone) {
      const edit = done.edit;
      await around(() => applyBulk(storage, index, [edit], 'back'));
      done = { for: done.for, edit, undone: true };
    }
  } catch (e) {
    if (done || what === 'link')
      done = {
        for: cache?.path ?? done?.for ?? '',
        edit: done?.edit ?? ({ path: '', before: '', after: '', tasks: 0, line: 0, was: '', now: '' } as FileEdit),
        undone: false,
        error: `${errorMessage(e)} Nothing was changed.`,
      };
  }
  cache = undefined;
}
