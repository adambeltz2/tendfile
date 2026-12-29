import { sections } from './fold';
import { frontmatterLength } from './task-line';

/**
 * What a hover over a `[[link]]` shows of the note it points to: its first lines, as they are written. Reading only.
 */

export interface Excerpt {
  /** The first lines of the note's text, without its front matter and without a title heading that just repeats the title. */
  text: string;
  /** More of the note follows. */
  more: boolean;
}

const MAX_LINES = 8;
const MAX_CHARS = 600;

/** The opening of a note: front matter and leading blank lines left out, at most 8 lines and 600 characters, one blank line at most between paragraphs. */
export function excerpt(raw: string, title = ''): Excerpt {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const body = text.slice(frontmatterLength(text));
  const lines = body.split(/\r?\n/);
  let i = 0;
  while (i < lines.length && !(lines[i] as string).trim()) i++;
  // A first heading that only says the title again is not shown twice.
  const head = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(lines[i] ?? '');
  if (head && title && (head[1] ?? '').trim().toLowerCase() === title.trim().toLowerCase()) i++;
  const out: string[] = [];
  let chars = 0;
  let more = false;
  for (; i < lines.length; i++) {
    const line = (lines[i] as string).replace(/\s+$/, '');
    if (!line && (!out.length || !out[out.length - 1])) continue; // no blank first, no two blanks
    if (out.length >= MAX_LINES || chars + line.length > MAX_CHARS) {
      more = lines.slice(i).some((l) => l.trim());
      if (chars + line.length > MAX_CHARS && out.length < MAX_LINES && line) {
        out.push(line.slice(0, Math.max(0, MAX_CHARS - chars)).trimEnd() + '…');
        more = true;
      }
      break;
    }
    out.push(line);
    chars += line.length;
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return { text: out.join('\n'), more };
}

/** What lies under the heading on line `line` (1-based) of a note: up to the next heading of the same or a higher level, trimmed the same way as the opening of a note. Empty when the heading has nothing under it. */
export function sectionExcerpt(raw: string, line: number): Excerpt {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const sec = sections(text).find((s) => s.line === line);
  if (!sec?.bodyTo) return { text: '', more: false };
  const body = text.split('\n').slice(line, sec.bodyTo).join('\n');
  return excerpt(body);
}

/** The start and end (columns) of the `[[wiki]]` or `[text](note.md)` link that has `col` inside it, or undefined. */
export function linkSpan(line: string, col: number): { from: number; to: number } | undefined {
  for (const m of line.matchAll(/\[\[([^\]]+)\]\]|(?<!!)\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const from = m.index ?? 0;
    if (col > from && col < from + m[0].length) return { from, to: from + m[0].length };
  }
  return undefined;
}
