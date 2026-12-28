/**
 * Fenced code blocks (``` or ~~~) in a note. Reading only; nothing here changes a note.
 */

const OPEN = /^\s*(```+|~~~+)[ \t]*([^\s`]*)/;

export interface CodeBlock {
  /** The word after the opening fence (`sql`, `json`), lower-cased, or an empty string. */
  lang: string;
  /** What is between the fences, lines joined with line breaks and no fence lines. */
  body: string;
  /** Line numbers (0-based) of the opening fence and of the closing one (the last line of the note if it is never closed). */
  open: number;
  close: number;
}

/**
 * The code block whose opening fence is on line `open` (0-based), or undefined when that line is not an opening fence. A block
 * ends at the next line that starts with the same fence character at least as long; a block that is never closed runs to the end.
 */
export function codeBlockAt(lines: string[], open: number): CodeBlock | undefined {
  const m = OPEN.exec(lines[open] ?? '');
  if (!m) return undefined;
  const fence = m[1] as string;
  const closing = new RegExp(`^\\s*${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`);
  let close = lines.length - 1;
  for (let i = open + 1; i < lines.length; i++) {
    if (closing.test((lines[i] ?? '').replace(/\r$/, ''))) {
      close = i;
      break;
    }
  }
  const closed = close > open && closing.test((lines[close] ?? '').replace(/\r$/, ''));
  const body = lines.slice(open + 1, closed ? close : lines.length).map((l) => l.replace(/\r$/, ''));
  return { lang: (m[2] ?? '').toLowerCase(), body: body.join('\n'), open, close };
}

/** The language word on an opening fence line (`sql` from "```sql"), lower-cased; empty when there is none. */
export const fenceLang = (line: string): string => (OPEN.exec(line)?.[2] ?? '').toLowerCase();
