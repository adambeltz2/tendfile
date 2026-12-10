import { cleanFolder } from './move';
import type { VaultIndex } from './index';
import type { VaultStorage } from './storage';

/**
 * Make a folder. A folder is only a place to keep files, but it is real: it exists, shows in the folder list and stays
 * when it is empty. Nothing is written inside it, and no note changes.
 *
 * The name is cleaned the way a Move destination is (no `..`, no hidden names, no characters a file system refuses).
 * Returns the folder's path, and whether it was new. A file with that name raises `ExistsError`.
 */
export async function makeFolder(storage: VaultStorage, index: VaultIndex, raw: string): Promise<{ path: string; created: boolean }> {
  const path = cleanFolder(raw);
  if (!path) throw new Error('Give the folder a name.');
  const existed = index.allFolders().includes(path);
  await storage.createFolder(path);
  index.addFolder(path);
  return { path, created: !existed };
}
