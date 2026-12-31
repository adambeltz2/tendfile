import { adoptLegacyDir, appDir, legacyAppDir } from './app-data';
import { ExistsError, type FileEntry, type VaultStorage } from './storage';

/**
 * A local safety net. Before the app overwrites a note, the previous content is kept in
 * `.tendfile/history/<note path>/` so a mistake can be undone even after the note is closed.
 * The first save in a session always keeps one, then at most one every few minutes, and only the
 * newest 30 per note are kept. Snapshots live in a hidden folder, so they are not part of the vault.
 */
export const HISTORY_DIR = appDir('history');
export const KEEP_VERSIONS = 30;
export const SNAPSHOT_GAP_MS = 5 * 60 * 1000;

export interface Version {
  /** Where the snapshot is stored. */
  path: string;
  notePath: string;
  /** When it was taken, e.g. 2026-11-21T04-12-00 (UTC). */
  stamp: string;
  size: number;
}

export const versionDir = (notePath: string): string => `${HISTORY_DIR}/${encodeURIComponent(notePath)}`;

export function stampNow(d: Date = new Date()): string {
  return d.toISOString().slice(0, 19).replace(/:/g, '-');
}

/** The moment a stamp such as 2026-11-21T04-12-00 names. */
export function stampToDate(stamp: string): Date {
  return new Date(`${stamp.slice(0, 10)}T${stamp.slice(11, 19).replace(/-/g, ':')}Z`);
}

export function shouldSnapshot(lastAt: number | undefined, now: number, gap: number = SNAPSHOT_GAP_MS): boolean {
  return lastAt === undefined || now - lastAt >= gap;
}

/** Saved versions of a note, newest first. */
export async function listVersions(storage: VaultStorage, notePath: string): Promise<Version[]> {
  const dir = versionDir(notePath);
  // Versions kept by an older release are under `.plainfile/`: bring them across the first time this note is looked at.
  await adoptLegacyDir(storage, legacyAppDir(`history/${encodeURIComponent(notePath)}`), dir);
  const out: (Version & { n: number })[] = [];
  for (const f of await storage.listDir(dir)) {
    const m = /\/(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})(?:-(\d+))?\.md$/.exec(f.path);
    if (m) out.push({ path: f.path, notePath, stamp: m[1] as string, size: f.size, n: Number(m[2] ?? 1) });
  }
  // Same second: the one with the higher number was taken later.
  return out.sort((a, b) => b.stamp.localeCompare(a.stamp) || b.n - a.n).map(({ n: _n, ...v }) => v);
}

/**
 * Carry a note's saved versions to its new path after a move or rename, so Version history still shows them.
 * Best effort, like all of history: a version that cannot be copied is left behind, and nothing here ever throws.
 */
export async function moveHistory(storage: VaultStorage, from: string, to: string): Promise<void> {
  if (from === to) return;
  try {
    const dest = versionDir(to);
    for (const v of await listVersions(storage, from)) {
      try {
        const content = await storage.read(v.path);
        await storage.create(`${dest}/${v.path.split('/').pop()}`, content);
        await storage.remove(v.path, (await storage.stat(v.path)).mtime);
      } catch {
        /* leave this one where it is */
      }
    }
  } catch {
    /* history is a safety net, not part of the move */
  }
}

export function readVersion(storage: VaultStorage, v: Version): Promise<string> {
  return storage.read(v.path);
}

/**
 * Keep `content` as a version of the note. Does nothing if it is identical to the newest one.
 * Returns true if a snapshot was written.
 */
export async function snapshot(
  storage: VaultStorage,
  notePath: string,
  content: string,
  stamp: string = stampNow(),
  keep: number = KEEP_VERSIONS,
): Promise<boolean> {
  const existing = await listVersions(storage, notePath);
  const newest = existing[0];
  if (newest && (await storage.read(newest.path)) === content) return false;
  const dir = versionDir(notePath);
  for (let n = 1; n < 1000; n++) {
    try {
      await storage.create(`${dir}/${stamp}${n === 1 ? '' : `-${n}`}.md`, content);
      break;
    } catch (e) {
      if (!(e instanceof ExistsError)) throw e;
    }
  }
  const all = await listVersions(storage, notePath);
  for (const old of all.slice(keep)) {
    try {
      await storage.remove(old.path, (await storage.stat(old.path)).mtime);
    } catch {
      /* an old snapshot that will not go is harmless */
    }
  }
  return true;
}

/**
 * Overwrite a note and keep what it said before as a version, without making the save wait for the version. The snapshot is started
 * first and runs at the same time as the write (it works from `before`, not from the file, so it does not depend on the write), so a
 * save costs the longer of the two instead of both. That matters on Dropbox, where each request is a round trip and a snapshot is
 * several requests. `snapshot` settles to true when a version was written, false when none was needed or it could not be (history is
 * a safety net and never fails a save). It is also false when `takeSnapshot` is off.
 */
export async function writeWithHistory(
  storage: VaultStorage,
  path: string,
  text: string,
  expectedMtime: number,
  before: string,
  takeSnapshot: boolean,
): Promise<{ entry: FileEntry; snapshot: Promise<{ done: boolean; ok: boolean }> }> {
  const snap = takeSnapshot
    ? snapshot(storage, path, before).then(
        () => ({ done: true, ok: true }),
        () => ({ done: true, ok: false }),
      )
    : Promise.resolve({ done: false, ok: true });
  const entry = await storage.write(path, text, expectedMtime);
  return { entry, snapshot: snap };
}
