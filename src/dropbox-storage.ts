import { throwIfAborted } from './pool';
import { ConflictError, ExistsError, type FileEntry, type ListOptions, type VaultStorage } from './storage';

/**
 * A vault in a Dropbox folder, over the Dropbox HTTP API. Needs nothing but `fetch`, so it runs in the
 * browser with no server and is tested against a fake Dropbox.
 *
 * Guarded writes use Dropbox's own revision (`rev`): a write is only accepted if the file is still at the
 * revision just read, so another device's edit is never overwritten. `mtime` is the server's modified time
 * (whole seconds) plus a few milliseconds taken from the revision, so it also changes when two edits land
 * in the same second. It is only ever compared for equality, or shown as a date.
 */
export interface DropboxOptions {
  /** A current access token. Called again with `refresh: true` after a 401, so it can fetch a new one. */
  getToken: (refresh?: boolean) => Promise<string>;
  /** The folder to use as the vault, such as `/Notes`. Empty means the app folder or the whole Dropbox. */
  root?: string;
  fetch?: typeof fetch;
  /** The first wait before trying again after a request that got no answer (doubles each time). Tests set it to 0. */
  retryDelayMs?: number;
}

interface Meta {
  '.tag': 'file' | 'folder' | 'deleted';
  name: string;
  path_lower?: string;
  path_display?: string;
  server_modified?: string;
  rev?: string;
  size?: number;
}

export class DropboxError extends Error {
  constructor(
    message: string,
    public status: number,
    public summary = '',
  ) {
    super(message);
    this.name = 'DropboxError';
  }
}

export class NotFoundError extends Error {
  constructor(path: string) {
    super(`${path} was not found in Dropbox`);
    this.name = 'NotFoundError';
  }
}

const API = 'https://api.dropboxapi.com/2';
const CONTENT = 'https://content.dropboxapi.com/2';
const HIDDEN = (name: string): boolean => name.startsWith('.') || name === 'node_modules';

/** Dropbox wants the JSON in a header, and headers must be plain ASCII. */
function headerJson(v: unknown): string {
  return JSON.stringify(v).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

export function mtimeOf(m: Meta): number {
  const t = Date.parse(m.server_modified ?? '') || 0;
  const tail = parseInt((m.rev ?? '0').replace(/[^0-9a-f]/gi, '').slice(-5) || '0', 16);
  return t + (tail % 1000);
}

/** Tries again after a request that got no answer: at most this many times, waiting about 0.4 s, 0.8 s, 1.6 s (plus a little jitter). */
const NETWORK_RETRIES = 3;
const NETWORK_BACKOFF_MS = 400;

export class DropboxStorage implements VaultStorage {
  private root: string;
  private f: typeof fetch;

  constructor(private opts: DropboxOptions) {
    const r = (opts.root ?? '').trim().replace(/^\/+|\/+$/g, '');
    this.root = r ? `/${r}` : '';
    this.f = opts.fetch ?? ((...a) => fetch(...a));
  }

  private full(path: string): string {
    return `${this.root}/${path}`.replace(/\/+$/, '') || '/';
  }

  /**
   * `idempotent` says a repeat of the same request is harmless (listing, metadata, download). Only those are tried again when the
   * request never gets an answer (a dropped connection, or a throttled reply the browser reports as "NetworkError"). A write or delete
   * is never repeated blind: if the first one landed and only its reply was lost, a second would turn into a false conflict.
   */
  private async send(url: string, init: RequestInit, signal?: AbortSignal, idempotent = true): Promise<Response> {
    let refreshed = false;
    let lost = 0;
    for (let attempt = 0; ; attempt++) {
      const token = await this.opts.getToken(refreshed);
      let res: Response;
      try {
        res = await this.f(url, { ...init, signal, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
      } catch (e) {
        const base = this.opts.retryDelayMs ?? NETWORK_BACKOFF_MS;
        if (!idempotent || lost >= NETWORK_RETRIES || (e instanceof Error && e.name === 'AbortError') || signal?.aborted) throw e;
        await new Promise((r) => setTimeout(r, base * 2 ** lost + Math.random() * base));
        lost++;
        throwIfAborted(signal);
        continue;
      }
      if (res.status === 401 && !refreshed) {
        refreshed = true;
        continue;
      }
      if (res.status === 429 && attempt < 4) {
        const wait = Number(res.headers.get('retry-after') ?? '1');
        await new Promise((r) => setTimeout(r, Math.min(30, Math.max(0, wait)) * 1000));
        throwIfAborted(signal);
        continue;
      }
      if (!res.ok) {
        let summary = '';
        try {
          summary = ((await res.json()) as { error_summary?: string }).error_summary ?? '';
        } catch {
          /* not JSON */
        }
        throw new DropboxError(`Dropbox said ${res.status}${summary ? `: ${summary}` : ''}`, res.status, summary);
      }
      return res;
    }
  }

  private async rpc<T>(endpoint: string, body: unknown, signal?: AbortSignal, idempotent = true): Promise<T> {
    const res = await this.send(
      `${API}${endpoint}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      signal,
      idempotent,
    );
    return (await res.json()) as T;
  }

  private rel(m: Meta): string | undefined {
    const lower = m.path_lower ?? '';
    const base = this.root.toLowerCase();
    if (!lower.startsWith(`${base}/`)) return undefined;
    return (m.path_display ?? lower).slice(base.length + 1);
  }

  /**
   * The revision each file was last seen at (from a listing, a stat or an upload), with the `mtime` made from it. A write or delete
   * that carries the same `mtime` can send this revision straight to Dropbox, which refuses it if the file has changed since, so
   * the metadata lookup before every write is not needed: the guard is the same, and it is one request fewer.
   */
  private revs = new Map<string, { mtime: number; rev: string }>();

  private entry(path: string, m: Meta): FileEntry {
    const mtime = mtimeOf(m);
    if (m.rev) this.revs.set(path, { mtime, rev: m.rev });
    return { path, mtime, size: m.size ?? 0 };
  }

  /** The revision to guard a change with: the one remembered for this exact `mtime`, or else what Dropbox says now. */
  private async guardRev(path: string, expectedMtime: number): Promise<string> {
    const known = this.revs.get(path);
    if (known && known.mtime === expectedMtime) return known.rev;
    const m = await this.meta(path);
    if (mtimeOf(m) !== expectedMtime || !m.rev) throw new ConflictError(path);
    return m.rev;
  }

  /** What the last listing saw and where it stopped, so the next one can ask only for what changed. */
  private known = new Map<string, { entry: FileEntry; lower: string }>();
  /** Every visible folder the listing has seen (empty ones too), by its path in the vault. */
  private knownFolders = new Map<string, string>();
  private cursor: string | undefined;
  private hiddenSeen = 0;

  private apply(m: Meta): void {
    const lower = m.path_lower ?? '';
    if (m['.tag'] === 'deleted') {
      // A deleted folder takes everything inside it with it.
      for (const [rel, v] of [...this.known]) if (v.lower === lower || v.lower.startsWith(`${lower}/`)) this.known.delete(rel);
      for (const [rel, l] of [...this.knownFolders]) if (l === lower || l.startsWith(`${lower}/`)) this.knownFolders.delete(rel);
      return;
    }
    if (m['.tag'] === 'folder') {
      const rel = this.rel(m);
      if (rel && !rel.split('/').some(HIDDEN)) this.knownFolders.set(rel, lower);
      return;
    }
    if (m['.tag'] !== 'file') return;
    const rel = this.rel(m);
    if (!rel) return;
    if (rel.split('/').some(HIDDEN)) {
      this.hiddenSeen++;
      return;
    }
    this.known.set(rel, { entry: this.entry(rel, m), lower });
  }

  /**
   * Every visible file. The first call lists the whole folder. Later calls ask Dropbox only what changed since
   * (with the saved cursor), so a rescan of a big folder is one small request. If Dropbox no longer accepts the
   * cursor, the whole folder is listed again.
   */
  async list(opts: ListOptions = {}): Promise<FileEntry[]> {
    const { onProgress, signal, onHidden, onFolders } = opts;
    let page: { entries: Meta[]; cursor: string; has_more: boolean } | undefined;
    if (this.cursor) {
      try {
        page = await this.rpc('/files/list_folder/continue', { cursor: this.cursor }, signal);
      } catch (e) {
        if (!(e instanceof DropboxError && (e.summary.startsWith('reset') || e.status === 409))) throw e;
        this.cursor = undefined;
      }
    }
    if (!page) {
      this.known.clear();
      this.knownFolders.clear();
      this.hiddenSeen = 0;
      page = await this.rpc('/files/list_folder', { path: this.root, recursive: true, include_deleted: false, limit: 2000 }, signal);
    }
    let cur = page as { entries: Meta[]; cursor: string; has_more: boolean };
    for (;;) {
      for (const m of cur.entries) this.apply(m);
      this.cursor = cur.cursor;
      onProgress?.({ found: this.known.size, checked: this.known.size });
      throwIfAborted(signal);
      if (!cur.has_more) break;
      cur = await this.rpc('/files/list_folder/continue', { cursor: cur.cursor }, signal);
    }
    onHidden?.(this.hiddenSeen);
    onFolders?.([...this.knownFolders.keys()].sort());
    return [...this.known.values()].map((v) => v.entry);
  }

  async listDir(dir: string): Promise<FileEntry[]> {
    try {
      const out: FileEntry[] = [];
      let page = await this.rpc<{ entries: Meta[]; cursor: string; has_more: boolean }>('/files/list_folder', {
        path: this.full(dir),
        recursive: false,
        limit: 2000,
      });
      for (;;) {
        for (const m of page.entries) if (m['.tag'] === 'file') out.push(this.entry(dir ? `${dir}/${m.name}` : m.name, m));
        if (!page.has_more) return out;
        page = await this.rpc('/files/list_folder/continue', { cursor: page.cursor });
      }
    } catch (e) {
      if (e instanceof DropboxError && e.summary.startsWith('path/not_found')) return [];
      throw e;
    }
  }

  private async meta(path: string): Promise<Meta> {
    try {
      return await this.rpc<Meta>('/files/get_metadata', { path: this.full(path) });
    } catch (e) {
      if (e instanceof DropboxError && e.summary.startsWith('path/not_found')) throw new NotFoundError(path);
      throw e;
    }
  }

  async stat(path: string): Promise<FileEntry> {
    const m = await this.meta(path);
    if (m['.tag'] !== 'file') throw new NotFoundError(path);
    return this.entry(path, m);
  }

  async read(path: string): Promise<string> {
    try {
      const res = await this.send(`${CONTENT}/files/download`, { method: 'POST', headers: { 'Dropbox-API-Arg': headerJson({ path: this.full(path) }) } });
      return await res.text();
    } catch (e) {
      if (e instanceof DropboxError && e.summary.startsWith('path/not_found')) throw new NotFoundError(path);
      throw e;
    }
  }

  private async upload(path: string, content: string | Uint8Array, mode: unknown): Promise<FileEntry> {
    const res = await this.send(
      `${CONTENT}/files/upload`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': headerJson({ path: this.full(path), mode, autorename: false, mute: true }) },
        body: content as BodyInit,
      },
      undefined,
      false,
    );
    return this.entry(path, (await res.json()) as Meta);
  }

  async create(path: string, content: string): Promise<FileEntry> {
    try {
      return await this.upload(path, content, 'add');
    } catch (e) {
      if (e instanceof DropboxError && e.summary.startsWith('path/conflict')) throw new ExistsError(path);
      throw e;
    }
  }

  async createFolder(path: string): Promise<void> {
    const clean = path.split('/').filter(Boolean).join('/');
    if (!clean) throw new Error(`Not a folder path: ${path}`);
    try {
      await this.rpc('/files/create_folder_v2', { path: this.full(clean), autorename: false }, undefined, false);
    } catch (e) {
      // A folder that is already there is fine; a file with that name is not.
      if (e instanceof DropboxError && e.summary.startsWith('path/conflict/folder')) return;
      if (e instanceof DropboxError && e.summary.startsWith('path/conflict')) throw new ExistsError(path);
      throw e;
    }
  }

  async createBinary(path: string, bytes: Uint8Array): Promise<FileEntry> {
    try {
      return await this.upload(path, bytes, 'add');
    } catch (e) {
      if (e instanceof DropboxError && e.summary.startsWith('path/conflict')) throw new ExistsError(path);
      throw e;
    }
  }

  async readBinary(path: string): Promise<Uint8Array> {
    try {
      const res = await this.send(`${CONTENT}/files/download`, { method: 'POST', headers: { 'Dropbox-API-Arg': headerJson({ path: this.full(path) }) } });
      return new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      if (e instanceof DropboxError && e.summary.startsWith('path/not_found')) throw new NotFoundError(path);
      throw e;
    }
  }

  async write(path: string, content: string, expectedMtime: number): Promise<FileEntry> {
    const rev = await this.guardRev(path, expectedMtime);
    try {
      return await this.upload(path, content, { '.tag': 'update', update: rev });
    } catch (e) {
      if (e instanceof DropboxError && e.summary.startsWith('path/conflict')) throw new ConflictError(path);
      throw e;
    }
  }

  /**
   * Dropbox deletes a folder with everything in it, so this looks first: only a folder with no file anywhere beneath
   * it is deleted, and otherwise nothing is. (Unlike a file system there is no "remove only if empty" call.)
   */
  async removeEmptyFolders(dir: string): Promise<void> {
    const clean = dir.split('/').filter(Boolean).join('/');
    if (!clean) return;
    try {
      let page = await this.rpc<{ entries: Meta[]; cursor: string; has_more: boolean }>('/files/list_folder', {
        path: this.full(clean),
        recursive: true,
        limit: 2000,
      });
      for (;;) {
        if (page.entries.some((m) => m['.tag'] === 'file')) return;
        if (!page.has_more) break;
        page = await this.rpc('/files/list_folder/continue', { cursor: page.cursor });
      }
      await this.rpc('/files/delete_v2', { path: this.full(clean) }, undefined, false);
    } catch (e) {
      if (e instanceof DropboxError && (e.summary.startsWith('path/not_found') || e.summary.startsWith('path_lookup/not_found'))) return;
      throw e;
    }
  }

  async remove(path: string, expectedMtime: number): Promise<void> {
    const rev = await this.guardRev(path, expectedMtime);
    try {
      await this.rpc('/files/delete_v2', { path: this.full(path), parent_rev: rev }, undefined, false);
      this.revs.delete(path);
    } catch (e) {
      if (e instanceof DropboxError && (e.summary.includes('conflict') || e.summary.includes('rev'))) throw new ConflictError(path);
      throw e;
    }
  }
}
