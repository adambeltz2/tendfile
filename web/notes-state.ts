import type { TrashItem } from '../src/delete';
import type { LineChange } from '../src/diff';
import type { Version } from '../src/history';
import type { EditorHandle } from './editor';
import type { NoteSort } from '../src/notelist';

/** Where to put the cursor when a note opens. */
export interface At {
  line?: number;
  offset?: number;
  /** A word to select once the note is open, such as the one a search matched. */
  find?: string;
  /** The Tasks pane is small, so the frontmatter starts folded there (the Notes screen shows it open). */
  foldProperties?: boolean;
}

function loadPanes(): { list: boolean; details: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem('plainfile.panes') ?? 'null') as { list?: boolean; details?: boolean } | null;
    return { list: v?.list !== false, details: v?.details !== false };
  } catch {
    return { list: true, details: true };
  }
}

function loadSort(): NoteSort {
  try {
    const v = localStorage.getItem('plainfile.notesort2');
    return v === 'az' || v === 'changed' || v === 'type' ? v : 'folders';
  } catch {
    return 'folders';
  }
}

export const notes = {
  path: undefined as string | undefined,
  /** The screen this note was opened from (and how far it was scrolled), so Back returns to it exactly. Cleared when you choose a screen from the header. */
  cameFrom: undefined as undefined | { screen: string; y: number },
  mtime: 0,
  saved: '',
  handle: undefined as EditorHandle | undefined,
  timer: 0,
  sideTimer: 0,
  saving: false,
  conflict: false,
  missing: false,
  status: '',
  diff: undefined as LineChange | undefined,
  xray: false,
  /** In focus mode, the side panel that is showing over the note, if any. */
  peek: undefined as undefined | 'list' | 'details',
  yaml: false,
  filter: '',
  pending: {} as At,
  /** The delete confirmation that is showing: move to trash, or the second step for permanent. */
  /** Which side panels show on a wide screen. Remembered in this browser. */
  panes: loadPanes(),
  confirmDelete: undefined as undefined | 'trash' | 'permanent',
  /** A clicked link to a note that does not exist yet, waiting for Create or Cancel. */
  missingLink: undefined as undefined | { path: string; title: string; content: string },
  /** A delete is in progress, so the buttons say so and cannot be pressed twice. */
  deleting: false,
  /** Called after a save has been written, with the path (the Tasks split view uses it to refresh its list). */
  onSaved: undefined as undefined | ((path: string) => void),
  /** Called when the editor in the Tasks split view loses the keyboard. */
  onBlur: undefined as undefined | (() => void),
  /** Make the checkbox line at this line number its own task note (set by the app, which can save the note and write the new one). */
  makeTask: undefined as undefined | ((line: number) => void),
  /** A task note whose file was renamed to match a new title, for the readout above it. */
  renamedNotice: undefined as
    undefined | { from: string; to: string; changes: { path: string; line: number; before: string; after: string }[]; error?: string },
  lastDeleted: undefined as undefined | { title: string; path: string; trashPath?: string },
  trash: [] as TrashItem[],
  trashOpen: false,
  purgeArm: undefined as string | undefined,
  versions: [] as Version[],
  /** Notes whose frontmatter you folded in Notes, which start folded when you come back to them (this session only). */
  fmClosed: new Set<string>(),
  /** Notes whose frontmatter you opened in the Tasks pane, which starts folded. */
  fmOpen: new Set<string>(),
  /** Which tab of the right-hand panel is showing. */
  sideTab: 'props' as 'props' | 'links' | 'history' | 'context',
  /** The topic note whose Context tab has been shown first once, so choosing another tab after that is respected. */
  contextShownFor: undefined as string | undefined,
  /** The note whose full list of people is showing in Properties (a long list shows the first few and "+N"). */
  peopleAll: undefined as string | undefined,
  /** The Contents list in the side panel: open unless folded away. */
  tocOpen: true,
  lastSnapshotAt: undefined as number | undefined,
  compare: undefined as undefined | { path: string; text: string },
  /** Focus mode: the editor alone, centred, with everything else hidden. */
  focus: false,
  wantFocus: false,
  /** How many notes the list shows. A huge folder would otherwise mean thousands of buttons. */
  listPages: 1,
  /** How the list is arranged. Remembered in this browser. */
  sort: loadSort(),
};

/** The short status next to the note (Saved, Unsaved changes, ...), kept in step with the page. */
export function setStatus(text: string): void {
  notes.status = text;
  const el = document.getElementById('note-status');
  if (el) {
    el.textContent = text;
    el.dataset.state = statusState(text);
  }
}

/** Which small icon goes with the status: a spinner while it saves, a tick once it has. The words stay for screen readers. */
export function statusState(text: string): string {
  return text.startsWith('Saving') ? 'saving' : text === 'Saved' ? 'saved' : '';
}
