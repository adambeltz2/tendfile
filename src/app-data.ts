import { ExistsError, type VaultStorage } from './storage';

/**
 * Where the app keeps its own files inside a vault (history, trash, templates). It was `.plainfile/` until the app was renamed
 * tendfile. Anything still under the old folder is read from there and moved across, so nothing is lost and nothing needs doing by hand:
 *
 * - a folder is adopted the first time something looks in it (a note's history, the trash, the template folder), and
 * - once per vault on each device, a quiet sweep adopts the history of every note (the caller remembers that it has run, on the device,
 *   so the vault itself gets no extra file).
 *
 * Moving is copy, check, then remove the old file; a file that cannot be moved stays where it is and is tried again next time.
 * None of this ever throws: it is a tidy-up, not part of any save.
 */
export const APP_DIR = '.tendfile';
export const LEGACY_APP_DIR = '.plainfile';

const adopted = new WeakMap<VaultStorage, Set<string>>();

const isText = (path: string): boolean => /\.(md|txt)$/i.test(path);

/** Move one file to a new path. Returns true if the old file is gone afterwards. */
async function moveFile(storage: VaultStorage, from: string, to: string, mtime: number): Promise<boolean> {
  try {
    if (isText(from)) await storage.create(to, await storage.read(from));
    else await storage.createBinary(to, await storage.readBinary(from));
  } catch (e) {
    if (!(e instanceof ExistsError)) return false;
    // Already there. Only drop the old copy if it says exactly the same; two different files with one name are both kept.
    try {
      if (!isText(from) || (await storage.read(from)) !== (await storage.read(to))) return false;
    } catch {
      return false;
    }
  }
  try {
    await storage.remove(from, mtime);
    return true;
  } catch {
    return false;
  }
}

/**
 * Move the files directly inside `legacyDir` to `dir` (same names). Done once per folder per session. Returns how many were moved.
 * A missing folder is simply empty.
 */
export async function adoptLegacyDir(storage: VaultStorage, legacyDir: string, dir: string): Promise<number> {
  let seen = adopted.get(storage);
  if (!seen) adopted.set(storage, (seen = new Set()));
  if (seen.has(legacyDir)) return 0;
  seen.add(legacyDir);
  let moved = 0;
  try {
    const files = await storage.listDir(legacyDir);
    for (const f of files) {
      if (await moveFile(storage, f.path, `${dir}/${f.path.slice(legacyDir.length + 1)}`, f.mtime)) moved++;
    }
    if (files.length && moved === files.length) await storage.removeEmptyFolders?.(legacyDir);
  } catch {
    /* tried again next time */
  }
  return moved;
}

/** The old and new place for one of the app's folders, such as `trash` or `history/<encoded note path>`. */
export const appDir = (sub: string): string => `${APP_DIR}/${sub}`;
export const legacyAppDir = (sub: string): string => `${LEGACY_APP_DIR}/${sub}`;

/**
 * The sweep: adopt the trash, the templates and the history of every note in `notePaths`, and tidy away the old folders if they are
 * now empty. Returns how many files were moved. The history of a note that is no longer in the vault is adopted the first time that
 * note is looked at, if it ever comes back. Idempotent, so running it again only finds what an older release wrote since.
 */
export async function migrateAppData(storage: VaultStorage, notePaths: string[], concurrency = 6): Promise<number> {
  let moved = 0;
  moved += await adoptLegacyDir(storage, legacyAppDir('trash'), appDir('trash'));
  moved += await adoptLegacyDir(storage, legacyAppDir('templates'), appDir('templates'));
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < notePaths.length) {
      const path = notePaths[next++] as string;
      const enc = encodeURIComponent(path);
      const n = await adoptLegacyDir(storage, legacyAppDir(`history/${enc}`), appDir(`history/${enc}`));
      moved += n; // not `moved += await …`: the other workers add to `moved` while this one waits
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, notePaths.length) }, worker));
  try {
    await storage.removeEmptyFolders?.(LEGACY_APP_DIR);
  } catch {
    /* an empty folder left behind is harmless */
  }
  return moved;
}
