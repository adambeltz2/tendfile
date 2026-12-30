import type { ChangeResult } from './writeback';
import type { VaultIndex } from './index';
import { listJournals, journalFor } from './journal';
import type { QuickLine } from './quickline';
import type { VaultStorage } from './storage';
import { createFromTemplate, type Template } from './templates';

/**
 * Quick add can put a task in three places: as its own task note (the default, which waits in the Inbox or is filed in a project), as a
 * checkbox line in today's journal, or as a checkbox line in a project's note. The last two are inline tasks: one line added to an
 * existing note, nothing else in the file touched.
 */
export type QuickDest = 'task' | 'journal' | 'project';

export const QUICK_DESTS: QuickDest[] = ['task', 'journal', 'project'];

/** The checkbox line for a parsed quick line: its text (dates, people, tags and priority as typed) and the day it was made. */
export function inlineTaskLine(parsed: Pick<QuickLine, 'text' | 'title'>, today: string): string {
  const text = (parsed.text || parsed.title).replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('Type something for the task first.');
  return `- [ ] ${text}${/(^|\s)created:/i.test(text) ? '' : ` created:${today}`}`;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
/** An empty list line a template leaves for you to fill in: an empty checkbox, or an empty bullet. */
const STUB = /^\s*[-*+](?:\s+\[ \])?\s*$/;

/**
 * Add a line to a note's text. It goes at the end of the "Tasks" section if the note has a heading called Tasks (an empty checkbox or bullet
 * left there by a template is filled in), and otherwise at the end of the note. The note's line endings are kept, and every other
 * line is untouched.
 */
export function insertTaskLine(text: string, line: string): { content: string; line: number; before: string } {
  if (text === '') return { content: `${line}\n`, line: 1, before: '' };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const endsWithNewline = lines.length > 1 && lines[lines.length - 1] === '';
  if (endsWithNewline) lines.pop();
  // Skip front matter and code fences when looking for headings.
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const close = lines.findIndex((l, n) => n > 0 && l.trim() === '---');
    if (close > 0) i = close + 1;
  }
  let fence = false;
  let level = 0;
  let sectionStart = -1;
  let sectionEnd = lines.length;
  for (; i < lines.length; i++) {
    const l = lines[i] as string;
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (fence) continue;
    const h = HEADING.exec(l);
    if (!h) continue;
    if (sectionStart >= 0) {
      if ((h[1] as string).length <= level) {
        sectionEnd = i;
        break;
      }
    } else if (/^tasks$/i.test((h[2] as string).trim())) {
      sectionStart = i;
      level = (h[1] as string).length;
    }
  }
  if (sectionStart < 0) {
    // At the end of the note, with one blank line between if the last line is not already a list line.
    const last = lines.length ? (lines[lines.length - 1] as string) : '';
    const out = [...lines];
    if (out.length && last.trim() !== '' && !/^\s*(?:[-*+]|\d+[.)])\s/.test(last)) out.push('');
    out.push(line);
    return { content: out.join(eol) + eol, line: out.length, before: '' };
  }
  let at = sectionEnd;
  while (at - 1 > sectionStart && (lines[at - 1] as string).trim() === '') at--;
  if (at - 1 > sectionStart && STUB.test(lines[at - 1] as string)) {
    const before = lines[at - 1] as string;
    const out = [...lines];
    out[at - 1] = line;
    return { content: out.join(eol) + (endsWithNewline || text === '' ? eol : ''), line: at, before };
  }
  const out = [...lines.slice(0, at), line, ...lines.slice(at)];
  return { content: out.join(eol) + (endsWithNewline || text === '' ? eol : ''), line: at + 1, before: '' };
}

/** Write one checkbox line into an existing note, guarded by its modified time. */
export async function addInlineTask(storage: VaultStorage, index: VaultIndex, path: string, line: string): Promise<ChangeResult> {
  const stat = await storage.stat(path);
  const text = await storage.read(path);
  const r = insertTaskLine(text, line);
  const entry = await storage.write(path, r.content, stat.mtime);
  await index.refreshFile(path, { text: r.content, entry });
  return { path, line: r.line, before: r.before, after: line, written: true };
}

/** Today's journal note: the one that exists, or one made from the journal template. Returns its path. */
export async function journalForToday(storage: VaultStorage, index: VaultIndex, template: Template | undefined, today: string): Promise<string> {
  const existing = journalFor(listJournals(index), today);
  if (existing) return existing.path;
  if (!template) throw new Error("There is no journal template to make today's note from.");
  return (await createFromTemplate(storage, index, template, {}, today)).path;
}
