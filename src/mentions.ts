import type { FileEdit } from './bulk';
import type { VaultIndex } from './index';
import type { Note } from './parse';
import { frontmatterLength } from './task-line';

/**
 * Unlinked mentions: other notes that say a note's title (or one of its aliases) in plain words without linking to it. Reading finds them;
 * making one a link rewrites only that span of that line. Nothing here is stored: the list is worked out from the notes when asked.
 */

export interface Mention {
  /** The note that says it, and the 1-based line and 0-based column where the words start. */
  path: string;
  title: string;
  line: number;
  col: number;
  /** The words as written there (their case and spelling), and the whole line for context. */
  matched: string;
  text: string;
}

/** The most mentions listed for one note, and in all. */
export const PER_NOTE = 3;
export const MAX_MENTIONS = 60;

/** The names to look for: the title and the aliases, once each, at least three characters, and not just a date or number. */
export function mentionNames(n: Note): string[] {
  const out: string[] = [];
  for (const raw of [n.title, ...n.aliases]) {
    const s = raw.replace(/\s+/g, ' ').trim();
    if (s.length < 3 || /^[\d\s./:-]+$/.test(s)) continue;
    if (!out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The line with everything that is not plain prose blanked out (same length): inline code, links, web addresses and HTML tags. */
function prose(line: string): string {
  const blank = (m: string): string => ' '.repeat(m.length);
  return line
    .replace(/`[^`]*`/g, blank)
    .replace(/!?\[\[[^\]]*\]\]/g, blank)
    .replace(/!?\[[^\]]*\]\([^)]*\)/g, blank)
    .replace(/https?:\/\/[^\s<>)]+/g, blank)
    .replace(/<[^>\n]+>/g, blank);
}

/**
 * The places other notes use this note's name in plain words. Skips front matter, code blocks, HTML comments, and words that are already
 * inside a link or an inline code span. Matching ignores case and needs a word boundary on both sides. At most three lines per note and
 * sixty in all; `more` says some were left out.
 */
export function findMentions(index: VaultIndex, target: Note): { list: Mention[]; more: boolean } {
  const names = mentionNames(target).sort((a, b) => b.length - a.length);
  if (!names.length) return { list: [], more: false };
  const re = new RegExp(String.raw`(?<![\p{L}\p{N}_])(${names.map(escapeRe).join('|')})(?![\p{L}\p{N}_])`, 'giu');
  const lower = names.map((n) => n.toLowerCase());
  const list: Mention[] = [];
  let more = false;
  const others = [...index.notes.values()].filter((n) => n.path !== target.path).sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path));
  for (const n of others) {
    const hay = n.text.toLowerCase();
    if (!lower.some((x) => hay.includes(x))) continue; // most notes stop here
    const body = n.text.slice(frontmatterLength(n.text));
    const firstLine = n.text.slice(0, n.text.length - body.length).split('\n').length - 1;
    let fence = false;
    let comment = false;
    let count = 0;
    const lines = body.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const raw = (lines[i] as string).replace(/\r$/, '');
      if (/^\s*(```|~~~)/.test(raw)) {
        fence = !fence;
        continue;
      }
      if (fence) continue;
      if (comment || raw.trimStart().startsWith('<!--')) {
        comment = !(comment ? raw : raw.slice(raw.indexOf('<!--') + 4)).includes('-->');
        continue;
      }
      const p = prose(raw);
      re.lastIndex = 0;
      const m = re.exec(p);
      if (!m) continue;
      if (count >= PER_NOTE || list.length >= MAX_MENTIONS) {
        more = true;
        break;
      }
      count++;
      list.push({ path: n.path, title: n.title, line: firstLine + i + 1, col: m.index, matched: raw.slice(m.index, m.index + m[0].length), text: raw });
    }
  }
  return { list, more };
}

/**
 * The change that makes a mention a link, as a whole-file edit (the file text before and after) the guarded write path can apply and undo.
 * The words keep their own spelling: `[[Template Review]]` when that name finds the note, else `[[file-name|words as written]]`. undefined when
 * the line no longer holds those words where they were.
 */
export function planMentionLink(index: VaultIndex, m: Mention, target: Note): FileEdit | undefined {
  const source = index.notes.get(m.path);
  if (!source) return undefined;
  const before = source.text;
  const starts = [0];
  for (let i = 0; i < before.length; i++) if (before[i] === '\n') starts.push(i + 1);
  const at = starts[m.line - 1];
  if (at === undefined) return undefined;
  const off = at + m.col;
  if (before.slice(off, off + m.matched.length) !== m.matched) return undefined;
  const byWords = index.resolveLink(source, { kind: 'wiki', target: m.matched, line: 0 });
  let name = target.name;
  const viaStem = index.resolveLink(source, { kind: 'wiki', target: target.name, line: 0 });
  if (viaStem.path !== target.path) name = target.path.replace(/\.md$/i, '');
  const link = byWords.path === target.path ? `[[${m.matched}]]` : `[[${name}|${m.matched}]]`;
  const after = before.slice(0, off) + link + before.slice(off + m.matched.length);
  return { path: m.path, before, after, tasks: 0, line: m.line, was: m.text.trim(), now: m.text.replace(m.matched, link).trim() };
}
