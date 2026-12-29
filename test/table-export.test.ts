import { describe, expect, it } from 'vitest';
import { parseTable, type TableModel } from '../src/tables';
import { plainCell, sqlValue, toCsv, toSqlValues, toTsv } from '../src/table-export';

const model = (lines: string[]): TableModel => {
  const head = lines[0]!
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim());
  const rows = lines.slice(2).map((l) =>
    l
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim()),
  );
  return parseTable({ start: 0, end: lines.length - 1, head, align: head.map(() => null), rows })!;
};

describe('plainCell', () => {
  it('takes off simple markdown marks and turns breaks into line breaks', () => {
    expect(plainCell('**bold** and *it* and `code` and ~~gone~~')).toBe('bold and it and code and gone');
    expect(plainCell('[text](a.md) and [[Note|label]] and [[Plain]]')).toBe('text and label and Plain');
    expect(plainCell('one<br>two<br/>three')).toBe('one\ntwo\nthree');
    expect(plainCell('snake_case_name and 2*3*4')).toBe('snake_case_name and 2*3*4');
  });
});

describe('toTsv', () => {
  it('writes the header and every row, tab-separated', () => {
    const m = model(['| TemplateID | Template Name |', '| --- | --- |', '| 84 | MDM_SalesOfficeImport |', '| 62 | **MDM_Source** |']);
    expect(toTsv(m)).toBe('TemplateID\tTemplate Name\n84\tMDM_SalesOfficeImport\n62\tMDM_Source');
  });
  it('quotes a cell with a tab, a line break or a quote, the way a spreadsheet does', () => {
    const m = model(['| a | b |', '| --- | --- |', '| x<br>y | say "hi" |']);
    expect(toTsv(m)).toBe('a\tb\n"x\ny"\t"say ""hi"""');
  });
  it('keeps empty cells so the columns stay lined up', () => {
    const m = model(['| a | b | c |', '| --- | --- | --- |', '| 1 |  | 3 |']);
    expect(toTsv(m)).toBe('a\tb\tc\n1\t\t3');
  });
});

describe('SQL', () => {
  it('numbers stay numbers, text is quoted with quotes doubled, empty and NULL are NULL', () => {
    expect(sqlValue('84')).toBe('84');
    expect(sqlValue('-3.5')).toBe('-3.5');
    expect(sqlValue('007')).toBe("'007'");
    expect(sqlValue("O'Brien")).toBe("'O''Brien'");
    expect(sqlValue('')).toBe('NULL');
    expect(sqlValue('null')).toBe('NULL');
    expect(sqlValue('1e5')).toBe("'1e5'");
  });
  it('writes a VALUES list under a comment with the column names', () => {
    const m = model(['| TemplateID | Template Name |', '| --- | --- |', '| 84 | MDM_SalesOfficeImport |', '| 62 |  |']);
    expect(toSqlValues(m)).toBe("-- TemplateID, Template Name\nVALUES\n  (84, 'MDM_SalesOfficeImport'),\n  (62, NULL)");
  });
  it('a table with no rows gives only the column names', () => {
    expect(toSqlValues(model(['| a | b |', '| --- | --- |']))).toBe('-- a, b');
  });
});

describe('toCsv', () => {
  it('writes a BOM, a header row and CRLF line ends, quoting what needs it', () => {
    const m = model(['| name | note |', '| --- | --- |', '| **A, B** | say "hi" |', '| x<br>y | plain |']);
    expect(toCsv(m)).toBe('\ufeffname,note\r\n"A, B","say ""hi"""\r\n"x\ny",plain\r\n');
  });
  it('keeps a cell that starts like a formula as text, and numbers as they are', () => {
    const m = model(['| a | b |', '| --- | --- |', '| =SUM(A1) | -5 |']);
    expect(toCsv(m)).toBe("\ufeffa,b\r\n'=SUM(A1),-5\r\n");
  });
});
