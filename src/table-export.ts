import { csvCell } from './tasks-csv';
import type { TableModel } from './tables';

/**
 * A table's contents as text to paste somewhere else: tab-separated (a spreadsheet, a ticket) or as a SQL `VALUES` list. The
 * header row is the column names. Cell text has its simple markdown marks taken off (bold, italics, code, links) and a `<br>`
 * becomes a line break. Reading only.
 */

/** A cell as plain text. */
export function plainCell(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(?<![\w*])([*_])(.+?)\1(?![\w*])/g, '$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .trim();
}

/** Tab-separated, one line per row, header first. A cell holding a tab, a line break or a quote is wrapped in quotes, the way a spreadsheet writes it. */
export function toTsv(m: TableModel): string {
  const cell = (s: string): string => {
    const t = plainCell(s);
    return /[\t\n"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return [m.head, ...m.rows].map((r) => r.cells.map(cell).join('\t')).join('\n');
}

const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

/** One value as SQL: a plain number as it is, an empty cell or the word NULL as NULL, anything else as a quoted string with `'` doubled. */
export function sqlValue(s: string): string {
  const t = plainCell(s);
  if (t === '' || /^null$/i.test(t)) return 'NULL';
  if (NUMBER.test(t)) return t;
  return `'${t.replace(/'/g, "''")}'`;
}

/** A SQL `VALUES` list: a comment with the column names, then one parenthesised row per table row. A table with no rows gives only the comment. */
export function toSqlValues(m: TableModel): string {
  const names = m.head.cells.map(plainCell).join(', ');
  if (!m.rows.length) return `-- ${names}`;
  return `-- ${names}\nVALUES\n${m.rows.map((r) => `  (${r.cells.map(sqlValue).join(', ')})`).join(',\n')}`;
}

/** The table as CSV text for a file: comma separated, header first, CRLF line ends, a byte order mark so Excel reads accents. Marks are taken off the cells and a cell that would run as a formula is kept as text. */
export function toCsv(m: TableModel): string {
  const line = (cells: string[]): string => cells.map((c) => csvCell(plainCell(c))).join(',');
  return '\ufeff' + [m.head.cells, ...m.rows.map((r) => r.cells)].map(line).join('\r\n') + '\r\n';
}
