import { promises as fs } from 'node:fs';
import { dirname, join, relative, resolve, sep, isAbsolute } from 'node:path';
import { ConflictError, ExistsError, type FileEntry, type ListOptions, type VaultStorage } from './storage';

const SKIP_DIRS = new Set(['node_modules']);

/** A vault on a real folder. Used by the CLI and the future local-server mode. */
export class NodeStorage implements VaultStorage {
  constructor(private root: string) {}

  /** The real path of a vault path. Refuses anything that would land outside the vault folder, such as `../x` or an absolute path. */
  private abs(path: string): string {
    const full = resolve(join(this.root, ...path.split('/')));
    const rel = relative(resolve(this.root), full);
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`Path is outside the vault: ${path}`);
    return full;
  }

  async createFolder(path: string): Promise<void> {
    const parts = path.split('/').filter(Boolean);
    if (!parts.length) throw new Error(`Not a folder path: ${path}`);
    const target = this.abs(parts.join('/'));
    try {
      await fs.mkdir(target, { recursive: true });
    } catch (e) {
      // A file with that name (or one of its parents) is in the way.
      if ((e as NodeJS.ErrnoException).code === 'EEXIST' || (e as NodeJS.ErrnoException).code === 'ENOTDIR') throw new ExistsError(path);
      throw e;
    }
  }

  async list(opts?: ListOptions): Promise<FileEntry[]> {
    const out: FileEntry[] = [];
    const folders: string[] = [];
    const walk = async (dir: string, prefix: string): Promise<void> => {
      for (const e of await fs.readdir(dir, { withFileTypes: true })) {
        if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
        const rel = prefix ? `${prefix}/${e.name}` : e.name;
        if (e.isDirectory()) {
          folders.push(rel);
          await walk(join(dir, e.name), rel);
        } else if (e.isFile()) {
          const s = await fs.stat(join(dir, e.name));
          out.push({ path: rel, mtime: s.mtimeMs, size: s.size });
        }
      }
    };
    await walk(this.root, '');
    opts?.onFolders?.(folders.map((f) => f.split(sep).join('/')).sort());
    return out.map((f) => ({ ...f, path: f.path.split(sep).join('/') }));
  }

  async listDir(dir: string): Promise<FileEntry[]> {
    try {
      const out: FileEntry[] = [];
      for (const e of await fs.readdir(this.abs(dir), { withFileTypes: true })) {
        if (!e.isFile()) continue;
        const s = await fs.stat(join(this.abs(dir), e.name));
        out.push({ path: dir ? `${dir}/${e.name}` : e.name, mtime: s.mtimeMs, size: s.size });
      }
      return out;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
  }

  async remove(path: string, expectedMtime: number): Promise<void> {
    const current = await fs.stat(this.abs(path));
    if (current.mtimeMs !== expectedMtime) throw new ConflictError(path);
    await fs.unlink(this.abs(path));
  }

  async removeEmptyFolders(dir: string): Promise<void> {
    const prune = async (d: string): Promise<boolean> => {
      let entries;
      try {
        entries = await fs.readdir(d, { withFileTypes: true });
      } catch {
        return false;
      }
      let empty = true;
      for (const e of entries) {
        if (e.isDirectory() && (await prune(join(d, e.name)))) continue;
        empty = false;
      }
      if (empty) await fs.rmdir(d);
      return empty;
    };
    await prune(this.abs(dir));
  }

  async create(path: string, content: string): Promise<FileEntry> {
    const target = this.abs(path);
    await fs.mkdir(dirname(target), { recursive: true });
    try {
      await fs.writeFile(target, content, { encoding: 'utf8', flag: 'wx' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new ExistsError(path);
      throw e;
    }
    return this.stat(path);
  }

  async createBinary(path: string, bytes: Uint8Array): Promise<FileEntry> {
    const target = this.abs(path);
    await fs.mkdir(dirname(target), { recursive: true });
    try {
      await fs.writeFile(target, bytes, { flag: 'wx' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new ExistsError(path);
      throw e;
    }
    return this.stat(path);
  }

  async readBinary(path: string): Promise<Uint8Array> {
    return new Uint8Array(await fs.readFile(this.abs(path)));
  }

  async stat(path: string): Promise<FileEntry> {
    const s = await fs.stat(this.abs(path));
    return { path, mtime: s.mtimeMs, size: s.size };
  }

  async read(path: string): Promise<string> {
    return fs.readFile(this.abs(path), 'utf8');
  }

  async write(path: string, content: string, expectedMtime: number): Promise<FileEntry> {
    const target = this.abs(path);
    const current = await fs.stat(target);
    if (current.mtimeMs !== expectedMtime) throw new ConflictError(path);
    // Write beside the file, then rename over it, so a sync tool never sees a half-written file.
    const tmp = `${target}.plainfile-tmp`;
    await fs.writeFile(tmp, content, { encoding: 'utf8', mode: current.mode });
    await fs.rename(tmp, target);
    return this.stat(path);
  }
}
