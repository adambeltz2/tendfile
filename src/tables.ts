import { cells, TABLE_SEP } from './render';

/** A markdown table found in a note: where it sits (0-based line numbers, both included) and what is in its cells. */
export interface TableBlock {
  start: number;
  end: number;
  head: string[];
  align: ('left' | 'center' | 'right' | null)[];
  rows: string[][];
}

const FENCE = /^\s*(```|~~~)/;

/**
 * Every table in the lines of a note: a header row, a separator row (`| --- | :-: |`) and the rows under it, up to the
 * first line without a `|`. Tables inside frontmatter, a fenced code block or an HTML comment are code or notes to
 * yourself, so they are left out. Reading only; nothing is changed.
 */
export function findTables(lines: string[]): TableBlock[] {
  const out: TableBlock[] = [];
  const at = (n: number): string => (lines[n] ?? '').replace(/\r$/, '');
  let i = 0;
  if (at(0) === '---') {
    for (let n = 1; n < lines.length; n++) {
      if (at(n) === '---' || at(n) === '...') {
        i = n + 1;
        break;
      }
    }
  }
  let fence = false;
  let comment = false;
  for (; i < lines.length; i++) {
    const l = at(i);
    if (FENCE.test(l)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    if (comment || l.trimStart().startsWith('<!--')) {
      comment = !(comment ? l : l.slice(l.indexOf('<!--') + 4)).includes('-->');
      continue;
    }
    if (!l.includes('|') || i + 1 >= lines.length || !TABLE_SEP.test(at(i + 1))) continue;
    const head = cells(l);
    const sep = cells(at(i + 1));
    if (sep.length !== head.length) continue; // GFM: a table's header and separator have the same number of cells
    const align = sep.map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null));
    const rows: string[][] = [];
    let end = i + 1;
    while (end + 1 < lines.length && at(end + 1).includes('|') && at(end + 1).trim()) rows.push(cells(at(++end)));
    out.push({ start: i, end, head, align, rows });
    i = end;
  }
  return out;
}

/* ---------- editing a table as a table ---------- */

export type Align = 'left' | 'center' | 'right' | null;

/** One row of a table. `src` is the line of the table's original text it came from, so an untouched row keeps its own text. */
export interface TRow {
  cells: string[];
  src?: number;
}

/** A table in a note, as cells. Cell text is the markdown of the cell, with `\|` read as `|` and `<br>` as it is written. */
export interface TableModel {
  head: TRow;
  align: Align[];
  /** The separator line's place in the original text, kept while the alignment and columns are unchanged. */
  sepSrc?: number;
  rows: TRow[];
}

const sepCell = (a: Align): string => (a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---');

/** A cell as written in a line: a `|` is escaped and a line break is a break tag. */
export const escapeCell = (s: string): string => s.replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|');

/**
 * The lines of a table (header, separator, rows) as cells to edit, or undefined when a visual edit could lose something:
 * a row with more cells than the header has columns would have its extra cells dropped, so such a table is left as text.
 */
export function parseTable(block: TableBlock): TableModel | undefined {
  const n = block.head.length;
  if (!n || block.rows.some((r) => r.length > n)) return undefined;
  const pad = (r: string[]): string[] => [...r, ...Array.from({ length: n - r.length }, () => '')];
  return { head: { cells: [...block.head], src: 0 }, align: [...block.align], sepSrc: 1, rows: block.rows.map((r, i) => ({ cells: pad(r), src: i + 2 })) };
}

/** The table as lines. A row or separator that was not changed is written exactly as it was; a changed one is written compactly. */
export function writeTable(m: TableModel, original: string[]): string[] {
  const line = (cells: string[]): string => `| ${cells.map(escapeCell).join(' | ')} |`;
  const keep = (r: TRow): string => (r.src !== undefined && original[r.src] !== undefined ? (original[r.src] as string) : line(r.cells));
  const sep = m.sepSrc !== undefined && original[m.sepSrc] !== undefined ? (original[m.sepSrc] as string) : `| ${m.align.map(sepCell).join(' | ')} |`;
  return [keep(m.head), sep, ...m.rows.map(keep)];
}

const dirty = (cells: string[]): TRow => ({ cells });
const width = (m: TableModel): number => m.head.cells.length;

/** A new cell text. `r` is -1 for the header. */
export function setCell(m: TableModel, r: number, c: number, text: string): TableModel {
  const old = r < 0 ? m.head : m.rows[r];
  if (!old || old.cells[c] === undefined || old.cells[c] === text) return m;
  const cells = old.cells.map((x, i) => (i === c ? text : x));
  return r < 0 ? { ...m, head: dirty(cells) } : { ...m, rows: m.rows.map((x, i) => (i === r ? dirty(cells) : x)) };
}

/** A blank row at a position among the body rows (0 is above the first). */
export function insertRow(m: TableModel, at: number): TableModel {
  const rows = [...m.rows];
  rows.splice(Math.max(0, Math.min(at, rows.length)), 0, dirty(Array.from({ length: width(m) }, () => '')));
  return { ...m, rows };
}

export function deleteRow(m: TableModel, r: number): TableModel {
  return r < 0 || r >= m.rows.length ? m : { ...m, rows: m.rows.filter((_, i) => i !== r) };
}

/** A blank column at a position (0 is before the first). Every row changes, so every row is rewritten. */
export function insertCol(m: TableModel, at: number): TableModel {
  const i = Math.max(0, Math.min(at, width(m)));
  const add = (cells: string[], fill: string): string[] => [...cells.slice(0, i), fill, ...cells.slice(i)];
  return {
    head: dirty(add(m.head.cells, `Column ${width(m) + 1}`)),
    align: [...m.align.slice(0, i), null, ...m.align.slice(i)],
    rows: m.rows.map((r) => dirty(add(r.cells, ''))),
  };
}

/** One column moved to another place (`to` is its new index). The header, the alignment and every row move together, so each cell stays with its column. */
export function moveCol(m: TableModel, c: number, to: number): TableModel {
  const n = width(m);
  if (c < 0 || c >= n || to < 0 || to >= n || c === to) return m;
  const move = <T>(xs: T[]): T[] => {
    const out = xs.filter((_, i) => i !== c);
    out.splice(to, 0, xs[c] as T);
    return out;
  };
  return { head: dirty(move(m.head.cells)), align: move(m.align), rows: m.rows.map((r) => dirty(move(r.cells))) };
}

/** Removes a column; a table keeps at least one. */
export function deleteCol(m: TableModel, c: number): TableModel {
  if (width(m) < 2 || c < 0 || c >= width(m)) return m;
  const drop = (cells: string[]): string[] => cells.filter((_, i) => i !== c);
  return { head: dirty(drop(m.head.cells)), align: m.align.filter((_, i) => i !== c), rows: m.rows.map((r) => dirty(drop(r.cells))) };
}

export function setAlign(m: TableModel, c: number, a: Align): TableModel {
  if (c < 0 || c >= width(m) || m.align[c] === a) return m;
  return { ...m, align: m.align.map((x, i) => (i === c ? a : x)), sepSrc: undefined };
}

/** A starter table of a size: a header row, a separator and blank rows. */
/** A cell as text to compare: marks off enough to sort by what is read (bold, links, code), nothing else. */
const sortKey = (s: string): string =>
  s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
const NUM = /^-?\d+(?:[.,]\d+)?$/;

/**
 * The rows put in order by one column, ascending or descending. A column whose filled cells are all numbers sorts as numbers (2 before 10);
 * anything else sorts as text, ignoring case, with numbers inside text in order (item 2 before item 10). Empty cells come last either
 * way, and rows that tie keep the order they had. Each row keeps its own text: only the order of the lines changes.
 */
export function sortRows(m: TableModel, c: number, dir: 'asc' | 'desc'): TableModel {
  const keys = m.rows.map((r) => sortKey(r.cells[c] ?? ''));
  const numeric = keys.some((k) => k !== '') && keys.every((k) => k === '' || NUM.test(k));
  const sign = dir === 'asc' ? 1 : -1;
  const order = m.rows.map((_, i) => i);
  order.sort((a, b) => {
    const x = keys[a] as string;
    const y = keys[b] as string;
    if (x === '' || y === '') return x === y ? a - b : x === '' ? 1 : -1;
    const d = numeric ? Number(x.replace(',', '.')) - Number(y.replace(',', '.')) : x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' });
    return d === 0 ? a - b : d * sign;
  });
  return { ...m, rows: order.map((i) => m.rows[i] as TRow) };
}

export function sizedTable(columns: number, rows: number): string[] {
  const n = Math.max(1, Math.min(12, Math.round(columns) || 1));
  const body = Math.max(0, Math.min(50, Math.round(rows) || 0));
  const head = `| ${Array.from({ length: n }, (_, c) => `Column ${c + 1}`).join(' | ')} |`;
  const sep = `| ${Array.from({ length: n }, () => '---').join(' | ')} |`;
  const blank = `|${Array.from({ length: n }, () => '  ').join('|')}|`;
  return [head, sep, ...Array.from({ length: body }, () => blank)];
}

/**
 * Room to write after a table. A table that ends the note, or is followed straight away by text or a code fence, has no line of
 * its own below it, so the cursor can only land inside its last row (or on the next block). `nextLine` is the line after the
 * table, or undefined at the end of the note. A blank next line is room already: nothing is added and the cursor goes there.
 * Otherwise a blank line and an empty line are added after the last row (the blank line keeps the table a table), and the cursor
 * goes on the empty one.
 */
export function roomBelowTable(nextLine: string | undefined): { insert: string; toNext: boolean } {
  if (nextLine !== undefined && nextLine.trim() === '') return { insert: '', toNext: true };
  return { insert: '\n\n', toNext: false };
}
