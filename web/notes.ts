import { isStaleBuild } from './stale';
import { noteKind } from '../src/note-kind';
import { newNoteForLink, type LinkAt } from '../src/linknote';
import { excerpt, sectionExcerpt } from '../src/link-preview';
import { headingLine } from '../src/heading-link';
import { listSnippets, toTemplate } from '../src/snippets';
import type { LinkPreview } from './editor';
import { lineDiff } from '../src/diff';
import { shouldSnapshot, snapshot, writeWithHistory } from '../src/history';
import { merge3 } from '../src/merge';
import { freePath } from '../src/templates';
import { bestLinkTarget } from '../src/fixes';
import { addFrontmatterListItem, setFrontmatterField, setProjects, titleFrontmatter } from '../src/frontmatter';
import { retypeText } from '../src/tend';
import { kindIcon } from './kind-icon';
import { hooks as treeHooks, treeHtml } from './folder-tree';
import { pinnedNotes as pinned } from '../src/pins';
import { localDateOf } from '../src/dates';
import { openPersonCard } from './person-card';
import { openTagCard } from './tag-card';
import { changedToday } from '../src/home';
import { saveImage, mimeFor } from '../src/attachments';
import { dirname, joinPath } from '../src/index';
import { parseNote, type Note } from '../src/parse';
import { listProjects, noteProjects, projectScope } from '../src/projects';
import { splitProjectTerms } from '../src/query';
import { findProject } from '../src/quickline';
import { linkTargets, suggestionsFor, type LinkTarget } from '../src/vocabulary';
import { ConflictError } from '../src/storage';
import { groupNotes, NOTE_SORTS, type NoteSort } from '../src/notelist';
import { openedAgo } from '../src/recent-opened';
import { canStep, noteOpened, openedNotes, openedRenamed } from './opened';
import { nameFollowsTitle, renameToMatchTitle } from '../src/task-rename';
import { readingStats } from '../src/render';
import { MOD } from './keys';
import { isMeetingNote, meetingChain } from '../src/meetings';
import { errorMessage, logSync, onVaultChange, projectRef, render, state, syncLinks, today } from './store';
import { esc } from './util';

import { notes, setStatus, statusState, type At } from './notes-state';
import { deleteConfirmHtml, doDelete as deleteOpenNote, refreshTrash, restoreFromTrash as restoreTrashed, trashHtml } from './notes-trash';
import { paneHide, sideHtml } from './notes-side';
import { frameStyle, handleHtml } from './pane-resize';
import { loadVersions, restoreVersion as restoreVersionText, updateHistoryButtons } from './notes-history';

export { notes, refreshTrash, updateHistoryButtons };

onVaultChange(() => {
  window.clearTimeout(notes.timer);
  notes.handle?.destroy();
  notes.handle = undefined;
  notes.path = undefined;
  notes.diff = undefined;
  notes.conflict = false;
  notes.missing = false;
});

/* ---------- saving ---------- */

function schedule(): void {
  window.clearTimeout(notes.timer);
  setStatus('Unsaved changes');
  notes.timer = window.setTimeout(() => void save(), state.config.autosaveMs);
}

export function isDirty(): boolean {
  return !!notes.handle && notes.handle.getText() !== notes.saved;
}

export async function save(): Promise<void> {
  const h = notes.handle;
  const { storage, index } = state;
  const path = notes.path;
  if (!h || !storage || !index || !path || notes.saving || notes.conflict) return;
  const text = h.getText();
  if (text === notes.saved) return setStatus('Saved');
  notes.saving = true;
  setStatus('Saving…');
  try {
    // Keep what is on disk now as a version: always for the first save in a session, then at most every few minutes. The version is
    // started before the write and runs beside it, so the save never waits for it (several requests on Dropbox). Best effort.
    const wantSnapshot = shouldSnapshot(notes.lastSnapshotAt, Date.now());
    if (wantSnapshot) notes.lastSnapshotAt = Date.now(); // so a quick second save does not start another
    const { entry, snapshot: snap } = await writeWithHistory(storage, path, text, notes.mtime, notes.saved, wantSnapshot);
    void snap.then((r) => {
      if (!r.done || notes.path !== path) return;
      if (r.ok) void refreshVersions();
      else notes.lastSnapshotAt = undefined; // it did not work: try again on the next save
    });
    notes.diff = lineDiff(notes.saved, text) ?? undefined;
    notes.saved = text;
    notes.mtime = entry.mtime;
    await index.refreshFile(path, { text, entry });
    setStatus('Saved');
    refreshSide();
    refreshList();
    notes.onSaved?.(path);
    // A checkbox line ticked here on a link to a task note ticks that note too. This note is open, so it is not written into.
    void syncLinks(path).then((changes) => {
      if (!changes.length) return;
      logSync(changes);
      render();
    });
  } catch (e) {
    if (e instanceof ConflictError) {
      // A sync tool can touch a file without changing it. If what is on disk is exactly what this tab last saved, take its new time and
      // save again (below) instead of raising a conflict.
      if (await adoptTimeIfUnchanged()) setStatus('Saving…');
      else if (await mergeFromDisk()) setStatus('Saving…');
      else {
        notes.conflict = true;
        setStatus('Not saved');
        refreshBanner();
      }
    } else {
      setStatus(`Not saved. ${errorMessage(e)}`);
    }
  } finally {
    notes.saving = false;
  }
  if (!notes.conflict && h.getText() !== notes.saved) schedule();
}

/**
 * Run a write that may change the note open in the editor (ticking a task, moving its date, a bulk change): save what
 * is typed first so nothing is lost or in conflict, then, once the write is done, pick up the new text from disk.
 */
export async function around<T>(write: () => Promise<T>): Promise<T> {
  await flush();
  let result: T;
  try {
    result = await write();
  } catch (e) {
    await checkExternal().catch(() => undefined);
    throw e;
  }
  // A task note ticked here brings the checkbox line that links to it along (and the other way round); the readout shows both files.
  const synced = await syncLinks().catch(() => []);
  if (synced.length && result && typeof result === 'object' && 'written' in result && 'path' in result) {
    const r = result as { more?: { path: string; line: number; before: string; after: string }[] };
    r.more = [...(r.more ?? []), ...synced.map((c) => ({ path: c.path, line: c.line, before: c.before, after: c.after }))];
  }
  await checkExternal().catch(() => undefined);
  return result;
}

/** Save any pending edit now. Call before leaving the note or the screen. */
export async function flush(): Promise<void> {
  window.clearTimeout(notes.timer);
  // A save already under way finishes first: save() does nothing while one is running, and the caller is about to write to this file.
  for (let i = 0; notes.saving && i < 150; i++) await new Promise((r) => window.setTimeout(r, 20));
  if (isDirty() && !notes.conflict) await save();
}

/** If the open note changed on disk while this tab was in the background, pick the change up or flag a conflict. */
export async function checkExternal(): Promise<void> {
  const { storage, index } = state;
  const h = notes.handle;
  const path = notes.path;
  if (!storage || !index || !h || !path || notes.saving || notes.conflict) return;
  let st;
  try {
    st = await storage.stat(path);
  } catch {
    notes.missing = true;
    refreshBanner();
    return;
  }
  if (st.mtime === notes.mtime) return;
  if (h.getText() === notes.saved) {
    const raw = await storage.read(path);
    notes.saved = raw;
    notes.mtime = st.mtime;
    h.applyText(raw);
    await index.refreshFile(path);
    setStatus('Updated from disk');
    refreshSide();
  } else if (await adoptTimeIfUnchanged(st.mtime)) {
    // Only the modified time moved: nothing to merge, and your unsaved edits stay as they are.
    if (!notes.conflict && h.getText() !== notes.saved) schedule();
  } else if (await mergeFromDisk()) {
    if (h.getText() !== notes.saved) schedule();
  } else {
    notes.conflict = true;
    setStatus('Not saved');
    refreshBanner();
  }
}

/**
 * The note was edited here and also changed on disk. If the two sets of changes touch different parts of the note, combine them: the
 * editor takes the merged text and the next save writes it over the file as it is now. What was typed here is first kept as a version, so
 * nothing is lost if the merge is not what was wanted. Returns false when the changes overlap (the conflict banner then asks).
 */
async function mergeFromDisk(): Promise<boolean> {
  const { storage, index } = state;
  const h = notes.handle;
  const path = notes.path;
  if (!storage || !index || !h || !path) return false;
  try {
    const st = await storage.stat(path);
    const theirs = await storage.read(path);
    const ours = h.getText();
    const merged = merge3(notes.saved, ours, theirs);
    if (merged === null) return false;
    await snapshot(storage, path, ours).catch(() => false);
    notes.saved = theirs;
    notes.mtime = st.mtime;
    h.applyText(merged);
    await index.refreshFile(path);
    setStatus('Combined with changes made elsewhere');
    refreshSide();
    return true;
  } catch {
    return false;
  }
}

/** Keep the text typed in this tab as a version before it is replaced by what is on disk. Best effort. */
export async function keepUnsavedAsVersion(): Promise<void> {
  const { storage } = state;
  const h = notes.handle;
  const path = notes.path;
  if (!storage || !h || !path) return;
  const text = h.getText();
  if (text === notes.saved) return;
  await snapshot(storage, path, text).catch(() => false);
}

/** Save the text typed in this tab as a new note next to the open one and return its path, or undefined if there is nothing to keep. */
export async function keepUnsavedAsCopy(): Promise<string | undefined> {
  const { storage, index } = state;
  const h = notes.handle;
  const path = notes.path;
  if (!storage || !index || !h || !path) return undefined;
  const text = h.getText();
  if (text === notes.saved) return undefined;
  const dot = path.lastIndexOf('.');
  const want = `${dot > 0 ? path.slice(0, dot) : path} (my edits).md`;
  const copy = freePath(index.files, want).path;
  await storage.create(copy, text);
  await index.refreshFile(copy);
  return copy;
}

/**
 * True if the file on disk holds exactly what this tab last saved, so only its modified time moved (a sync tool or Dropbox can do that
 * without changing a character). The new time is taken, so the next save is accepted. One read, and only when a conflict was about to be raised.
 */
async function adoptTimeIfUnchanged(knownMtime?: number): Promise<boolean> {
  const { storage } = state;
  const path = notes.path;
  if (!storage || !path) return false;
  try {
    const mtime = knownMtime ?? (await storage.stat(path)).mtime;
    if ((await storage.read(path)) !== notes.saved) return false;
    notes.mtime = mtime;
    return true;
  } catch {
    return false;
  }
}

/* ---------- opening ---------- */

/** Which headings of each note are folded, remembered on this device (by heading, never written into the note). The 150 newest notes are kept. */
const FOLDS = 'plainfile.folds';
function foldMemory(path: string): { get: () => string[]; set: (keys: string[]) => void } {
  const all = (): Record<string, string[]> => {
    try {
      const v = JSON.parse(localStorage.getItem(FOLDS) ?? '{}') as unknown;
      return v && typeof v === 'object' ? (v as Record<string, string[]>) : {};
    } catch {
      return {};
    }
  };
  return {
    get: () => {
      const v = all()[path];
      return Array.isArray(v) ? v.filter((k) => typeof k === 'string') : [];
    },
    set: (keys) => {
      const m = all();
      delete m[path]; // re-added last, so the newest are at the end
      if (keys.length) m[path] = keys;
      const names = Object.keys(m);
      for (const n of names.slice(0, Math.max(0, names.length - 150))) delete m[n];
      try {
        localStorage.setItem(FOLDS, JSON.stringify(m));
      } catch {
        // a full or blocked store only means the folds are not remembered
      }
    },
  };
}

const lastKey = (): string => `plainfile:last:${state.name}`;

/** The note you were last in, remembered per folder in this browser, so Notes can reopen it. */
function rememberLast(path: string): void {
  try {
    localStorage.setItem(lastKey(), path);
  } catch {
    // Private windows may refuse. Nothing depends on it.
  }
}

/** Close the open note (saving it first) so the Notes screen shows its list and landing again. */
export async function closeNote(): Promise<void> {
  await flush();
  window.clearTimeout(notes.timer);
  notes.handle?.destroy();
  notes.handle = undefined;
  notes.path = undefined;
  notes.confirmDelete = undefined;
}

/** The top of the Notes list: the note you were last in, one click away. */
function continueHtml(): string {
  const last = lastOpened();
  if (!last || last === notes.path) return '';
  const n = state.index?.notes.get(last);
  return `<button class="btn primary continue-note" data-note="${esc(last)}"><span class="small">Continue</span><b>${esc(n?.title ?? last)}</b></button>`;
}

export function lastOpened(): string | undefined {
  try {
    const p = localStorage.getItem(lastKey());
    return p && state.index?.notes.has(p) ? p : undefined;
  } catch {
    return undefined;
  }
}

/** A click on a link in the editor: open the note it points to, or offer to create it. */
const previews = new Map<string, { mtime: number; text: string; more: boolean }>();

/** What a hover over a link shows: the opening of the note it points to (read when asked, and kept until the note changes). */
async function previewLink(link: LinkAt): Promise<LinkPreview | null> {
  const { index, storage } = state;
  const from = notes.path ? index?.notes.get(notes.path) : undefined;
  if (!index || !storage || !from || !notes.path || link.kind === 'url') return null;
  const here = !link.target && !!link.heading; // [[#Heading]]: a heading of this same note
  const hit = here ? { path: notes.path, ambiguous: undefined } : index.resolveLink(from, { kind: link.kind, target: link.target, line: 0 });
  const name = link.target.replace(/\.md$/i, '').split('/').pop() ?? link.target;
  if (hit.ambiguous) return { kind: 'ambiguous', title: name, matches: hit.ambiguous };
  if (!hit.path) return { kind: 'missing', title: name };
  const note = index.notes.get(hit.path);
  if (!note) return null;
  const line = link.heading ? headingLine(note.headings, link.heading) : undefined;
  const key = `${hit.path}#${line ?? ''}`;
  let c = previews.get(key);
  if (!c || c.mtime !== note.mtime) {
    const raw = await storage.read(hit.path);
    const e = line ? sectionExcerpt(raw, line) : excerpt(raw, note.title);
    c = { mtime: note.mtime, ...e };
    previews.set(key, c);
    if (previews.size > 60) previews.delete(previews.keys().next().value as string);
  }
  const heading = link.heading ? (note.headings.find((h) => h.line === line)?.text ?? link.heading) : undefined;
  return {
    kind: 'found',
    title: note.title,
    path: hit.path,
    text: c.text,
    more: c.more,
    ...(heading ? { heading } : {}),
    ...(link.heading && !line ? { headingMissing: true } : {}),
  };
}

async function openLink(link: LinkAt): Promise<void> {
  if (link.kind === 'url') {
    // A web address opens in a new tab. Nothing is written to the note: the file stays plain markdown.
    const a = document.createElement('a');
    a.href = link.target;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    return;
  }
  const { index, storage } = state;
  const from = notes.path ? index?.notes.get(notes.path) : undefined;
  if (!index || !storage || !from || !notes.path) return;
  if (!link.target && link.heading) {
    // [[#Heading]]: a heading of the open note. Go to it.
    const l = headingLine(from.headings, link.heading);
    if (l) notes.handle?.goToLine(l);
    return;
  }
  const hit = index.resolveLink(from, { kind: link.kind, target: link.target, line: 0 });
  if (hit.path) {
    const line = link.heading ? headingLine(index.notes.get(hit.path)?.headings ?? [], link.heading) : undefined;
    return void (await openNote(hit.path, line ? { line } : {}));
  }
  const plan = newNoteForLink(notes.path, link, today());
  if (index.files.has(plan.path)) return void (await openNote(plan.path));
  notes.missingLink = plan;
  refreshBanner();
}

export async function createLinked(): Promise<void> {
  const m = notes.missingLink;
  const { index, storage } = state;
  if (!m || !index || !storage) return;
  notes.missingLink = undefined;
  try {
    await storage.create(m.path, m.content);
    await index.refreshFile(m.path);
    await openNote(m.path);
  } catch (e) {
    state.error = `Could not create ${m.path}. ${errorMessage(e)}`;
    render();
  }
}

/** Counts note loads, so a load that a newer one has replaced does nothing when it finishes. */
let loadSeq = 0;

/**
 * Load a note into the one editor without going to the Notes screen. The Notes screen and the Tasks split view both
 * show this editor. Returns 'reloading' when the page is being reloaded because the site was updated.
 */
export async function loadNote(path: string, at: At = {}): Promise<'ok' | 'error' | 'reloading'> {
  await flush();
  const { storage } = state;
  if (!storage) return 'error';
  const seq = ++loadSeq;
  try {
    const stat = await storage.stat(path);
    const raw = await storage.read(path);
    if (seq !== loadSeq) return 'ok'; // a newer note was asked for while this one was being read
    const crlf = raw.includes('\r\n') && !/(^|[^\r])\n/.test(raw);
    window.clearTimeout(notes.timer);
    notes.handle?.destroy();
    // A destroyed editor must not be read again: its text is the previous note's, and a save would write it into this one.
    notes.handle = undefined;
    notes.path = path;
    notes.mtime = stat.mtime;
    notes.saved = raw;
    notes.conflict = false;
    notes.missing = false;
    notes.diff = undefined;
    notes.xray = false;
    notes.yaml = false;
    notes.status = 'Saved';
    notes.pending = at;
    notes.lastSnapshotAt = undefined;
    notes.compare = undefined;
    notes.versions = [];
    notes.lastDeleted = undefined;
    notes.confirmDelete = undefined;
    notes.missingLink = undefined;
    // CodeMirror is loaded on first use, so the app opens without it.
    const { createEditor } = await import('./editor');
    // On a touch screen the keyboard bar (a task box, a due day, indent, tag, person) sits above the soft keyboard.
    if (window.matchMedia('(pointer: coarse)').matches) void import('./kbd-bar').then((m) => m.installKeyboardBar(today));
    if (seq !== loadSeq) return 'ok';
    notes.handle = createEditor({
      text: raw,
      crlf,
      today,
      onChange,
      onSave: () => void flush(),
      suggest,
      pasteImage,
      loadImage,
      openLink,
      previewLink,
      folds: foldMemory(path),
      onMention: openPersonCard,
      onTag: openTagCard,
      frontmatterOpen: at.foldProperties ? notes.fmOpen.has(path) : !notes.fmClosed.has(path),
      onFrontmatter: (open) => {
        if (at.foldProperties) {
          if (open) notes.fmOpen.add(path);
          else notes.fmOpen.delete(path);
        } else if (open) notes.fmClosed.delete(path);
        else notes.fmClosed.add(path);
      },
    });
    rememberLast(path);
    noteOpened(path);
  } catch (e) {
    notes.handle?.destroy();
    notes.handle = undefined;
    notes.path = undefined;
    if (isStaleBuild(e)) {
      // The site was updated while this page was open, so the file this page wants no longer exists. A reload fetches the new version.
      let again = false;
      try {
        again = sessionStorage.getItem('plainfile:stale-reload') === '1';
        if (!again) sessionStorage.setItem('plainfile:stale-reload', '1');
      } catch {
        again = true;
      }
      if (!again) {
        location.reload();
        return 'reloading';
      }
      state.error = 'tendfile was updated while this page was open. Reload the page to get the new version.';
    } else state.error = `Could not open ${path}. ${errorMessage(e)}`;
    return 'error';
  }
  return 'ok';
}

export async function openNote(path: string, at: At = {}): Promise<void> {
  if ((await loadNote(path, at)) === 'reloading') return;
  if (state.screen !== 'notes') notes.cameFrom = { screen: state.screen, y: window.scrollY };
  state.screen = 'notes';
  render();
}

/** Save a pasted or dropped image beside the notes and return the markdown that shows it. */
async function pasteImage(file: File): Promise<string | null> {
  const { storage, index } = state;
  const path = notes.path;
  if (!storage || !index || !path) return null;
  try {
    setStatus('Saving image…');
    const saved = await saveImage(storage, index, path, new Uint8Array(await file.arrayBuffer()), file.type, new Date(), file.name);
    setStatus(`Saved image ${saved.path}`);
    return saved.markdown;
  } catch (e) {
    setStatus(`Could not save the image. ${errorMessage(e)}`);
    return null;
  }
}

const imageUrls = new Map<string, string>();
onVaultChange(() => {
  for (const u of imageUrls.values()) URL.revokeObjectURL(u);
  imageUrls.clear();
});

/** The file in the folder that an image link in the open note points at, if there is one. */
function imageFile(rel: string): string | undefined {
  const { index } = state;
  const path = notes.path;
  if (!index || !path) return undefined;
  let target: string;
  try {
    target = joinPath(dirname(path), decodeURI(rel));
  } catch {
    return undefined;
  }
  return index.files.has(target) ? target : index.resolveEmbed(index.notes.get(path)!, decodeURI(rel));
}

/** An image the note refers to, as a URL the editor can show. Kept until the folder changes. */
async function loadImage(rel: string): Promise<string | undefined> {
  const { storage } = state;
  const real = imageFile(rel);
  if (!storage || !real) return undefined;
  try {
    const hit = imageUrls.get(real);
    if (hit) return hit;
    const url = URL.createObjectURL(new Blob([(await storage.readBinary(real)) as unknown as BlobPart], { type: mimeFor(real) }));
    imageUrls.set(real, url);
    return url;
  } catch {
    return undefined;
  }
}

/** The type-ahead for the editor: link targets (kept until the notes change) and the names already in use. */
let linkCache: { version: number; path: string; list: LinkTarget[] } | undefined;
const suggest = {
  links(): LinkTarget[] {
    const idx = state.index;
    const path = notes.path;
    if (!idx || !path) return [];
    if (linkCache?.version !== idx.version || linkCache.path !== path) {
      linkCache = { version: idx.version, path, list: linkTargets(idx, path, (s, t) => bestLinkTarget(idx, s, t)) };
    }
    return linkCache.list;
  },
  /** The headings of the note a `[[name#` link points to (the open note when the name is empty), for the type-ahead after the `#`. */
  headings(name: string): string[] {
    const idx = state.index;
    const cur = notes.path ? idx?.notes.get(notes.path) : undefined;
    if (!idx || !cur) return [];
    const hit = name.trim() ? idx.resolveLink(cur, { kind: 'wiki', target: name.trim(), line: 0 }) : { path: cur.path };
    return (hit.path ? (idx.notes.get(hit.path)?.headings ?? []) : []).map((h) => h.text);
  },
  names: (kind: Parameters<typeof suggestionsFor>[1]): string[] => (state.index ? suggestionsFor(state.index, kind).map((s) => s.name) : []),
  /** `/tasknote` on a checkbox line. The word has just been taken out of the text; the screen saves it and makes the note. */
  makeTask: (line: number): void => notes.makeTask?.(line),
  snippets(): { command: string; title: string; detail: string; template: string }[] {
    const idx = state.index;
    if (!idx) return [];
    return listSnippets(idx.notes.values()).map((s) => ({
      command: s.command,
      title: s.title,
      detail: s.body.split('\n')[0]?.slice(0, 60) ?? '',
      template: toTemplate(s.body, today()),
    }));
  },
};

function onChange(): void {
  updateHistoryButtons();
  schedule();
  window.clearTimeout(notes.sideTimer);
  notes.sideTimer = window.setTimeout(refreshSide, 300);
}

/* ---------- rendering ---------- */

const noteBtn = (path: string, title: string, cls: string, extra = ''): string =>
  `<button class="${cls}" data-note="${esc(path)}" aria-current="${path === notes.path}"><span>${kindIcon(state.index?.notes.get(path))}${esc(title)}</span>${extra}</button>`;

/** How many of the opened notes the Notes list shows before "Show more". */
const OPENED_SHOWN = 5;
let openedAll = false;
/** Show every opened note in the Notes list, or only the first few. */
export function toggleOpenedAll(): void {
  openedAll = !openedAll;
}

const pinnedNotes = (): Note[] => (state.index ? pinned(state.index) : []);

/** What the Notes screen shows when no note is open: where you can go next. */
function homeHtml(): string {
  const idx = state.index;
  if (!idx) return '';
  const t = today();
  const byTime = [...idx.notes.values()].sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path));
  const changed = changedToday(idx, t).slice(0, 8);
  const pinned = pinnedNotes();
  const tops = new Map<string, number>();
  for (const n of idx.notes.values()) {
    const top = n.path.includes('/') ? (n.path.split('/')[0] as string) : '';
    if (top) tops.set(top, (tops.get(top) ?? 0) + 1);
  }
  const list = (ns: Note[]): string =>
    `<ul class="plain home-list">${ns.map((n) => `<li>${noteBtn(n.path, n.title, 'item note-quick', `<span class="muted mono small">${esc(dirname(n.path) || '(top level)')}</span>`)}</li>`).join('')}</ul>`;
  let h =
    '<div class="notes-home"><h2 class="title">Notes</h2><p class="meta">Notes are plain markdown files. <span class="hint-wide">Press <kbd>' +
    MOD +
    'P</kbd> to jump to any note by name, or right-click a note for its actions.</span><span class="hint-phone">Tap Go to… above to jump to any note by name, or open All notes for the whole list.</span></p>' +
    '<div class="row-gap" style="margin:0 0 8px"><button class="btn primary" data-quick-note>Quick note</button><button class="btn" data-act="palette-open">Go to a note…</button></div>';
  h += '<div class="notes-extras">';
  if (pinned.length) h += `<h3 class="grp">Pinned</h3>${list(pinned)}`;
  h +=
    `<h3 class="grp">Modified today <span>${changed.length}</span></h3>` +
    (changed.length ? list(changed) : '<p class="muted small">Nothing changed today yet.</p>');
  const rest = byTime.filter((n) => !changed.includes(n)).slice(0, 6);
  if (rest.length) h += `<h3 class="grp">Recent</h3>${list(rest)}`;
  if (tops.size) {
    h +=
      '<h3 class="grp">Folders</h3><div class="chips">' +
      [...tops]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([f, c]) => `<button class="chip" data-folder-filter="${esc(f)}">${esc(f)}/ <span class="muted">${c}</span></button>`)
        .join('') +
      '</div>';
  }
  return `${h}</div></div>`;
}

export function listHtml(): string {
  const idx = state.index;
  if (!idx) return '';
  // `project:name` in the filter keeps the notes of that project (its folder, and notes elsewhere that name it); the rest is matched as text.
  const terms = splitProjectTerms(notes.filter);
  const q = terms.rest.trim().toLowerCase();
  const scopes = terms.projects.map((v) => projectScope(idx, v));
  const all = [...idx.notes.values()]
    .filter((n) => (!q || n.path.toLowerCase().includes(q) || n.title.toLowerCase().includes(q)) && scopes.every((s) => s.note(n.path)))
    .sort((a, b) => a.path.localeCompare(b.path));
  if (!all.length) return '<p class="muted small">No notes match.</p>';
  const page = notes.sort === 'folders' ? 300 : 100;
  const limit = notes.listPages * page;
  const groups = groupNotes(all, notes.sort, today());
  let h = '';
  const sorter = `<label class="sr" for="note-sort">Arrange the list</label><select id="note-sort" class="inp note-sort" title="Arrange the list">${NOTE_SORTS.map(([id, label]) => `<option value="${id}"${notes.sort === id ? ' selected' : ''}>${label}</option>`).join('')}</select>`;
  const asTree = !q && !scopes.length && notes.sort === 'folders';
  if (asTree) {
    const pins = pinnedNotes();
    if (pins.length) h += `<div class="folder mono">Pinned</div>${pins.map((n) => noteBtn(n.path, n.title, 'item note-quick')).join('')}`;
    // The notes you opened, newest first, above the tree so a long tree does not push them out of sight. Pinned ones are already above.
    const seen = openedNotes().filter((o) => !pins.some((p) => p.path === o.path));
    const now = Date.now();
    h += `<div class="folder mono">Recently opened</div>`;
    h += seen.length
      ? seen
          .slice(0, openedAll ? seen.length : OPENED_SHOWN)
          .map((o) =>
            noteBtn(o.path, state.index?.notes.get(o.path)?.title ?? o.path, 'item note-quick', `<i class="mono note-where">${openedAgo(o.at, now, true)}</i>`),
          )
          .join('')
      : '<p class="muted small opened-empty">Notes you open appear here.</p>';
    if (seen.length > OPENED_SHOWN)
      h += `<button class="btn small" data-act="opened-more">${openedAll ? 'Show fewer' : `Show ${seen.length - OPENED_SHOWN} more`}</button>`;
    // The folders are a tree you open and close; a filter, a project: term or another sort gives a flat list instead.
    h += `<div class="folder mono">Folders</div>${treeHtml()}`;
    return `<div class="note-sortbar">${sorter}<span class="small muted note-total">${all.length} note${all.length === 1 ? '' : 's'}</span></div>${h}`;
  }
  let count = 0;
  let sawOpen = false;
  const row = (n: Note, flat: boolean): string => {
    if (n.path === notes.path) sawOpen = true;
    const where = flat
      ? `<i class="mono note-where">${esc(notes.sort === 'changed' && localDateOf(n.mtime) === today() ? new Date(n.mtime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : dirname(n.path) || '(top level)')}</i>`
      : '';
    return `<button class="item note-item${flat ? ' flat' : ''}" data-note="${esc(n.path)}" aria-current="${n.path === notes.path}" title="${esc(n.title)}"><span class="note-title">${kindIcon(n)}${esc(n.title)}</span>${where}</button>`;
  };
  for (const g of groups) {
    if (count >= limit) break;
    const take = g.notes.slice(0, limit - count);
    count += take.length;
    if (g.label) h += `<div class="folder mono">${esc(g.label)}</div>`;
    h += take.map((n) => row(n, notes.sort !== 'folders')).join('');
  }
  // Always keep the open note in the list, even if it sorts beyond the limit.
  const open = notes.path ? all.find((x) => x.path === notes.path) : undefined;
  if (open && !sawOpen) h += `<div class="folder mono">Open note</div>${row(open, notes.sort !== 'folders')}`;
  if (all.length > limit) {
    h += `<p class="muted small" style="margin:10px 0 4px">Showing ${limit} of ${all.length} notes. Type in the filter to narrow them.</p><button class="btn small" data-act="notes-more">Show ${Math.min(page, all.length - limit)} more</button>`;
  }
  h = `<div class="note-sortbar">${sorter}<span class="small muted note-total">${all.length} note${all.length === 1 ? '' : 's'}${q ? ' match' : ''}</span></div>${h}`;
  return h;
}

treeHooks.list = listHtml;

/** "320 words · 1 min read" for the open note, from what is in the editor. */
function statsText(): string {
  const text = notes.handle?.getText() ?? state.index?.notes.get(notes.path ?? '')?.text ?? '';
  const { words, minutes } = readingStats(text);
  return words ? `${words.toLocaleString()} word${words === 1 ? '' : 's'} · ${minutes} min read` : '';
}

function bannerHtml(): string {
  if (notes.missingLink) {
    const m = notes.missingLink;
    return `<div class="notice">There is no note called “${esc(m.title)}” yet. <button class="btn primary" data-act="link-create">Create ${esc(m.path)}</button> <button class="btn" data-act="link-cancel">Cancel</button></div>`;
  }
  if (notes.renamedNotice && notes.renamedNotice.to === notes.path) {
    const r = notes.renamedNotice;
    if (r.error) return `<div class="notice err" role="status">The title was saved, but the file could not be renamed to match. ${esc(r.error)}</div>`;
    return (
      `<div class="notice ok" role="status"><b>The file is now ${esc(r.to)}</b>, to match the title.${r.changes.length ? ` ${r.changes.length} link${r.changes.length === 1 ? '' : 's'} updated.` : ''}` +
      `<div class="diff"><div class="cap">What changed on disk</div><div class="del"><span class="sg">−</span><span>${esc(r.from)}</span></div><div class="add"><span class="sg">+</span><span>${esc(r.to)}</span></div>` +
      r.changes
        .map(
          (c) =>
            `<div class="muted">${esc(c.path)}:${c.line}</div><div class="del"><span class="sg">−</span><span>${esc(c.before)}</span></div><div class="add"><span class="sg">+</span><span>${esc(c.after)}</span></div>`,
        )
        .join('') +
      '</div></div>'
    );
  }
  if (notes.confirmDelete && notes.path) return deleteConfirmHtml();
  if (notes.missing) return '<div class="notice err">This file was deleted or moved outside the app. Your edits here are not saved.</div>';
  if (notes.conflict) {
    return (
      '<div class="notice err">This file changed on disk in the same place you edited, so your edits are not saved yet. ' +
      '<button class="btn" data-act="note-keep-both">Keep both</button> ' +
      '<button class="btn" data-act="note-reload">Reload from disk</button> ' +
      '<button class="btn" data-act="note-overwrite">Overwrite the file</button>' +
      '<div class="small muted">Keep both saves what you typed as a new note beside this one, then shows the file as it is on disk. Reload from disk keeps what you typed in Version history. Overwrite replaces the file with your text.</div></div>'
    );
  }
  return '';
}

export function refreshBanner(): void {
  const el = document.getElementById('note-banner');
  if (el) el.innerHTML = bannerHtml();
}

/** Redraw the note list, so a new title, or a note you pinned, shows without a page redraw. */
function refreshList(): void {
  const el = document.getElementById('note-list');
  if (el) el.innerHTML = listHtml();
}

/** The title box above the note shows the title the text says now (the `title:` line, or the first heading), unless it is being typed in. */
function syncTitleBox(): void {
  const box = document.getElementById('note-title') as HTMLInputElement | null;
  const h = notes.handle;
  if (!box || !h || !notes.path || document.activeElement === box) return;
  const title = parseNote(notes.path, h.getText(), { mtime: 0, size: 0 }).title;
  if (box.value !== title) box.value = title;
}

export function refreshSide(): void {
  refreshBanner(); // the title may have changed
  syncTitleBox();
  const el = document.getElementById('note-side');
  if (el) el.innerHTML = sideHtml();
  const stats = document.getElementById('note-stats');
  if (stats) stats.textContent = statsText();
  const nav = document.getElementById('meeting-nav'); // Previous and Next follow a changed previous: line
  if (nav && notes.path) nav.innerHTML = meetingButtons(notes.path);
}

/** On a meeting note: the meeting before and after it, and the step that makes the next one. */
function meetingButtons(path: string): string {
  const idx = state.index;
  if (!idx) return '';
  const c = meetingChain(idx, path);
  const label = (m: { title: string; date?: string }): string => esc(`${m.date ? `${m.date} ` : ''}${m.title}`);
  return (
    (c.previous ? `<button class="btn hide-in-focus" data-open="${esc(c.previous.path)}" title="${label(c.previous)}">‹ Previous</button>` : '') +
    (c.next[0] ? `<button class="btn hide-in-focus" data-open="${esc(c.next[0].path)}" title="${label(c.next[0])}">Next ›</button>` : '') +
    '<button class="btn hide-in-focus" data-act="next-meeting" title="Make the next meeting from this one: agenda topics and open actions carried over">Next meeting…</button>'
  );
}

export function html(): string {
  const idx = state.index;
  if (!idx) return '';
  let main: string;
  if (!notes.path) {
    main =
      (notes.lastDeleted
        ? `<div class="notice ok" role="status">Deleted “${esc(notes.lastDeleted.title)}”. ${notes.lastDeleted.trashPath ? 'It is in the trash. <button class="btn small" data-act="undo-delete">Undo</button>' : 'It was removed permanently.'}</div>`
        : '') + homeHtml();
  } else {
    const n = idx.notes.get(notes.path);
    main =
      `<div class="ed-head"><div style="min-width:0"><input id="note-title" class="title title-input" type="text" value="${esc(n?.title ?? notes.path)}" aria-label="Note title (click to change)" title="Click to change the title" spellcheck="true" autocomplete="off"><div class="pathrow"><span class="stepnav" role="group" aria-label="Back and forward through opened notes"><button class="btn ic" data-act="note-prev" aria-label="Previous note" title="Previous note (Alt+←)"${canStep(-1) ? '' : ' disabled'}>‹</button><button class="btn ic" data-act="note-next" aria-label="Next note" title="Next note (Alt+→)"${canStep(1) ? '' : ' disabled'}>›</button></span><div class="mono muted small path">${esc(notes.path)}</div></div><div class="statsrow"><div id="note-stats" class="muted small">${statsText()}</div><span id="note-status" class="status" role="status" data-state="${statusState(notes.status)}">${esc(notes.status)}</span></div></div>` +
      `<div class="ed-actions">${n && isMeetingNote(n) ? `<span id="meeting-nav" style="display:contents">${meetingButtons(n.path)}</span>` : ''}${notes.cameFrom && !(n && noteKind(n) === 'journal' && notes.cameFrom.screen === 'calendar') ? '<button class="btn hide-in-focus" data-note-back title="Back to the screen you opened this from, as you left it">‹ Back</button>' : n && noteKind(n) === 'journal' ? '<button class="btn hide-in-focus" data-nav="calendar" title="Back to the calendar">‹ Calendar</button>' : ''}<button class="btn only-narrow hide-in-focus" data-act="note-close">All notes</button>` +
      `<span class="ed-cluster" role="group" aria-label="Editor tools">` +
      `<button class="btn ic" id="note-undo" data-act="note-undo" aria-label="Undo" title="Undo (${MOD}Z)" disabled>↶</button><button class="btn ic" id="note-redo" data-act="note-redo" aria-label="Redo" title="Redo (${MOD}Y)" disabled>↷</button>` +
      `<button class="btn ic only-wide" data-act="pane-list" aria-label="Notes list" aria-pressed="${notes.focus ? notes.peek === 'list' : notes.panes.list}" title="Show or hide the list of notes">◧</button><button class="btn ic only-wide" data-act="pane-details" aria-label="Details" aria-pressed="${notes.focus ? notes.peek === 'details' : notes.panes.details}" title="Show or hide properties, links and history">◨</button>` +
      `<button class="btn ic" data-act="focus-toggle" aria-label="${notes.focus ? 'Exit focus' : 'Focus'}" aria-pressed="${notes.focus}" title="${notes.focus ? 'Leave focus mode' : 'Focus mode: just the note'}">${notes.focus ? '⤡' : '⤢'}</button></span>` +
      `<button class="btn hide-in-focus" data-act="note-menu" aria-haspopup="menu" aria-label="More actions" title="Move, rename, duplicate, pin, delete and more">⋯ More</button>` +
      `</div></div>` +
      `<div id="note-banner">${bannerHtml()}</div><div id="editor-slot" class="editor-slot"></div>`;
  }
  return (
    `<div class="frame notes${notes.path ? ' has-note' : ''}${notes.panes.list ? '' : ' no-list'}${notes.panes.details ? '' : ' no-details'}${notes.focus && notes.peek ? ` peek-${notes.peek}` : ''}"${frameStyle()}>` +
    (notes.panes.list
      ? ''
      : '<button class="edge-tab edge-left only-wide" data-act="pane-list" aria-label="Expand left pane" title="Show the list of notes">»</button>') +
    (notes.panes.details
      ? ''
      : '<button class="edge-tab edge-right only-wide" data-act="pane-details" aria-label="Expand right pane" title="Show properties, links and history">«</button>') +
    `<aside class="side">${paneHide('list')}${continueHtml()}<div class="side-head"><input id="note-filter" class="inp" type="text" placeholder="Filter notes" aria-label="Filter notes" value="${esc(notes.filter)}"></div>` +
    `<div id="note-list" class="note-list">${listHtml()}</div><div id="note-trash">${trashHtml()}</div>${handleHtml()}</aside>` +
    `<section class="main editor-main">${main}</section>` +
    `<aside class="source" id="note-side">${sideHtml()}</aside></div>`
  );
}

/** Call after the screen's HTML is in the page: puts the live editor into its slot. */
export function afterRender(refocus: boolean): void {
  void refreshTrash();
  const slot = document.getElementById('editor-slot');
  const h = notes.handle;
  if (!slot || !h) return;
  slot.appendChild(h.host);
  const p = notes.pending;
  notes.pending = {};
  if (p.find) {
    if (p.line) h.goToLine(p.line);
    h.selectFirst(p.find, p.line);
  } else if (p.line) h.goToLine(p.line);
  else if (p.offset !== undefined) h.goToOffset(p.offset);
  else if (refocus) h.focus();
  h.setXray(notes.xray);
  if (notes.wantFocus) {
    notes.wantFocus = false;
    h.focus();
  }
  updateHistoryButtons();
  if (notes.versions.length === 0 && notes.path) void refreshVersions();
}

const watched = new WeakSet<HTMLElement>();

/** Call after the Tasks screen's HTML is in the page: puts the editor into the split view's slot, if the view is open. */
export function mountInPane(refocus: boolean): void {
  const slot = document.getElementById('task-editor-slot');
  const h = notes.handle;
  if (!slot || !h) return;
  slot.appendChild(h.host);
  if (!watched.has(h.host)) {
    watched.add(h.host);
    // Tell the Tasks screen when the keyboard leaves the editor, so it can redraw its list then and not while you type.
    h.host.addEventListener('focusout', () => window.setTimeout(() => !h.hasFocus() && notes.onBlur?.(), 0));
  }
  const p = notes.pending;
  notes.pending = {};
  // Putting the cursor on the task's line must not take the keyboard from the list (j and k move through it).
  if (p.line) h.scrollToLine(p.line);
  else if (p.offset !== undefined) h.goToOffset(p.offset);
  if (refocus) h.focus();
  h.setXray(false);
  setStatus(notes.status);
  updateHistoryButtons();
}

/** True if the editor has the keyboard focus, so a redraw can give it back. */
export function hadFocus(): boolean {
  return !!notes.handle && notes.handle.hasFocus();
}

/* ---------- events ---------- */

export function applyProperty(key: string, value: string | null): void {
  const h = notes.handle;
  if (!h) return;
  h.applyText(setFrontmatterField(h.getText(), key, value));
  refreshSide();
}

/** The title box above the note: Enter or leaving it saves the new title, Escape puts the old one back. */
function commitTitle(el: HTMLInputElement): void {
  const h = notes.handle;
  const old = notes.path ? (state.index?.notes.get(notes.path)?.title ?? '') : '';
  const next = el.value.trim();
  if (!h || !next || next === old) {
    el.value = old;
    return;
  }
  const path = notes.path;
  const follows = !!path && isTaskNoteFile(path) && nameFollowsTitle(path, old);
  h.applyText(titleFrontmatter(h.getText(), next));
  refreshSide();
  if (path && follows) void renameFileToTitle(path, next);
}

/** A note that is a task of its own (`type: task` with a status), as opposed to a note with checkboxes in it. */
function isTaskNoteFile(path: string): boolean {
  return !!state.index && state.index.tasks().some((t) => t.kind === 'file' && t.path === path);
}

/** A task note named after its title follows a new title: save the title, rename the file, rewrite the links to it, and reopen the note under its new name. */
async function renameFileToTitle(path: string, title: string): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index) return;
  try {
    await flush();
    const r = await renameToMatchTitle(storage, index, path, title);
    if (!r) return;
    openedRenamed(r.from, r.to);
    notes.handle?.destroy();
    notes.handle = undefined;
    notes.path = undefined;
    await openNote(r.to);
    notes.renamedNotice = { from: r.from, to: r.to, changes: r.changes.map((c) => ({ path: c.path, line: c.line, before: c.before, after: c.after })) };
    refreshBanner();
  } catch (e) {
    await index.scan().catch(() => undefined);
    notes.renamedNotice = { from: path, to: path, changes: [], error: errorMessage(e) };
    refreshBanner();
  }
}

export function titleKey(e: KeyboardEvent): boolean {
  const el = e.target as HTMLInputElement;
  if (el.id !== 'note-title') return false;
  if (e.key === 'Enter') {
    e.preventDefault();
    commitTitle(el);
    notes.handle?.focus();
    return true;
  }
  if (e.key === 'Escape') {
    el.value = (notes.path ? state.index?.notes.get(notes.path)?.title : '') ?? '';
    notes.handle?.focus();
    return true;
  }
  return false;
}

export function input(e: Event): boolean {
  const t = e.target as HTMLElement;
  if (t.id === 'note-filter') {
    notes.filter = (t as HTMLInputElement).value;
    notes.listPages = 1;
    const list = document.getElementById('note-list');
    if (list) list.innerHTML = listHtml();
    return true;
  }
  return false;
}

/** Arrange the list of notes (Folders, A to Z, Changed, Type), and remember the choice in this browser. */
function setNoteSort(v: NoteSort): void {
  notes.sort = v;
  notes.listPages = 1;
  try {
    localStorage.setItem('plainfile.notesort2', v);
  } catch {
    /* the choice just is not remembered */
  }
  const list = document.getElementById('note-list');
  if (list) list.innerHTML = listHtml();
}

export function change(e: Event): boolean {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  if (t.id === 'note-sort') {
    setNoteSort(t.value as NoteSort);
    return true;
  }
  if (t.id === 'note-title') {
    commitTitle(t as HTMLInputElement);
    return true;
  }
  if (t.id === 'prop-type') {
    const h = notes.handle;
    if (h && t.value) {
      h.applyText(retypeText(h.getText(), t.value));
      refreshSide();
    }
    return true;
  }
  if (t.id === 'prop-status') {
    applyProperty('status', t.value);
    return true;
  }
  if (t.id === 'prop-series') {
    const v = t.value.trim();
    applyProperty('series', v ? (/^[\w][^:#]*$/.test(v) ? v : JSON.stringify(v)) : null);
    return true;
  }
  if (t.id === 'prop-previous') {
    const idx = state.index;
    applyProperty('previous', t.value && idx && notes.path ? JSON.stringify(`[[${bestLinkTarget(idx, notes.path, t.value)}]]`) : null);
    return true;
  }
  if (t.id === 'prop-priority') {
    applyProperty('priority', t.value || null);
    return true;
  }
  if (t.id === 'prop-due' && t.value) {
    applyProperty('due', t.value);
    return true;
  }
  return false;
}

/** The "Add to a project" form in the properties panel. The name must be a project that exists. */
/** Add the person typed in the Properties panel to `people:`, as the same hyphenated name a quick add writes. */
export function addPerson(): void {
  const h = notes.handle;
  const input = document.getElementById('prop-person') as HTMLInputElement | null;
  if (!h || !notes.path || !input) return;
  const name = input.value
    .trim()
    .replace(/^@/, '')
    .replace(/[,\s]+$/, '')
    .replace(/\s+/g, '-');
  if (!name) return;
  h.applyText(addFrontmatterListItem(h.getText(), 'people', name));
  refreshSide();
  document.getElementById('prop-person')?.focus();
}

/** Add the tag typed in the Properties panel to the `tags:` list, without the `#`, and with dashes for spaces (a tag has no spaces). */
export function addTag(): void {
  const h = notes.handle;
  const input = document.getElementById('prop-tag') as HTMLInputElement | null;
  if (!h || !notes.path || !input) return;
  const name = input.value
    .trim()
    .replace(/^#+/, '')
    .replace(/[,\s]+$/, '')
    .replace(/\s+/g, '-');
  if (!name) return;
  h.applyText(addFrontmatterListItem(h.getText(), 'tags', name));
  refreshSide();
  document.getElementById('prop-tag')?.focus();
}

export function addProject(): void {
  const h = notes.handle;
  const input = document.getElementById('prop-project') as HTMLInputElement | null;
  if (!h || !notes.path || !input || !state.index) return;
  const typed = input.value.trim().replace(/^\+/, '');
  if (!typed) return;
  const project = findProject(listProjects(state.index), typed);
  if (!project) {
    notes.status = `No project called “${typed}”. Make one from + New.`;
    setStatus(notes.status);
    return;
  }
  const name = projectRef(project).name;
  const now = noteProjects(parseNote(notes.path, h.getText(), { mtime: 0, size: 0 }));
  if (!now.some((x) => x.toLowerCase() === name.toLowerCase())) h.applyText(setProjects(h.getText(), [...now, name]));
  refreshSide();
  document.getElementById('prop-project')?.focus();
}

/** Reads the open note's saved versions and redraws the side panel. */
async function refreshVersions(): Promise<void> {
  await loadVersions();
  refreshSide();
}

export async function restoreVersion(path: string): Promise<void> {
  await restoreVersionText(path);
  refreshSide();
}

export async function doDelete(trash: boolean): Promise<void> {
  await deleteOpenNote(trash, refreshBanner);
}

export async function restoreFromTrash(trashPath: string): Promise<void> {
  await restoreTrashed(trashPath, openNote);
}
