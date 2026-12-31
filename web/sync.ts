import type { VaultStorage } from '../src/storage';

/**
 * Two windows of the app on the same folder (the main one and the pop-out Tasks window) keep each other up to date. Every write
 * a window makes is announced on a `BroadcastChannel`, naming the notes it touched, and the other window reads just those notes again.
 * The announcement carries no text of any note. It never leaves the browser, and a browser without `BroadcastChannel` simply
 * does without: each window still checks the folder when you come back to it, and every write is still guarded by the file's modified time.
 */
const CHANNEL = 'tendfile-sync';

export type SyncMessage =
  | { k: 'changed'; vault: string; paths: string[]; removed: boolean }
  | { k: 'open'; vault: string; path: string; line?: number; id: string }
  | { k: 'opened'; id: string };

let channel: BroadcastChannel | undefined;
function open(): BroadcastChannel | undefined {
  if (channel) return channel;
  if (typeof BroadcastChannel === 'undefined') return undefined;
  channel = new BroadcastChannel(CHANNEL);
  (channel as { unref?: () => void }).unref?.(); // in a test run, the open channel must not keep the process alive
  return channel;
}

export function post(m: SyncMessage): void {
  try {
    open()?.postMessage(m);
  } catch {
    /* a closed channel or a browser that refuses: the windows still catch up when you come back to them */
  }
}

export function listen(fn: (m: SyncMessage) => void): void {
  open()?.addEventListener('message', (e: MessageEvent<SyncMessage>) => {
    if (e.data && typeof e.data === 'object' && 'k' in e.data) fn(e.data);
  });
}

/** Notes the app keeps for itself (history, trash, templates) sit in hidden folders and are not part of what a window shows. */
export function isVisibleNote(path: string): boolean {
  return path.endsWith('.md') && !path.split('/').some((p) => p.startsWith('.'));
}

/**
 * The folder's storage, with every write announced afterwards. Reads pass straight through, so this is the only change a window
 * makes to how it reaches the folder. A failed write throws before anything is announced.
 */
export function announcing(inner: VaultStorage, vault: string): VaultStorage {
  const tell = (paths: string[], removed = false): void => {
    const seen = paths.filter(isVisibleNote);
    if (seen.length || removed) post({ k: 'changed', vault, paths: seen, removed });
  };
  const s: VaultStorage = {
    list: (o) => inner.list(o),
    stat: (p) => inner.stat(p),
    read: (p) => inner.read(p),
    listDir: (d) => inner.listDir(d),
    readBinary: (p) => inner.readBinary(p),
    remove: async (p, m) => {
      await inner.remove(p, m);
      tell([p], true);
    },
    create: async (p, c) => {
      const r = await inner.create(p, c);
      tell([p]);
      return r;
    },
    createBinary: (p, b) => inner.createBinary(p, b),
    write: async (p, c, m) => {
      const r = await inner.write(p, c, m);
      tell([p]);
      return r;
    },
    createFolder: async (p) => {
      await inner.createFolder(p);
      tell([], true);
    },
  };
  if (inner.removeEmptyFolders) {
    const f = inner.removeEmptyFolders.bind(inner);
    s.removeEmptyFolders = async (d) => {
      await f(d);
      tell([], true);
    };
  }
  return s;
}

/** Gathers announcements for a moment, then hands over the notes to read again, or says the folder needs reading in full. */
export function collect(run: (paths: string[], full: boolean) => void, wait = 250, limit = 20): (m: Extract<SyncMessage, { k: 'changed' }>) => void {
  const paths = new Set<string>();
  let full = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (m) => {
    for (const p of m.paths) paths.add(p);
    if (m.removed) full = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      const list = [...paths];
      const all = full || list.length > limit;
      paths.clear();
      full = false;
      run(list, all);
    }, wait);
  };
}
