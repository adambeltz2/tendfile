import { liveOpened, OPENED_MAX, parseOpened, recordOpened, remapOpened, type Opened } from '../src/recent-opened';
import { state } from './store';

/**
 * The notes opened in this browser, for each folder: the last few, newest first. It is kept in the browser and nothing is
 * written into the notes. It feeds the Go to… box and the Recently opened section of the Notes list.
 */
const key = (): string => `plainfile:opened:${state.name}`;

function read(): Opened[] {
  try {
    return parseOpened(localStorage.getItem(key()));
  } catch {
    return [];
  }
}

function write(list: Opened[]): void {
  try {
    localStorage.setItem(key(), JSON.stringify(list.slice(0, OPENED_MAX)));
  } catch {
    // Private windows may refuse. The list is only a convenience.
  }
}

/** A note was shown in the editor. */
export function noteOpened(path: string): void {
  write(recordOpened(read(), path, Date.now()));
}

/** A note or a folder was renamed or moved in the app: the list follows it. */
export function openedRenamed(from: string, to: string): void {
  write(remapOpened(read(), from, to));
}

/** The opened notes that are still notes, newest first. */
export function openedNotes(): Opened[] {
  const idx = state.index;
  return idx ? liveOpened(read(), (p) => idx.notes.has(p)) : [];
}
