import { dirname } from '../src/index';
import { loadTemplates, saveTemplateFile, templateFromNote } from '../src/templates';
import { flush } from './notes';
import { errorMessage, render, state } from './store';
import { esc } from './util';

/**
 * Save as template: turn the open note into a template file in `.tendfile/templates/`, so the next one starts the same way. The note is
 * only read. The dialog asks for a name and for the folder new notes from it go in, and afterwards says which file was written.
 */
export const ts = {
  path: undefined as string | undefined,
  name: '',
  folder: '',
  error: '',
  busy: false,
  /** What the last save did: the template's name and the file it is in. */
  done: undefined as undefined | { name: string; file: string },
  timer: 0,
};

export async function openSaveTemplate(path: string): Promise<void> {
  await flush();
  const note = state.index?.notes.get(path);
  Object.assign(ts, { path, name: note?.title ?? '', folder: dirname(path) || 'inbox', error: '', busy: false });
  render();
  const box = document.getElementById('ts-name') as HTMLInputElement | null;
  box?.focus();
  box?.select();
}

function close(): void {
  ts.path = undefined;
  render();
}

async function save(): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index || !ts.path || ts.busy) return;
  const name = ts.name.trim();
  if (!name) {
    ts.error = 'Give the template a name.';
    render();
    return;
  }
  ts.busy = true;
  ts.error = '';
  render();
  try {
    const text = templateFromNote(await storage.read(ts.path), { name, folder: ts.folder.trim().replace(/^\/+|\/+$/g, '') });
    const file = await saveTemplateFile(storage, name, text);
    state.templates = await loadTemplates(storage);
    window.clearTimeout(ts.timer);
    ts.done = { name, file };
    ts.timer = window.setTimeout(() => ((ts.done = undefined), render()), 15000);
    ts.path = undefined;
  } catch (e) {
    ts.error = `Could not save the template. ${errorMessage(e)}`;
  }
  ts.busy = false;
  render();
}

export function html(): string {
  let h = '';
  if (ts.path) {
    h +=
      `<div class="modal-back" data-ts-backdrop><div class="modal" role="dialog" aria-modal="true" aria-label="Save as template">` +
      `<h2>Save as template</h2><p class="muted small" style="margin:0 0 8px">Makes a template from this note: its fields and text as they are, with the title and date asked for each time. The note itself is not changed.</p>` +
      `<form data-ts-form><div class="fld"><label for="ts-name">Template name</label><input id="ts-name" class="inp" type="text" autocomplete="off" value="${esc(ts.name)}"></div>` +
      `<div class="fld"><label for="ts-folder">New notes from it go in the folder</label><input id="ts-folder" class="inp" type="text" autocomplete="off" spellcheck="false" value="${esc(ts.folder)}"></div>` +
      (ts.error ? `<div class="notice err small" role="alert">${esc(ts.error)}</div>` : '') +
      `<div class="row-gap"><button type="submit" class="btn primary"${ts.busy ? ' disabled' : ''}>${ts.busy ? 'Saving…' : 'Save template'}</button><button type="button" class="btn" data-act="ts-close">Cancel</button></div></form>` +
      `<button class="modal-x btn small" data-act="ts-close" aria-label="Close">Close</button></div></div>`;
  }
  if (ts.done) {
    h += `<div class="snack" role="status"><span>Saved the template “${esc(ts.done.name)}” as <span class="mono">${esc(ts.done.file)}</span>. It is in the New menu.</span><button class="btn small" data-act="ts-dismiss" aria-label="Dismiss">×</button></div>`;
  }
  return h;
}

export function click(target: HTMLElement): boolean {
  if (target.matches('[data-ts-backdrop]')) {
    close();
    return true;
  }
  const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
  if (act === 'ts-close') {
    close();
    return true;
  }
  if (act === 'ts-dismiss') {
    ts.done = undefined;
    render();
    return true;
  }
  return false;
}

export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id === 'ts-name') ts.name = t.value;
  else if (t.id === 'ts-folder') ts.folder = t.value;
  else return false;
  if (ts.error) {
    ts.error = '';
    document.querySelector('.modal [role="alert"]')?.remove();
  }
  return true;
}

export function submit(form: HTMLFormElement): boolean {
  if (!form.matches('[data-ts-form]')) return false;
  void save();
  return true;
}

export function keydown(e: KeyboardEvent): boolean {
  if (ts.path && e.key === 'Escape') {
    close();
    return true;
  }
  return false;
}
