import { createShare, parseShare, shareNote, type Share } from '../src/share';
import { openNote } from './notes';
import { errorMessage, render, state, today } from './store';
import { esc } from './util';

/**
 * Something shared into the installed app from another app's Share sheet arrives as `?title=…&text=…&url=…` (the manifest's
 * `share_target`). It is held here, off the address, until a folder is open, then offered in a dialog. Nothing is written until
 * Save; closing the dialog throws it away. It is kept for this tab only (session storage) so a reload or a folder permission
 * prompt does not lose it.
 */
export type ShareModal = { step: 'share'; title: string; text: string; url: string; error: string; busy?: boolean };

const KEY = 'plainfile-share';
let pending: Share | undefined;

/** The note's time part, for a title when nothing else names it. */
const clock = (): string => {
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(d.getHours())}-${p(d.getMinutes())}`;
};

/** Run once at start: take a share from the page address (and take it off the address), or from an earlier load of this tab. */
export function captureFromAddress(): void {
  const found = parseShare(location.search);
  if (found) {
    pending = found;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(found));
    } catch {
      // Held in memory only.
    }
    history.replaceState(null, '', location.pathname + location.hash);
    return;
  }
  try {
    const kept = sessionStorage.getItem(KEY);
    if (kept) pending = JSON.parse(kept) as Share;
  } catch {
    pending = undefined;
  }
}

export const hasPending = (): boolean => !!pending;

function forget(): void {
  pending = undefined;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing kept.
  }
}

/** Throw the shared item away (the dialog's Discard, Close and Esc). */
export function discard(): void {
  forget();
}

/** Called when a folder is ready: show the dialog for a waiting share, unless another dialog is already open. */
export function offer(): void {
  if (!pending || !state.index || state.busy || state.modal) return;
  state.modal = { step: 'share', title: pending.title, text: pending.text, url: pending.url, error: '' };
  render();
}

/** The notice on the first screen while a share waits for a folder. */
export function waitingNotice(): string {
  return pending
    ? '<div class="notice" role="status"><b>Something you shared is waiting.</b> Open your folder, and you will be asked to save it to your Inbox. Nothing is saved until then.</div>'
    : '';
}

const asShare = (m: ShareModal): Share => ({ title: m.title.trim(), text: m.text, url: m.url.trim() });

function previewHtml(m: ShareModal): string {
  const r = shareNote(asShare(m), today(), clock());
  const taken = state.index?.files.has(r.path)
    ? `<div class="notice small" style="margin:0 0 6px">A note named <span class="mono">${esc(r.path)}</span> already exists, so " 2" will be added to the new one.</div>`
    : '';
  return `${taken}<div class="mono small" style="overflow-wrap:anywhere;margin-bottom:6px">${esc(r.path)}</div><pre class="code">${esc(r.content.trimEnd())}</pre>`;
}

export function body(m: ShareModal): string {
  return (
    '<h2>Save to your Inbox</h2><p class="muted small" style="margin:0 0 10px">Shared from another app. Nothing is saved until you press Save, and closing this throws it away. The note keeps an empty <code>type:</code>, so it waits in the Inbox until you say what it is.</p>' +
    '<div class="tplgrid"><div>' +
    `<div class="fld"><label for="share-title">Title</label><input id="share-title" class="inp" type="text" autocomplete="off" value="${esc(m.title)}" placeholder="Left empty, the first line is used"></div>` +
    `<div class="fld"><label for="share-text">Text</label><textarea id="share-text" class="inp" rows="6">${esc(m.text)}</textarea></div>` +
    `<div class="fld"><label for="share-url">Address</label><input id="share-url" class="inp" type="text" autocomplete="off" value="${esc(m.url)}"></div>` +
    (m.error ? `<div class="notice err small">${esc(m.error)}</div>` : '') +
    `<div class="row-gap"><button class="btn primary" data-act="share-save"${m.busy ? ' disabled' : ''}>${m.busy ? 'Saving…' : 'Save to Inbox'}</button><button class="btn" data-act="share-discard"${m.busy ? ' disabled' : ''}>Discard</button></div></div>` +
    `<div><div class="grp" style="margin-top:0">Creates</div><div id="share-preview">${previewHtml(m)}</div></div></div>`
  );
}

/** A field changed: keep the dialog's values and redraw only the preview. */
export function input(m: ShareModal, t: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (t.id === 'share-title') m.title = t.value;
  else if (t.id === 'share-text') m.text = t.value;
  else if (t.id === 'share-url') m.url = t.value;
  else return false;
  const box = document.getElementById('share-preview');
  if (box) box.innerHTML = previewHtml(m);
  return true;
}

export async function click(m: ShareModal, act: string | undefined): Promise<boolean> {
  if (act === 'share-discard') {
    discard();
    state.modal = undefined;
    render();
    return true;
  }
  if (act !== 'share-save') return false;
  const { storage, index } = state;
  if (!storage || !index || m.busy) return true;
  const share = asShare(m);
  if (!share.title && !share.text && !share.url) {
    m.error = 'There is nothing to save: add a title, some text or an address.';
    render();
    return true;
  }
  m.busy = true;
  m.error = '';
  render();
  try {
    const r = await createShare(storage, index, share, today(), clock());
    forget();
    state.modal = undefined;
    await openNote(r.path);
  } catch (e) {
    m.busy = false;
    m.error = `Could not save it. ${errorMessage(e)}`;
    render();
  }
  return true;
}
