import { ConflictError, ExistsError } from '../src/storage';
import {
  BUILT_IN,
  loadTemplates,
  parseTemplateFile,
  saveTemplateFile,
  STARTER_TEMPLATE,
  templateFiles,
  templateToFile,
  TEMPLATE_DIR,
  type Template,
  type TemplateFile,
} from '../src/templates';
import { openTemplate } from './newmenu';
import { errorMessage, render, state } from './store';
import { esc } from './util';

/**
 * Templates: every template the New menu can offer, the built-in ones and the files in `.tendfile/templates/`, with a way to make one,
 * change one as its own markdown file (with a live check that it still reads as a template), customize a built-in one by writing it out
 * as a file, and delete a file template (Undo puts it back). Nothing is stored apart from the files: a template is a markdown file.
 */
type Editing = {
  /** The template file being changed. Empty for a template that is not a file yet (a new one, or a built-in being customized). */
  path: string;
  mtime: number;
  text: string;
  /** The text as it was when the editor opened, for showing what changed. */
  before: string;
  heading: string;
  error: string;
  busy: boolean;
};

export const tplState = {
  files: [] as TemplateFile[],
  editing: undefined as Editing | undefined,
  /** The last change made here, kept for Undo until the next one. */
  done: undefined as undefined | { label: string; before: string; after: string; path: string; kind: 'saved' | 'deleted'; undone?: boolean },
  /** A file template asked to be deleted, waiting for the second click. */
  confirm: undefined as string | undefined,
  error: '',
};

const isBuiltIn = (t: Template): boolean => t.source === 'built-in';
const byName = (name: string): Template | undefined => state.templates.find((t) => t.name === name);

async function reload(): Promise<void> {
  const { storage } = state;
  if (!storage) return;
  state.templates = await loadTemplates(storage);
  tplState.files = await templateFiles(storage);
}

export function openList(): void {
  tplState.editing = undefined;
  tplState.confirm = undefined;
  tplState.error = '';
  void reload().then(render, (e) => {
    tplState.error = `Could not read the templates folder. ${errorMessage(e)}`;
    render();
  });
}

/** What the text would be as a template, for the line under the editor. */
function status(text: string): { ok: boolean; html: string } {
  const t = parseTemplateFile('x.md', text);
  if (!t)
    return {
      ok: false,
      html: 'Not a template yet: the file needs a <code>tendfile:</code> block with a <code>name:</code> between the <code>---</code> lines at the top.',
    };
  const ask = t.prompts.length ? `asks for ${t.prompts.map((p) => `<b>${esc(p.label)}</b>`).join(', ')}` : 'asks for nothing';
  return { ok: true, html: `Reads as the template <b>${esc(t.name)}</b>, ${ask}, and makes notes in <code>${esc(t.folder || 'the top folder')}</code>.` };
}

/** The lines that are only in one of two texts, in order, for the readout after a save. */
function changedLines(before: string, after: string): { del: string[]; add: string[] } {
  const count = (s: string): Map<string, number> => {
    const m = new Map<string, number>();
    for (const l of s.split('\n')) m.set(l, (m.get(l) ?? 0) + 1);
    return m;
  };
  const b = count(before);
  const a = count(after);
  const only = (lines: string[], other: Map<string, number>): string[] => {
    const left = new Map(other);
    return lines.filter((l) => {
      const n = left.get(l) ?? 0;
      if (n > 0) left.set(l, n - 1);
      return n === 0;
    });
  };
  return { del: only(before.split('\n'), a), add: only(after.split('\n'), b) };
}

function rowHtml(t: Template): string {
  const n = esc(t.name);
  const file = !isBuiltIn(t);
  const overrides = file && BUILT_IN.some((b) => b.name.toLowerCase() === t.name.toLowerCase());
  const where = `${esc(t.folder || '(top folder)')} / ${esc(t.filename)}`;
  const source = file
    ? `<span class="mono small">${esc(t.source)}</span>${overrides ? ' <span class="chip" title="This file replaces the built-in template of the same name">replaces built-in</span>' : ''}`
    : '<span class="muted">Built in</span>';
  const confirming = tplState.confirm === t.source;
  const acts = file
    ? `<button class="btn small" data-tpl-edit="${esc(t.source)}">Edit…</button>` +
      (confirming
        ? `<span class="row-gap"><span class="small">${overrides ? 'Delete this file and go back to the built-in?' : 'Delete this template?'}</span><button class="btn small primary" data-tpl-delete-yes="${esc(t.source)}">Delete</button><button class="btn small" data-tpl-delete-no>Keep</button></span>`
        : `<button class="btn small" data-tpl-delete="${esc(t.source)}">Delete…</button>`)
    : `<button class="btn small" data-tpl-customize="${n}" title="Write this template out as a file you can change">Customize…</button>`;
  return (
    `<tr data-tpl-row="${n}"><td><b>${n}</b>${t.hidden ? ' <span class="chip" title="Not in the New menu; a project\'s own buttons use it">hidden</span>' : ''}` +
    `${t.description ? `<div class="muted small">${esc(t.description)}</div>` : ''}</td>` +
    `<td class="small">${where}</td>` +
    `<td class="small">${t.prompts.length ? t.prompts.map((p) => esc(p.label)).join(', ') : '<span class="muted">nothing</span>'}</td>` +
    `<td>${source}</td>` +
    `<td class="tag-acts">${t.hidden ? '' : `<button class="btn small" data-tpl-use="${n}">Use</button>`}${acts}</td></tr>`
  );
}

function editorHtml(e: Editing): string {
  const s = status(e.text);
  return (
    `<div class="notice tpl-edit" role="group" aria-label="${esc(e.heading)}"><b>${esc(e.heading)}</b>` +
    (e.path
      ? ` <span class="mono small muted">${esc(e.path)}</span>`
      : ` <span class="small muted">A new file in <code>${esc(TEMPLATE_DIR)}/</code> when you save.</span>`) +
    `<textarea id="tpl-text" class="inp mono" rows="22" spellcheck="false" aria-label="Template file" style="width:100%;margin:8px 0 4px;box-sizing:border-box">${esc(e.text)}</textarea>` +
    `<div id="tpl-status" class="small ${s.ok ? 'muted' : 'err'}" role="status">${s.html}</div>` +
    (e.error ? `<div class="notice err small" role="alert">${esc(e.error)}</div>` : '') +
    `<div class="row-gap" style="margin-top:8px"><button class="btn primary" data-tpl-save${e.busy ? ' disabled' : ''}>${e.busy ? 'Saving…' : 'Save template'}</button><button class="btn" data-tpl-cancel>Cancel</button>` +
    `<span class="muted small">Variables: {{title}} or any {{name}} becomes a question; {{date}}, {{date+7d}}, {{weekstart}}, {{time}}, {{cursor}} and the other date names are filled in.</span></div></div>`
  );
}

function doneHtml(): string {
  const d = tplState.done;
  if (!d) return '';
  const { del, add } = d.kind === 'saved' ? changedLines(d.before, d.after) : { del: d.before.split('\n'), add: [] as string[] };
  const lines = (cls: string, sign: string, xs: string[]): string =>
    xs
      .slice(0, 12)
      .map((l) => `<div class="${cls}"><span class="sg">${sign}</span> ${esc(l)}</div>`)
      .join('') + (xs.length > 12 ? `<div class="muted small">and ${xs.length - 12} more lines</div>` : '');
  return (
    `<div class="diff plain tpl-done" role="status"><div class="cap">What changed on disk</div>${esc(d.label)} <span class="mono small">${esc(d.path)}</span> ` +
    (d.undone ? '<span class="muted">Undone.</span>' : '<button class="btn small" data-tpl-undo>Undo</button>') +
    `${lines('del', '−', del)}${lines('add', '+', add)}</div>`
  );
}

function unreadableHtml(): string {
  const bad = tplState.files.filter((f) => !f.template);
  if (!bad.length) return '';
  return (
    '<div class="notice" role="group" aria-label="Files that are not templates"><b>Not templates</b><span class="small muted"> These files are in the templates folder but have no <code>tendfile:</code> settings, so they are not offered.</span>' +
    `<ul class="plain small" style="margin:6px 0 0">${bad.map((f) => `<li class="row-gap"><span class="mono">${esc(f.path)}</span><button class="btn small" data-tpl-edit="${esc(f.path)}">Edit…</button></li>`).join('')}</ul></div>`
  );
}

export function html(): string {
  const list = [...state.templates].sort((a, b) => Number(isBuiltIn(a)) - Number(isBuiltIn(b)) || a.name.localeCompare(b.name));
  const mine = list.filter((t) => !isBuiltIn(t)).length;
  return (
    `<div class="frame" style="grid-template-columns:minmax(0,1fr)"><section class="main tags"><h2 class="title">Templates</h2>` +
    `<p class="meta">${list.length} template${list.length === 1 ? '' : 's'}: ${mine} of your own, in <code>${esc(TEMPLATE_DIR)}/</code>, and ${list.length - mine} built in. A template is a markdown file; the New menu offers them all.</p>` +
    (tplState.error ? `<div class="notice err small" role="alert">${esc(tplState.error)}</div>` : '') +
    (tplState.editing ? editorHtml(tplState.editing) : '') +
    doneHtml() +
    `<div class="row-gap" style="margin:8px 0"><button class="btn primary" data-tpl-new>New template…</button><span class="muted small">Or open a note and choose <b>Save as template…</b> in its More menu.</span></div>` +
    `<div class="table-wrap"><table class="portfolio tags-t"><thead><tr><th>Template</th><th>Folder / file name</th><th>Asks for</th><th>From</th><th></th></tr></thead><tbody>${list.map(rowHtml).join('')}</tbody></table></div>` +
    unreadableHtml() +
    '</section></div>'
  );
}

async function startEdit(path: string): Promise<void> {
  const { storage } = state;
  if (!storage) return;
  try {
    const entry = await storage.stat(path);
    const text = await storage.read(path);
    tplState.editing = { path, mtime: entry.mtime, text, before: text, heading: 'Edit template', error: '', busy: false };
  } catch (e) {
    tplState.error = `Could not open ${path}. ${errorMessage(e)}`;
  }
  render();
  document.getElementById('tpl-text')?.focus();
}

function startNew(text: string, heading: string): void {
  tplState.done = undefined;
  tplState.editing = { path: '', mtime: 0, text, before: '', heading, error: '', busy: false };
  render();
  document.getElementById('tpl-text')?.focus();
}

async function save(): Promise<void> {
  const { storage } = state;
  const e = tplState.editing;
  if (!storage || !e || e.busy) return;
  const t = parseTemplateFile('x.md', e.text);
  if (!t) {
    e.error = 'This is not a template yet, so it was not saved. It needs a tendfile: block with a name at the top.';
    render();
    return;
  }
  e.busy = true;
  e.error = '';
  render();
  try {
    let path = e.path;
    if (path) await storage.write(path, e.text, e.mtime);
    else path = await saveTemplateFile(storage, t.name, e.text);
    tplState.done = { label: path === e.path ? 'Saved' : 'Created', before: e.before, after: e.text, path, kind: 'saved' };
    tplState.editing = undefined;
    await reload();
  } catch (err) {
    e.busy = false;
    e.error =
      err instanceof ConflictError
        ? `${e.path} changed on disk since you opened it. Nothing was saved. Cancel and open it again to see the new text.`
        : `Could not save the template. ${errorMessage(err)}`;
  }
  render();
}

async function remove(path: string): Promise<void> {
  const { storage } = state;
  if (!storage) return;
  tplState.confirm = undefined;
  try {
    const entry = await storage.stat(path);
    const text = await storage.read(path);
    await storage.remove(path, entry.mtime);
    tplState.done = { label: 'Deleted', before: text, after: '', path, kind: 'deleted' };
    await reload();
  } catch (e) {
    tplState.error = `Could not delete ${path}. ${errorMessage(e)}`;
  }
  render();
}

async function undo(): Promise<void> {
  const { storage } = state;
  const d = tplState.done;
  if (!storage || !d || d.undone) return;
  try {
    if (d.kind === 'deleted') await storage.create(d.path, d.before);
    else if (d.before === '') await storage.remove(d.path, (await storage.stat(d.path)).mtime);
    else await storage.write(d.path, d.before, (await storage.stat(d.path)).mtime);
    d.undone = true;
    tplState.error = '';
    await reload();
  } catch (e) {
    tplState.error = e instanceof ExistsError ? `${d.path} has been made again since, so it was not put back.` : `Could not undo. ${errorMessage(e)}`;
  }
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  const q = (attr: string): string | undefined => target.closest<HTMLElement>(`[${attr}]`)?.getAttribute(attr) ?? undefined;
  const use = q('data-tpl-use');
  if (use !== undefined) {
    openTemplate(use);
    return true;
  }
  if (target.closest('[data-tpl-new]')) {
    startNew(STARTER_TEMPLATE, 'New template');
    return true;
  }
  const custom = q('data-tpl-customize');
  if (custom !== undefined) {
    const t = byName(custom);
    if (t) startNew(templateToFile(t), `Customize “${t.name}”: saved as a file, it replaces the built-in template`);
    return true;
  }
  const edit = q('data-tpl-edit');
  if (edit !== undefined) {
    tplState.done = undefined;
    await startEdit(edit);
    return true;
  }
  if (target.closest('[data-tpl-save]')) {
    await save();
    return true;
  }
  if (target.closest('[data-tpl-cancel]')) {
    tplState.editing = undefined;
    render();
    return true;
  }
  const del = q('data-tpl-delete');
  if (del !== undefined) {
    tplState.confirm = del;
    render();
    return true;
  }
  const yes = q('data-tpl-delete-yes');
  if (yes !== undefined) {
    await remove(yes);
    return true;
  }
  if (target.closest('[data-tpl-delete-no]')) {
    tplState.confirm = undefined;
    render();
    return true;
  }
  if (target.closest('[data-tpl-undo]')) {
    await undo();
    return true;
  }
  return false;
}

export function input(e: Event): boolean {
  const t = e.target as HTMLTextAreaElement;
  if (t.id !== 'tpl-text' || !tplState.editing) return false;
  tplState.editing.text = t.value;
  const s = status(t.value);
  const box = document.getElementById('tpl-status');
  if (box) {
    box.innerHTML = s.html;
    box.className = `small ${s.ok ? 'muted' : 'err'}`;
  }
  return true;
}

export function keydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && tplState.editing) {
    tplState.editing = undefined;
    render();
  } else if ((e.ctrlKey || e.metaKey) && e.key === 's' && tplState.editing) {
    e.preventDefault();
    void save();
  }
}
