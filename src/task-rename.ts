import { taskFileName } from './capture';
import type { VaultIndex } from './index';
import { applyRename, planRename, renameClash, type RenameResult } from './rename';
import type { VaultStorage } from './storage';
import { setTaskTitle, type ChangeResult } from './writeback';

/**
 * A task note made from a line (`/tasknote`), or from the quick add, is named after its title: `Call Dana.md`. When such a note is
 * retitled its file is renamed too, and the checkbox line that links to it is rewritten, so the title, the file name and the link
 * text keep saying the same thing. A note whose file name was never the one its title gives (someone named it on purpose) keeps it.
 */

const baseName = (path: string): string => (path.split('/').pop() ?? path).replace(/\.md$/i, '');
const tidy = (title: string): string => title.replace(/\s+/g, ' ').trim();

/** Whether a file is named the way its title would name it (ignoring capital letters), so a new title should rename it. */
export function nameFollowsTitle(path: string, title: string): boolean {
  return baseName(path).toLowerCase() === taskFileName(tidy(title)).toLowerCase();
}

export interface RetitledTaskNote {
  /** The `title:` line that changed. */
  change: ChangeResult;
  /** The rename that followed, with the links it rewrote. Absent when the file name was left alone. */
  renamed?: RenameResult;
  /** The task's id after the rename. */
  taskId: string;
  /** Set when the title was saved but the file could not be renamed. */
  renameError?: string;
}

/** Retitle a task note, and rename its file to match when the file was named after the old title. */
export async function retitleTaskNote(storage: VaultStorage, index: VaultIndex, id: string, title: string): Promise<RetitledTaskNote> {
  const task = index.getTask(id);
  if (!task) throw new Error(`no such task: ${id}`);
  if (task.kind !== 'file') throw new Error('That task is a line in a note, not a note of its own.');
  const inStep = nameFollowsTitle(task.path, task.title);
  const change = await setTaskTitle(storage, index, id, title);
  const next = tidy(title);
  if (!inStep || !change.written || nameFollowsTitle(task.path, next)) return { change, taskId: id };
  try {
    const renamed = await renameToMatchTitle(storage, index, task.path, next);
    return renamed ? { change: { ...change, path: renamed.to }, renamed, taskId: id.replace(task.path, renamed.to) } : { change, taskId: id };
  } catch (e) {
    return { change, taskId: id, renameError: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Rename a task note's file to the name its title gives, and rewrite the links to it (guarded writes, the file made first and the old one
 * removed last, as Rename does). A name already taken gets the next free number. Returns nothing when the name already matches.
 */
export async function renameToMatchTitle(storage: VaultStorage, index: VaultIndex, path: string, title: string): Promise<RenameResult | undefined> {
  if (nameFollowsTitle(path, title)) return undefined;
  let name = taskFileName(tidy(title));
  const clash = renameClash(index, path, name);
  if (clash) name = clash.suggestion;
  const plan = planRename(index, path, name);
  return applyRename(storage, index, plan, { include: new Set(plan.edits.map((e) => e.id)), keepAlias: false });
}
