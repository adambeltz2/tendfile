import { dirname, type VaultIndex } from './index';
import { isUntended } from './note-kind';
import type { Note } from './parse';

/**
 * The folder tree on the left of Notes: a view of where files sit, with folders and notes in one tree. A folder has no
 * meaning here, only a name and what is inside it, and an empty folder is a folder. It is read from the index and writes
 * nothing.
 */
export interface TreeFolder {
  /** Vault path, no trailing slash. Empty for the top of the vault. */
  path: string;
  /** The last part of the path. */
  name: string;
  /** Notes directly in this folder, by title. */
  notes: Note[];
  /** Folders directly in this folder, by name. */
  folders: TreeFolder[];
  /** Every note in this folder and under it. */
  count: number;
  /** Every untended note in this folder and under it. */
  untended: number;
}

const collate = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Build the tree from the index: every visible folder (empty ones too) and every note. */
export function buildTree(index: VaultIndex): TreeFolder {
  const root: TreeFolder = { path: '', name: '', notes: [], folders: [], count: 0, untended: 0 };
  const byPath = new Map<string, TreeFolder>([['', root]]);
  const folder = (path: string): TreeFolder => {
    let f = byPath.get(path);
    if (f) return f;
    f = { path, name: path.slice(path.lastIndexOf('/') + 1), notes: [], folders: [], count: 0, untended: 0 };
    byPath.set(path, f);
    folder(dirname(path)).folders.push(f);
    return f;
  };
  for (const p of index.allFolders()) folder(p);
  for (const n of index.notes.values()) {
    const d = dirname(n.path);
    // A note in a hidden folder is not shown, as the file system hides the folder.
    if (d.split('/').some((s) => s.startsWith('.'))) continue;
    const f = folder(d);
    f.notes.push(n);
    const un = isUntended(n) ? 1 : 0;
    for (let cur: TreeFolder | undefined = f; cur; cur = cur.path ? byPath.get(dirname(cur.path)) : undefined) {
      cur.count++;
      cur.untended += un;
    }
  }
  for (const f of byPath.values()) {
    f.folders.sort((a, b) => collate(a.name, b.name));
    f.notes.sort((a, b) => collate(a.title, b.title) || a.path.localeCompare(b.path));
  }
  return root;
}

export type TreeRow = { kind: 'folder'; folder: TreeFolder; level: number; open: boolean } | { kind: 'note'; note: Note; level: number };

/**
 * The rows to show, top to bottom, for the folders that are open. With `untendedOnly`, only untended notes and the folders
 * that hold them are listed, and those folders are open. Level 1 is the top of the vault.
 */
export function visibleRows(root: TreeFolder, open: ReadonlySet<string>, untendedOnly = false): TreeRow[] {
  const out: TreeRow[] = [];
  const walk = (f: TreeFolder, level: number): void => {
    for (const sub of f.folders) {
      if (untendedOnly && !sub.untended) continue;
      const isOpen = untendedOnly || open.has(sub.path);
      out.push({ kind: 'folder', folder: sub, level, open: isOpen });
      if (isOpen) walk(sub, level + 1);
    }
    for (const n of f.notes) if (!untendedOnly || isUntended(n)) out.push({ kind: 'note', note: n, level });
  };
  walk(root, 1);
  return out;
}

/** Every folder above a path, shallowest first: `a/b/c.md` gives `a`, `a/b`. */
export function ancestorsOf(path: string): string[] {
  const parts = path.split('/');
  parts.pop();
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
}

/** Every folder in the tree, for starting with all of them open. */
export function allFolderPaths(root: TreeFolder): string[] {
  const out: string[] = [];
  const walk = (f: TreeFolder): void => {
    for (const s of f.folders) {
      out.push(s.path);
      walk(s);
    }
  };
  walk(root);
  return out;
}
