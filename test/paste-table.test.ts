import { describe, expect, it } from 'vitest';
import { gridToTable, inCodeOrFrontmatter, parseGrid, pasteTable } from '../src/paste-table';

const SHEET = 'Name\tQty\nPens\t3\nInk\t1\n';
const TABLE = '| Name | Qty |\n| --- | --- |\n| Pens | 3 |\n| Ink | 1 |';

/** Apply a paste to a note the way the editor does. */
function paste(doc: string, at: number, pasted: string, to = at): string | undefined {
  const r = pasteTable(doc, at, to, pasted);
  return r && doc.slice(0, r.from) + r.insert + doc.slice(r.to);
}

describe('parseGrid', () => {
  it('reads tab-separated rows, with Windows line breaks and a trailing break from the copy', () => {
    expect(parseGrid('a\tb\r\n1\t2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('reads a quoted cell holding a tab, a line break or quotes', () => {
    expect(parseGrid('a\tb\n"x\ty"\t"line1\nline2"\n"say ""hi"""\tz')).toEqual([
      ['a', 'b'],
      ['x\ty', 'line1\nline2'],
      ['say "hi"', 'z'],
    ]);
  });

  it('keeps empty cells and is not fooled by a quote in the middle of a cell', () => {
    expect(parseGrid('a\t\tc\n1\t2\t3')).toEqual([
      ['a', '', 'c'],
      ['1', '2', '3'],
    ]);
    expect(parseGrid('5" pipe\tb\nx\ty')).toEqual([
      ['5" pipe', 'b'],
      ['x', 'y'],
    ]);
  });

  it('is not a grid: one row, one column, a row with no tab, or an unclosed quote', () => {
    expect(parseGrid('a\tb')).toBeUndefined();
    expect(parseGrid('a\nb\nc')).toBeUndefined();
    expect(parseGrid('a\tb\nno tab here')).toBeUndefined();
    expect(parseGrid('a\tb\n"open\tz')).toBeUndefined();
  });
});

describe('gridToTable', () => {
  it('makes the first row the header, pads short rows, and escapes pipes and line breaks', () => {
    expect(gridToTable([['A', 'B|C', 'D'], ['1'], ['x\ny', ' 2 ', '3']])).toEqual([
      '| A | B\\|C | D |',
      '| --- | --- | --- |',
      '| 1 |  |  |',
      '| x<br>y | 2 | 3 |',
    ]);
  });
});

describe('pasteTable', () => {
  it('on an empty note, or an empty line, makes just the table', () => {
    expect(paste('', 0, SHEET)).toBe(`${TABLE}\n`);
    expect(paste('Intro\n\n', 7, SHEET)).toBe(`Intro\n\n${TABLE}\n`);
  });

  it('puts a blank line between the table and the text above and below', () => {
    expect(paste('Intro\nrest\n', 6, SHEET)).toBe(`Intro\n\n${TABLE}\n\nrest\n`);
  });

  it('in the middle of a line, starts a new block and keeps the rest of the line below the table', () => {
    expect(paste('Hello world\n', 5, SHEET)).toBe(`Hello\n\n${TABLE}\n\n world\n`);
  });

  it('replaces a selection, and starts at the margin when the line was indented', () => {
    expect(paste('See: old\n', 5, SHEET, 8)).toBe(`See:\n\n${TABLE}\n`);
    expect(paste('Intro\n\n   \n', 9, SHEET)).toBe(`Intro\n\n${TABLE}\n`);
  });

  it('does not touch the rest of the note', () => {
    const doc = '---\ntitle: T\n---\n# H\n\n\n\nEnd\n';
    const at = doc.indexOf('\n\n\nEnd') + 1;
    const out = paste(doc, at, SHEET)!;
    expect(out.startsWith('---\ntitle: T\n---\n# H\n\n')).toBe(true);
    expect(out.endsWith('\nEnd\n')).toBe(true);
    expect(out).toContain(TABLE);
  });

  it('leaves ordinary text, a single row and text with no tab to the normal paste', () => {
    expect(pasteTable('x', 1, 1, 'just words')).toBeUndefined();
    expect(pasteTable('x', 1, 1, 'a\tb')).toBeUndefined();
    expect(pasteTable('x', 1, 1, 'one\ntwo\nthree')).toBeUndefined();
  });

  it('is plain text inside front matter and inside a fenced code block', () => {
    const doc = '---\ntitle: T\n---\n```sql\nSELECT 1\n```\nafter\n';
    expect(pasteTable(doc, 6, 6, SHEET)).toBeUndefined();
    expect(pasteTable(doc, doc.indexOf('SELECT') + 3, doc.indexOf('SELECT') + 3, SHEET)).toBeUndefined();
    expect(pasteTable(doc, doc.indexOf('after'), doc.indexOf('after'), SHEET)).toBeDefined();
  });
});

describe('inCodeOrFrontmatter', () => {
  it('knows front matter, a fence, its fence lines, and text outside', () => {
    const doc = '---\na: 1\n---\ntext\n```\ncode\n```\nout\n';
    expect(inCodeOrFrontmatter(doc, 5)).toBe(true);
    expect(inCodeOrFrontmatter(doc, doc.indexOf('text'))).toBe(false);
    expect(inCodeOrFrontmatter(doc, doc.indexOf('code'))).toBe(true);
    expect(inCodeOrFrontmatter(doc, doc.indexOf('out'))).toBe(false);
  });
});
