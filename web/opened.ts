import { liveOpened, OPENED_MAX, parseOpened, recordOpened, remapOpened, type Opened } from '../src/recent-opened';
import { emptyTrail, moveTo, remapTrail, stopFrom, visit, type Trail } from '../src/note-trail';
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

/** The notes opened in this sitting, in order, for ‹ and ›. Kept in memory: a new tab starts a new trail. */
let trail: Trail = emptyTrail();
let stepping = false;

/** A note was shown in the editor. */
export function noteOpened(path: string): void {
  write(recordOpened(read(), path, Date.now()));
  if (!stepping) trail = visit(trail, path);
}

const exists = (p: string): boolean => !!state.index?.notes.has(p);
/** Is there a note to step to, back (-1) or forward (+1)? */
export function canStep(dir: -1 | 1): boolean {
  return stopFrom(trail, dir, exists) !== undefined;
}
/** Open the note before (-1) or after (+1) this one in the trail. Returns false when there is none. */
export async function stepNote(dir: -1 | 1, open: (path: string) => Promise<void>): Promise<boolean> {
  const i = stopFrom(trail, dir, exists);
  if (i === undefined) return false;
  const path = trail.paths[i] as string;
  stepping = true;
  try {
    trail = moveTo(trail, i);
    await open(path);
  } finally {
    stepping = false;
  }
  return true;
}

/** For tests: forget the trail. */
export function resetTrail(): void {
  trail = emptyTrail();
}

/** A note or a folder was renamed or moved in the app: the list follows it. */
export function openedRenamed(from: string, to: string): void {
  write(remapOpened(read(), from, to));
  trail = remapTrail(trail, from, to);
}

/** The opened notes that are still notes, newest first. */
export function openedNotes(): Opened[] {
  const idx = state.index;
  return idx ? liveOpened(read(), (p) => idx.notes.has(p)) : [];
}
