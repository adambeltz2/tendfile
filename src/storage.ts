/**
 * The only way the core touches files. Browser mode (File System Access API),
 * server mode and the in-memory test store all implement this interface, so the
 * parser, index and write-back code never know which one they are running on.
 *
 * Paths are always vault-relative with forward slashes, e.g. "projects/a/b.md".
 */
export interface FileEntry {
  path: string;
  /** Last-modified time in ms. Compared for equality, never interpreted. */
  mtime: number;
  size: number;
}

export interface ListProgress {
  /** Files seen so far while walking the folders. */
  found: number;
  /** Files whose size and modified time have been read. Reaches `found` when the walk is done. */
  checked: number;
}

export interface ListOptions {
  /** Called for a file or folder that could not be looked at (a name the system refuses, no permission). It is left out. */
  onSkip?: (path: string, reason: string) => void;
  /** How many files and folders were left out because their names start with a dot (such as `.git`), for explaining an empty result. */
  onHidden?: (count: number) => void;
  onProgress?: (p: ListProgress) => void;
  /**
   * Called once, when the listing is done, with every visible folder (vault-relative, forward slashes, no trailing slash),
   * empty ones included. Folders whose names start with a dot are left out, as they are from the files. A folder stays
   * listed after its last file is removed, as it does on a real file system.
   */
  onFolders?: (folders: string[]) => void;
  signal?: AbortSignal;
}

export interface VaultStorage {
  /**
   * Every visible file in the vault (not just markdown). Hidden folders are skipped.
   * Big folders are slow, so a listing can report progress and be cancelled.
   */
  list(opts?: ListOptions): Promise<FileEntry[]>;
  stat(path: string): Promise<FileEntry>;
  read(path: string): Promise<string>;
  /** Direct child files of a folder, including hidden ones. Empty if the folder does not exist. */
  listDir(dir: string): Promise<FileEntry[]>;
  /** Delete a file. Throws ConflictError if it changed since `expectedMtime`. */
  remove(path: string, expectedMtime: number): Promise<void>;
  /** Create a new file and any missing folders. Throws ExistsError if the file is already there. */
  create(path: string, content: string): Promise<FileEntry>;
  /** A file's bytes, for images and other attachments. */
  readBinary(path: string): Promise<Uint8Array>;
  /** Create a new file from bytes (a pasted image, say) and any missing folders. Throws ExistsError if it is already there. */
  createBinary(path: string, bytes: Uint8Array): Promise<FileEntry>;
  /**
   * Replace a file's content. Must throw ConflictError if the file's current
   * mtime differs from `expectedMtime`, so an edit made elsewhere is never overwritten.
   */
  write(path: string, content: string, expectedMtime: number): Promise<FileEntry>;
  /**
   * Create a folder and any missing parents. Does nothing if the folder is already there. Throws ExistsError if a file
   * has that name. An empty folder is real: it is listed (`onFolders`) and survives until someone removes it.
   */
  createFolder(path: string): Promise<void>;
  /**
   * Optional. Remove a folder and any folders under it, but only the ones that are completely empty, so nothing is
   * ever deleted. Used after a folder's files have moved elsewhere. Adapters whose folders are implicit leave it out.
   */
  removeEmptyFolders?(dir: string): Promise<void>;
}

export class ConflictError extends Error {
  constructor(public path: string) {
    super(`${path} changed on disk since it was read`);
    this.name = 'ConflictError';
  }
}

export class ExistsError extends Error {
  constructor(public path: string) {
    super(`${path} already exists`);
    this.name = 'ExistsError';
  }
}

export function isMarkdown(path: string): boolean {
  return path.toLowerCase().endsWith('.md');
}
