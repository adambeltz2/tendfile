import { UNUSED_DIR, isSetAside } from './attachments';
import { TRASH_DIR, createUniqueBinary, trashName } from './delete';
import { ATTACHMENT } from './health';
import type { VaultIndex } from './index';
import { ConflictError, type VaultStorage } from './storage';

/**
 * Looking after pictures and other files notes refer to: which are used, by what, and what can be done with the ones nothing uses.
 * Setting an unused file aside moves it to `_unused/` (keeping the path it had), and deleting one moves it to `.tendfile/trash/`,
 * where it can be put back. Both check, at the moment of the click, that no note uses the file now, and neither touches any note.
 */

export interface AttachmentInfo {
  path: string;
  /** The notes that show or link to it. */
  usedBy: string[];
  size: number;
  /** It was set aside to `_unused/`. */
  setAside: boolean;
}

/** Every attachment in the vault with the notes that use it, so the unused ones can be told from the rest. A link to a file counts as using it. */
export function attachmentInfo(index: VaultIndex, sizes: ReadonlyMap<string, number> = new Map()): AttachmentInfo[] {
  const used = new Map<string, Set<string>>();
  for (const n of index.notes.values()) {
    for (const e of n.embeds) {
      const hit = index.resolveEmbed(n, e.target);
      if (hit) (used.get(hit) ?? used.set(hit, new Set()).get(hit)!).add(n.path);
    }
  }
  return [...index.files]
    .filter((f) => ATTACHMENT.test(f))
    .sort()
    .map((path) => ({ path, usedBy: [...(used.get(path) ?? [])].sort(), size: sizes.get(path) ?? 0, setAside: isSetAside(path) }));
}

const usedNow = (index: VaultIndex, path: string): boolean => attachmentInfo(index).find((a) => a.path === path)?.usedBy.length !== 0;

export interface TidyResult {
  /** Where each file went. */
  moved: { from: string; to: string }[];
  /** Files left alone, and why. */
  skipped: { path: string; reason: string }[];
}

/**
 * Copy the file to its new place, then remove the old one if it is still as it was. A failure part-way leaves the original in place
 * and removes the copy again.
 */
async function relocate(storage: VaultStorage, from: string, to: string): Promise<string> {
  const stat = await storage.stat(from);
  const made = await createUniqueBinary(storage, to, await storage.readBinary(from));
  try {
    await storage.remove(from, stat.mtime);
  } catch (e) {
    try {
      await storage.remove(made, (await storage.stat(made)).mtime);
    } catch {
      /* a leftover copy is harmless */
    }
    throw e;
  }
  return made;
}

async function each(
  storage: VaultStorage,
  index: VaultIndex,
  paths: readonly string[],
  dest: (p: string) => string,
  mayMove: (p: string) => string | undefined,
): Promise<TidyResult> {
  const r: TidyResult = { moved: [], skipped: [] };
  for (const path of [...new Set(paths)]) {
    const why = mayMove(path);
    if (why) {
      r.skipped.push({ path, reason: why });
      continue;
    }
    try {
      r.moved.push({ from: path, to: await relocate(storage, path, dest(path)) });
    } catch (e) {
      r.skipped.push({ path, reason: e instanceof ConflictError ? 'it changed while this was happening' : e instanceof Error ? e.message : String(e) });
    }
  }
  await index.scan();
  return r;
}

/** Why an attachment cannot be set aside or trashed now, or undefined when it can. */
function refusal(index: VaultIndex, path: string): string | undefined {
  if (!index.files.has(path)) return 'it is not there';
  if (!ATTACHMENT.test(path)) return 'it is not a picture or file notes refer to';
  if (usedNow(index, path)) return 'a note uses it';
  return undefined;
}

/** Move unused attachments to `_unused/`, each under the path it had (`_attachments/a.png` goes to `_unused/_attachments/a.png`). */
export function setAside(storage: VaultStorage, index: VaultIndex, paths: readonly string[]): Promise<TidyResult> {
  return each(
    storage,
    index,
    paths,
    (p) => `${UNUSED_DIR}/${p}`,
    (p) => (isSetAside(p) ? 'it is already set aside' : refusal(index, p)),
  );
}

/** Put set-aside files back where they came from (or any file at all back to a path), unless something is there now: then it gets a number. */
export function putBack(storage: VaultStorage, index: VaultIndex, moves: readonly { from: string; to: string }[]): Promise<TidyResult> {
  const back = new Map(moves.map((m) => [m.to, m.from]));
  return each(
    storage,
    index,
    [...back.keys()],
    (p) => back.get(p) ?? p,
    (p) => (index.files.has(p) ? undefined : 'it is not there'),
  );
}

/** Move unused attachments to the trash, where they can be restored. The same checks as setting aside. */
export function trashAttachments(storage: VaultStorage, index: VaultIndex, paths: readonly string[], stamp: string): Promise<TidyResult> {
  return each(
    storage,
    index,
    paths,
    (p) => `${TRASH_DIR}/${trashName(p, stamp)}`,
    (p) => refusal(index, p),
  );
}
