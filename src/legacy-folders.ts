import { isUntended } from './note-kind';
import { dirname, type VaultIndex } from './index';
import type { Note } from './parse';
import { listProjects, projectRef } from './projects';

/**
 * Where a folder used to mean something. Older versions read a note's kind from `people/`, `meetings/`, `topics/` and
 * `journal/`, task files from `tasks/`, and project membership from a project's folder. Nothing reads that any more.
 * This file is the only place that still knows those names, and it is only used to *suggest* what to say about an
 * untended note (the Inbox offers it as "looks like a Person"). A suggestion writes nothing: the person tends the note.
 * Delete this file and the Inbox simply stops suggesting.
 */
export interface TendHint {
  /** A `type:` value the folder suggests. */
  type?: string;
  /** The project (as `project:` would name it) whose folder holds the note. */
  project?: string;
  /** Plain words for why: "in people/". */
  why: string;
}

const FOLDER_TYPES: [RegExp, string][] = [
  [/(^|\/)(people|person)\//i, 'person'],
  [/(^|\/)meetings?\//i, 'meeting'],
  [/(^|\/)topics?\//i, 'topic'],
  [/(^|\/)(journal|daily)\//i, 'journal'],
  [/(^|\/)tasks?\//i, 'task'],
];

/** The type a folder name suggests, if any. A suggestion for a `tasks/` folder only makes sense for a note with a `status:`. */
export function folderTypeHint(path: string, hasStatus: boolean): TendHint | undefined {
  for (const [re, type] of FOLDER_TYPES) {
    const m = re.exec(path);
    if (!m) continue;
    if (type === 'task' && !hasStatus) continue;
    return { type, why: `in ${m[0].replace(/^\//, '')}` };
  }
  return undefined;
}

/** The suggestions for every untended note, keyed by path. Only worked out when someone asks (the Inbox is open). */
export function tendHints(index: VaultIndex, notes?: Note[]): Map<string, TendHint> {
  const out = new Map<string, TendHint>();
  const refs = listProjects(index)
    .map(projectRef)
    .filter((r) => r.dir);
  for (const n of notes ?? index.notes.values()) {
    if (!isUntended(n)) continue;
    const hint = folderTypeHint(n.path, n.frontmatter.status !== undefined) ?? { why: '' };
    const inside = refs.filter((r) => n.path.startsWith(`${r.dir}/`)).sort((a, b) => b.dir.length - a.dir.length)[0];
    if (inside && !hasProjectField(n)) {
      hint.project = inside.name;
      hint.why = hint.why ? `${hint.why} and in ${dirname(n.path)}/` : `in ${inside.dir}/`;
    }
    if (hint.type || hint.project) out.set(n.path, hint);
  }
  return out;
}

const hasProjectField = (n: Note): boolean => {
  const v = n.frontmatter.project;
  return Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== '';
};

/**
 * Typed notes that sit in a project's folder but do not name the project. They used to belong to it by place. Now only
 * `project:` makes a note belong, so these are the ones Vault health offers to fix by writing `project: <name>`.
 */
export function inProjectFolderOnly(index: VaultIndex): { note: Note; project: string }[] {
  const refs = listProjects(index)
    .map(projectRef)
    .filter((r) => r.dir);
  if (!refs.length) return [];
  const out: { note: Note; project: string }[] = [];
  for (const n of index.notes.values()) {
    if (isUntended(n) || hasProjectField(n)) continue;
    const inside = refs.filter((r) => n.path.startsWith(`${r.dir}/`)).sort((a, b) => b.dir.length - a.dir.length)[0];
    // A project's own note names no project, and neither does any project note nested in the folder.
    if (
      inside &&
      n.type?.toLowerCase() !== 'project' &&
      n.frontmatter.active === undefined &&
      n.frontmatter.sortOrder === undefined &&
      !isIndexOf(n, inside.dir)
    )
      out.push({ note: n, project: inside.name });
  }
  return out.sort((a, b) => a.note.path.localeCompare(b.note.path));
}

const isIndexOf = (n: Note, dir: string): boolean => n.path === `${dir}/index.md` || n.path.toLowerCase() === `${dir.toLowerCase()}/index.md`;
