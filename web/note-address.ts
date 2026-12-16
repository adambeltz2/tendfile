import { noteHash, parseNoteHash } from '../src/note-address';

/**
 * The note you are on is in the address bar (`#/note/<path>`), so the browser's Back and Forward step through the notes you opened,
 * a reload comes back to the same note, and the address can be bookmarked. It names a note, not a place on disk, and the part after
 * `#` never leaves the browser. An address held in the bar while no folder is open waits, and is acted on once one is.
 */
export interface AddressHost {
  /** The note shown in the Notes screen right now, if that is what is on screen. */
  shown(): string | undefined;
  /** Whether a folder is open and ready (not loading). */
  ready(): boolean;
  has(path: string): boolean;
  open(path: string): Promise<void>;
  /** Called once when the first folder is opened, to act on an address that was waiting. */
  onFirstVault(fn: () => void): void;
}

let host: AddressHost | undefined;
/** The address last agreed with the bar. Only a change from it writes to the history, so Back is never undone by a redraw. */
let last = '';
/** An address that was in the bar when the page loaded, waiting for a folder to be opened. */
let waiting = parseNoteHash(location.hash);

export function installAddress(h: AddressHost): void {
  host = h;
  last = waiting ? location.hash : '';
  window.addEventListener('popstate', () => {
    if (!host?.ready() || waiting) return;
    const path = parseNoteHash(location.hash);
    if (path && host.has(path)) {
      last = location.hash;
      if (host.shown() !== path) void host.open(path);
    } else last = desired(); // Back to an address with no note: stay where you are, and do not write the note back into the bar.
  });
  h.onFirstVault(() => {
    const path = waiting;
    if (!path) return;
    waiting = undefined;
    if (host?.has(path)) void host.open(path);
    else {
      last = '';
      history.replaceState(null, '', location.pathname + location.search); // That note is not in this folder: drop the address quietly.
    }
  });
}

function desired(): string {
  const p = host?.shown();
  return p ? noteHash(p) : '';
}

/** Called after every draw: make the bar say which note is shown. A new note adds a history entry; leaving the notes adds one too. */
export function syncAddress(): void {
  if (!host?.ready() || waiting) return;
  const want = desired();
  if (want === last) return;
  last = want;
  if (location.hash === want || (!want && !parseNoteHash(location.hash))) return;
  history.pushState(null, '', location.pathname + location.search + want);
}
