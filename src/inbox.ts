import { setFrontmatterField } from './frontmatter';
import { triage, type TriageItem } from './home';
import { tendNote } from './tend';
import type { VaultIndex } from './index';
import type { VaultStorage } from './storage';
import type { ChangeResult } from './writeback';

/**
 * The Inbox is a workflow over files that already exist: notes that do not say what they are (no `type:`) and task notes
 * nobody has placed yet. Nothing is stored about it, and where a file sits decides nothing. Each action below is an
 * ordinary guarded edit of one note, and each one takes the item out of the Inbox because the Inbox is simply "what has
 * not been decided yet".
 */

/** What needs a decision, newest first. Items put off until a later day are not here until that day. */
export function inboxItems(index: VaultIndex, today: string): TriageItem[] {
  return triage(index, today);
}

/** Put an item off until a day: writes `start: <day>` and nothing else. It returns to the Inbox that day. */
export async function deferItem(storage: VaultStorage, index: VaultIndex, path: string, day: string): Promise<ChangeResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('A day looks like 2026-12-01.');
  const stat = await storage.stat(path);
  const text = await storage.read(path);
  const next = setFrontmatterField(text, 'start', day);
  if (next === text) return { path, line: 1, before: '', after: '', written: false };
  const a = text.split('\n');
  const b = next.split('\n');
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const entry = await storage.write(path, next, stat.mtime);
  await index.refreshFile(path, { text: next, entry });
  const strip = (l: string | undefined): string => (l ?? '').replace(/\r$/, '');
  return { path, line: i + 1, before: strip(a[i]), after: strip(b[i]), written: true };
}

/**
 * Keep a note as an ordinary note: write `type: note`, which answers "what is it?". The file stays where it is and its text
 * is not changed.
 */
export async function keepNote(storage: VaultStorage, index: VaultIndex, path: string): Promise<ChangeResult> {
  return tendNote(storage, index, path, { type: 'note' });
}
