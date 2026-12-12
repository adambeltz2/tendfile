import { bestLinkTarget } from '../src/fixes';
import { pinnedLine, pinToTopic } from '../src/topicpin';
import { addMissingColonSpaces } from '../src/fmfix';
import { listTrash, purgeTrashItem } from '../src/delete';
import { fullPath } from '../src/filepath';
import { addDefaultFrontmatter, addFrontmatterListItem, removeFrontmatterListItem, setProjects } from '../src/frontmatter';
import { readVersion } from '../src/history';
import { parseNote } from '../src/parse';
import { noteProjects } from '../src/projects';
import { errorMessage, render, state, today } from './store';
import { notes, setStatus } from './notes-state';
import { refreshTrash } from './notes-trash';
import { updateHistoryButtons } from './notes-history';
import {
  applyProperty,
  baseKey,
  copyFilePath,
  copyText,
  createLinked,
  doDelete,
  closeNote,
  flush,
  keepUnsavedAsCopy,
  keepUnsavedAsVersion,
  listHtml,
  toggleOpenedAll,
  openNote,
  refreshBanner,
  refreshSide,
  restoreFromTrash,
  restoreVersion,
  save,
} from './notes';
import { treeClick } from './folder-tree';

/** Everything pressed in the Notes screen (the editor's header, the panels, the list): one switch on what was clicked. Returns true when it handled the click. */
export async function click(target: HTMLElement): Promise<boolean> {
  if (treeClick(target)) return true;
  const item = target.closest<HTMLElement>('[data-note]')?.dataset.note;
  if (item) {
    await openNote(item);
    return true;
  }
  const ff = target.closest<HTMLElement>('[data-folder-filter]')?.dataset.folderFilter;
  if (ff) {
    notes.filter = `${ff}/`;
    render();
    return true;
  }
  const act = target.closest<HTMLElement>('[data-act]');
  switch (act?.dataset.act) {
    case 'xray':
      notes.xray = !notes.xray;
      notes.handle?.setXray(notes.xray);
      act.setAttribute('aria-pressed', String(notes.xray));
      return true;
    case 'yaml':
      notes.yaml = !notes.yaml;
      refreshSide();
      return true;
    case 'add-frontmatter': {
      const h = notes.handle;
      if (!h || !notes.path) return true;
      const note = parseNote(notes.path, h.getText(), { mtime: 0, size: 0 });
      h.applyText(addDefaultFrontmatter(h.getText(), note.title, today()));
      refreshSide();
      return true;
    }
    case 'fix-colon': {
      const h = notes.handle;
      if (!h || !notes.path) return true;
      h.applyText(addMissingColonSpaces(h.getText()));
      refreshSide();
      return true;
    }
    case 'topic-pin': {
      const h = notes.handle;
      const idx = state.index;
      const text = act.dataset.text ?? '';
      const meeting = act.dataset.meeting ?? '';
      if (!h || !notes.path || !idx || !text || !meeting) return true;
      const before = h.getText();
      const next = pinToTopic(before, pinnedLine(text, bestLinkTarget(idx, notes.path, meeting)));
      if (next === before) {
        setStatus('Already pinned to Decisions.');
        return true;
      }
      h.applyText(next);
      setStatus('Pinned to Decisions. Undo takes it back.');
      refreshSide();
      return true;
    }
    case 'topic-claim': {
      const h = notes.handle;
      if (!h || !notes.path || !act.dataset.tag) return true;
      h.applyText(addFrontmatterListItem(h.getText(), 'tags', act.dataset.tag));
      refreshSide();
      return true;
    }
    case 'person-remove': {
      const h = notes.handle;
      if (!h || !notes.path) return true;
      h.applyText(removeFrontmatterListItem(h.getText(), 'people', act.dataset.name ?? ''));
      refreshSide();
      return true;
    }
    case 'copy-path':
      await copyFilePath();
      return true;
    case 'path-save': {
      const v = (document.getElementById('vault-base') as HTMLInputElement | null)?.value.trim() ?? '';
      if (!v) return true;
      try {
        localStorage.setItem(baseKey(), v);
      } catch {
        /* it is just not remembered */
      }
      notes.pathPrompt = false;
      refreshBanner();
      if (notes.path) await copyText(fullPath(v, notes.path), 'the file path');
      return true;
    }
    case 'path-relative':
      notes.pathPrompt = false;
      refreshBanner();
      if (notes.path) await copyText(notes.path, 'the path inside the folder');
      return true;
    case 'path-cancel':
      notes.pathPrompt = false;
      refreshBanner();
      return true;
    case 'project-remove': {
      const h = notes.handle;
      if (!h || !notes.path) return true;
      const now = noteProjects(parseNote(notes.path, h.getText(), { mtime: 0, size: 0 }));
      h.applyText(
        setProjects(
          h.getText(),
          now.filter((x) => x.toLowerCase() !== (act.dataset.name ?? '').toLowerCase()),
        ),
      );
      refreshSide();
      return true;
    }
    case 'add-prop':
      applyProperty(act.dataset.key ?? '', act.dataset.val ?? '');
      return true;
    case 'opened-more': {
      toggleOpenedAll();
      const list = document.getElementById('note-list');
      if (list) list.innerHTML = listHtml();
      return true;
    }
    case 'notes-more': {
      notes.listPages += 1;
      const list = document.getElementById('note-list');
      if (list) list.innerHTML = listHtml();
      return true;
    }
    case 'note-undo':
      notes.handle?.undo();
      updateHistoryButtons();
      return true;
    case 'note-redo':
      notes.handle?.redo();
      updateHistoryButtons();
      return true;
    case 'focus-toggle':
      notes.focus = !notes.focus;
      notes.peek = undefined;
      notes.wantFocus = true;
      render();
      return true;
    case 'toc-toggle':
      notes.tocOpen = !notes.tocOpen;
      refreshSide();
      return true;
    case 'toc-go':
      notes.handle?.goToLine(Number(act.dataset.line));
      return true;
    case 'history-toggle':
      notes.sideTab = 'history';
      refreshSide();
      return true;
    case 'side-tab': {
      const t = act.dataset.tab;
      if (t === 'props' || t === 'links' || t === 'history' || t === 'context') notes.sideTab = t;
      refreshSide();
      return true;
    }
    case 'people-all':
      notes.peopleAll = notes.peopleAll === notes.path ? undefined : notes.path;
      refreshSide();
      return true;
    case 'ver-compare': {
      const p = act.dataset.ver ?? '';
      const v = notes.versions.find((x) => x.path === p);
      if (notes.compare?.path === p) notes.compare = undefined;
      else if (v && state.storage) notes.compare = { path: p, text: await readVersion(state.storage, v) };
      refreshSide();
      return true;
    }
    case 'ver-restore':
      await restoreVersion(act.dataset.ver ?? '');
      return true;
    case 'note-close':
      await closeNote();
      render();
      return true;
    case 'delete-note':
      await flush();
      notes.confirmDelete = 'trash';
      refreshBanner();
      return true;
    case 'delete-cancel':
      notes.confirmDelete = undefined;
      refreshBanner();
      return true;
    case 'delete-perm':
      notes.confirmDelete = 'permanent';
      refreshBanner();
      return true;
    case 'delete-trash':
      await doDelete(true);
      return true;
    case 'delete-perm-yes':
      await doDelete(false);
      return true;
    case 'undo-delete':
      if (notes.lastDeleted?.trashPath) await restoreFromTrash(notes.lastDeleted.trashPath);
      return true;
    case 'trash-toggle':
      notes.trashOpen = !notes.trashOpen;
      notes.purgeArm = undefined;
      await refreshTrash();
      return true;
    case 'trash-restore':
      await restoreFromTrash(act.dataset.trash ?? '');
      return true;
    case 'trash-purge': {
      const tp = act.dataset.trash ?? '';
      if (notes.purgeArm !== tp) {
        notes.purgeArm = tp;
        await refreshTrash();
        return true;
      }
      const item = state.storage ? (await listTrash(state.storage)).find((i) => i.trashPath === tp) : undefined;
      if (item && state.storage) await purgeTrashItem(state.storage, item).catch((e) => (state.error = `Could not delete it. ${errorMessage(e)}`));
      notes.purgeArm = undefined;
      await refreshTrash();
      return true;
    }
    case 'pane-list':
    case 'pane-details': {
      if (notes.focus) {
        // In focus mode the panels are hidden, so these buttons show one over the note, and a second press closes it.
        const want = act.dataset.act === 'pane-list' ? 'list' : 'details';
        notes.peek = notes.peek === want ? undefined : want;
        render();
        return true;
      }
      if (act.dataset.act === 'pane-list') notes.panes.list = !notes.panes.list;
      else notes.panes.details = !notes.panes.details;
      try {
        localStorage.setItem('plainfile.panes', JSON.stringify(notes.panes));
      } catch {
        /* the choice just is not remembered */
      }
      render();
      return true;
    }
    case 'link-create':
      await createLinked();
      return true;
    case 'link-cancel':
      notes.missingLink = undefined;
      refreshBanner();
      return true;
    case 'note-keep-both': {
      const p = notes.path;
      try {
        const copy = await keepUnsavedAsCopy();
        window.clearTimeout(notes.timer);
        notes.handle?.destroy();
        notes.handle = undefined;
        notes.conflict = false;
        if (p) await openNote(p);
        if (copy) setStatus(`Your edits are saved as ${copy}`);
      } catch (e) {
        state.error = `Could not keep both. ${errorMessage(e)}`;
        render();
      }
      return true;
    }
    case 'note-reload': {
      const p = notes.path;
      await keepUnsavedAsVersion();
      window.clearTimeout(notes.timer);
      notes.handle?.destroy();
      notes.handle = undefined;
      notes.conflict = false;
      if (p) await openNote(p);
      return true;
    }
    case 'note-overwrite': {
      const { storage } = state;
      if (storage && notes.path) {
        notes.mtime = (await storage.stat(notes.path)).mtime;
        notes.conflict = false;
        notes.missing = false;
        refreshBanner();
        await save();
      }
      return true;
    }
  }
  return false;
}
