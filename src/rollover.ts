import type { VaultIndex } from './index';
import { insertTaskLine } from './inline-capture';
import { listJournals, type Journal } from './journal';
import type { VaultStorage } from './storage';
import { createFromTemplate, type Template } from './templates';
import { frontmatterLength } from './task-line';

/**
 * Rolling unfinished tasks over: when a day's journal is made, the open checkbox lines of the journal before it (yesterday's,
 * or the last day written if there was a gap) can come along. The lines are shown first, exactly as they are; nothing moves
 * until it is accepted, and each line can be left behind. They can be copied (the earlier note is left as it is) or moved (they
 * are taken out of the earlier note, only where the line is still exactly as it was shown).
 */

const OPEN = /^(\s*)(?:[-*+]|\d+[.)])\s+\[ \]\s?(.*)$/;
const FENCE = /^\s*(```|~~~)/;

/** An open task line and what hangs under it (deeper-indented lines), as they stand in the earlier note. */
export interface Block {
  /** Line numbers (0-based) in the earlier note, first to last. */
  from: number;
  to: number;
  /** The lines, with the first line's indent taken off all of them. */
  lines: string[];
}

/** Open `- [ ]` lines of a note with their sub-lines. Front matter, code blocks and empty checkboxes are skipped, and a line inside an earlier block is not a block of its own. */
export function openBlocks(text: string): Block[] {
  const all = text.split(/\r?\n/);
  const out: Block[] = [];
  let i = frontmatterLength(text) ? all.findIndex((l, n) => n > 0 && l.trim() === '---') + 1 : 0;
  let fence = false;
  while (i < all.length) {
    const line = all[i] as string;
    if (FENCE.test(line)) {
      fence = !fence;
      i++;
      continue;
    }
    const m = fence ? null : OPEN.exec(line);
    if (!m || !(m[2] ?? '').trim()) {
      i++;
      continue;
    }
    const indent = (m[1] ?? '').length;
    let end = i;
    while (end + 1 < all.length) {
      const next = all[end + 1] as string;
      if (next.trim() === '' || FENCE.test(next) || (/^\s*/.exec(next)?.[0].length ?? 0) <= indent) break;
      end++;
    }
    out.push({ from: i, to: end, lines: all.slice(i, end + 1).map((l) => l.slice(Math.min(indent, /^\s*/.exec(l)?.[0].length ?? 0))) });
    i = end + 1;
  }
  return out;
}

/** The journal before `date`: the latest one on an earlier day. */
export function previousJournal(index: VaultIndex, date: string): Journal | undefined {
  return listJournals(index).find((j) => j.date < date);
}

/** What could roll over into `date`'s journal: the earlier journal and its open tasks. Undefined when there is nothing to offer. */
export async function planRollover(storage: VaultStorage, index: VaultIndex, date: string): Promise<{ from: Journal; blocks: Block[] } | undefined> {
  const from = previousJournal(index, date);
  if (!from) return undefined;
  let text: string;
  try {
    text = await storage.read(from.path);
  } catch {
    return undefined;
  }
  const blocks = openBlocks(text);
  return blocks.length ? { from, blocks } : undefined;
}

export interface RolloverResult {
  /** The new journal. */
  path: string;
  /** The lines now in it. */
  added: string[];
  /** The lines taken out of the earlier note (move only), and how many blocks were left because their lines had changed. */
  removed: { line: number; text: string }[];
  left: number;
}

/**
 * Make the journal for `date` from the template, with the chosen blocks in its Tasks section; and, for `move`, take them out of
 * the earlier note. The new journal is written first, so if the earlier note cannot be changed (it was edited meanwhile) the lines
 * are in the new one and still in the old one: nothing is lost.
 */
export async function makeJournalWithRollover(
  storage: VaultStorage,
  index: VaultIndex,
  template: Template,
  date: string,
  from: string,
  blocks: Block[],
  mode: 'move' | 'copy',
): Promise<RolloverResult> {
  const made = await createFromTemplate(storage, index, template, {}, date);
  const stat = await storage.stat(made.path);
  let text = await storage.read(made.path);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const added: string[] = [];
  for (const b of blocks) {
    text = insertTaskLine(text, b.lines.join(eol)).content;
    added.push(...b.lines);
  }
  const entry = await storage.write(made.path, text, stat.mtime);
  await index.refreshFile(made.path, { text, entry });

  const removed: { line: number; text: string }[] = [];
  let left = 0;
  if (mode === 'move') {
    const fstat = await storage.stat(from);
    const original = await storage.read(from);
    const lines = original.split(/\r?\n/);
    const raw = original.split(/(?<=\n)/); // the same lines, each with its own ending, so a file with mixed endings keeps them
    const drop = new Set<number>();
    const used = new Set<number>(); // two identical blocks are two blocks: each takes out one
    const current = openBlocks(original);
    for (const b of blocks) {
      const now = current.find((x) => !used.has(x.from) && x.lines.join('\n') === b.lines.join('\n'));
      if (now) {
        used.add(now.from);
        for (let n = now.from; n <= now.to; n++) drop.add(n);
        removed.push({ line: now.from + 1, text: lines[now.from] as string });
      } else left++;
    }
    if (drop.size) {
      const next = raw.filter((_, n) => !drop.has(n)).join('');
      const e = await storage.write(from, next, fstat.mtime);
      await index.refreshFile(from, { text: next, entry: e });
    }
  }
  return { path: made.path, added, removed, left };
}
