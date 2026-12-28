import { escapeCell } from './tables';
import { frontmatterLength } from './task-line';

/**
 * Cells copied from a spreadsheet or a query result arrive as text with tabs between cells and a line break between rows (a
 * cell holding a line break or a tab is wrapped in double quotes, with `""` for a quote). Pasting that into a note turns it into
 * a markdown table, with the first row as the header.
 */

/** The cells of tab-separated text as rows, or undefined if it is not a grid: at least two rows and two columns, a tab on every row. */
export function parseGrid(text: string): string[][] | undefined {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let atStart = true; // at the start of a cell, where a quote can open
  const s = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && atStart) {
      quoted = true;
      atStart = false;
    } else if (ch === '\t') {
      row.push(cell);
      cell = '';
      atStart = true;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      atStart = true;
    } else {
      cell += ch;
      atStart = false;
    }
  }
  if (quoted) return undefined; // a quote that never closes is not a grid
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1]!.every((c) => c.trim() === '')) rows.pop(); // a trailing line break from the copy
  if (rows.length < 2 || rows.some((r) => r.length < 2)) return undefined;
  return rows;
}

/** The markdown lines of a grid: a header row, a separator and the rest, each row padded to the widest. */
export function gridToTable(rows: string[][]): string[] {
  const n = Math.max(...rows.map((r) => r.length));
  const line = (r: string[]): string => `| ${Array.from({ length: n }, (_, i) => escapeCell((r[i] ?? '').trim())).join(' | ')} |`;
  const [head, ...body] = rows as [string[], ...string[][]];
  return [line(head), `| ${Array.from({ length: n }, () => '---').join(' | ')} |`, ...body.map(line)];
}

/** Whether a position in a note is in its front matter or inside a fenced code block, where pasted text must stay text. */
export function inCodeOrFrontmatter(doc: string, pos: number): boolean {
  if (pos < frontmatterLength(doc)) return true;
  let fence = false;
  let at = 0;
  for (const l of doc.split('\n')) {
    const end = at + l.length;
    if (at > pos) break;
    if (/^\s*(```|~~~)/.test(l) && end < pos) fence = !fence;
    else if (/^\s*(```|~~~)/.test(l) && at <= pos && pos <= end) return true; // on the fence line itself
    at = end + 1;
  }
  return fence;
}

/**
 * What to put in place of the selection (from to to) when `pasted` is a grid of cells and the paste is not in code or front
 * matter: the table, on lines of its own with a blank line around it. undefined means paste as usual. The range can start earlier
 * (an indent before the cursor) and end later (blank space after it) than the selection, so the table's lines start at the margin.
 */
export function pasteTable(doc: string, from: number, to: number, pasted: string): { from: number; to: number; insert: string } | undefined {
  if (!pasted.includes('\t')) return undefined;
  const grid = parseGrid(pasted);
  if (!grid || inCodeOrFrontmatter(doc, from)) return undefined;
  const table = gridToTable(grid).join('\n');
  const before = doc.slice(0, from);
  const lineStart = before.slice(before.lastIndexOf('\n') + 1);
  let start = from;
  let lead = '';
  if (lineStart.trim() !== '') {
    lead = '\n\n'; // text before the cursor on its line: the table starts a new block
    start = from - (/[ \t]*$/.exec(before)?.[0].length ?? 0); // without the space left at the end of that line
  } else {
    start = from - lineStart.length;
    const upTo = before.slice(0, start);
    if (upTo !== '' && !/\n[ \t]*\n$/.test(upTo)) lead = '\n'; // the line above is text: a blank line between
  }
  const after = doc.slice(to);
  const nl = after.indexOf('\n');
  const rest = nl < 0 ? after : after.slice(0, nl);
  let end = to;
  let tail: string;
  if (rest.trim() !== '')
    tail = '\n\n'; // text after the cursor on its line goes below the table
  else {
    end = to + rest.length;
    const more = after.slice(rest.length); // '' or starts with the line break
    if (more === '') tail = '\n';
    else {
      const next = more.slice(1);
      const nextLine = next.slice(0, next.indexOf('\n') < 0 ? undefined : next.indexOf('\n'));
      tail = next === '' || nextLine.trim() === '' ? '' : '\n';
    }
  }
  return { from: start, to: end, insert: `${lead}${table}${tail}` };
}
