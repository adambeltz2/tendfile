import { ConflictError, ExistsError, type FileEntry, type ListOptions, type VaultStorage } from './storage';

/** In-memory vault for tests and demos. */
export class MemoryStorage implements VaultStorage {
  private files = new Map<string, { text: string; mtime: number; bytes?: Uint8Array }>();
  private clock: number;
  /** Folders that exist, including empty ones. A folder stays after its last file goes, as on a real file system. */
  private folders = new Set<string>();

  /** `clockStart` sets the first modified time (ms); the demo uses real time so its notes do not look like 1970. */
  constructor(initial: Record<string, string> = {}, opts: { clockStart?: number } = {}) {
    this.clock = opts.clockStart ?? 1000;
    for (const [p, t] of Object.entries(initial)) this.put(p, t);
  }

  private put(path: string, text: string, bytes?: Uint8Array): FileEntry {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) this.folders.add(parts.slice(0, i).join('/'));
    const mtime = ++this.clock;
    this.files.set(path, { text, mtime, bytes });
    return { path, mtime, size: bytes ? bytes.length : text.length };
  }

  /** Simulates an edit made outside the app (another editor, a sync tool). */
  external(path: string, text: string): void {
    this.put(path, text);
  }

  /** Simulates a file deleted outside the app. */
  externalRemove(path: string): void {
    this.files.delete(path);
  }

  async createFolder(path: string): Promise<void> {
    const parts = path.split('/').filter(Boolean);
    if (!parts.length || parts.includes('..')) throw new Error(`Not a folder path: ${path}`);
    for (let i = 1; i <= parts.length; i++) {
      const p = parts.slice(0, i).join('/');
      if (this.files.has(p)) throw new ExistsError(p);
    }
    for (let i = 1; i <= parts.length; i++) this.folders.add(parts.slice(0, i).join('/'));
  }

  /** Drops the folder and the folders under it, but only if no file is anywhere beneath it. */
  async removeEmptyFolders(dir: string): Promise<void> {
    const inside = (p: string): boolean => p === dir || p.startsWith(`${dir}/`);
    if ([...this.files.keys()].some(inside)) return;
    for (const f of [...this.folders]) if (inside(f)) this.folders.delete(f);
  }

  async list(opts?: ListOptions): Promise<FileEntry[]> {
    opts?.onFolders?.([...this.folders].filter((f) => !f.split('/').some((seg) => seg.startsWith('.'))).sort());
    return [...this.files]
      .filter(([path]) => !path.split('/').some((seg) => seg.startsWith('.')))
      .map(([path, f]) => ({ path, mtime: f.mtime, size: f.bytes ? f.bytes.length : f.text.length }));
  }

  async listDir(dir: string): Promise<FileEntry[]> {
    const prefix = dir ? `${dir}/` : '';
    return [...this.files]
      .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
      .map(([path, f]) => ({ path, mtime: f.mtime, size: f.bytes ? f.bytes.length : f.text.length }));
  }

  async remove(path: string, expectedMtime: number): Promise<void> {
    const f = this.files.get(path);
    if (!f || f.mtime !== expectedMtime) throw new ConflictError(path);
    this.files.delete(path);
  }

  async create(path: string, content: string): Promise<FileEntry> {
    if (this.files.has(path)) throw new ExistsError(path);
    return this.put(path, content);
  }

  async createBinary(path: string, bytes: Uint8Array): Promise<FileEntry> {
    if (this.files.has(path)) throw new ExistsError(path);
    return this.put(path, '', new Uint8Array(bytes));
  }

  async readBinary(path: string): Promise<Uint8Array> {
    const f = this.files.get(path);
    if (!f) throw new Error(`not found: ${path}`);
    return f.bytes ? new Uint8Array(f.bytes) : new TextEncoder().encode(f.text);
  }

  async stat(path: string): Promise<FileEntry> {
    const f = this.files.get(path);
    if (!f) throw new Error(`not found: ${path}`);
    return { path, mtime: f.mtime, size: f.bytes ? f.bytes.length : f.text.length };
  }

  async read(path: string): Promise<string> {
    const f = this.files.get(path);
    if (!f) throw new Error(`not found: ${path}`);
    return f.text;
  }

  async write(path: string, content: string, expectedMtime: number): Promise<FileEntry> {
    const f = this.files.get(path);
    if (!f || f.mtime !== expectedMtime) throw new ConflictError(path);
    return this.put(path, content);
  }
}
