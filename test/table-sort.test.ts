import { describe, expect, it } from 'vitest';
import { findTables, parseTable, sortRows, writeTable } from '../src/tables';

const NOTE = ['| ID | Name | Note |', '| :-- | --- | --- |', '|  10 | beta | x |', '|2|Alpha| y |', '| 1 | **gamma** |  |', '|  | delta | z |'];

function sorted(lines: string[], c: number, dir: 'asc' | 'desc'): string[] {
  const b = findTables(lines)[0]!;
  return writeTable(sortRows(parseTable(b)!, c, dir), lines.slice(b.start, b.end + 1));
}

describe('sortRows', () => {
  it('sorts a column of numbers as numbers (2 before 10), empty last', () => {
    expect(sorted(NOTE, 0, 'asc').slice(2)).toEqual(['| 1 | **gamma** |  |', '|2|Alpha| y |', '|  10 | beta | x |', '|  | delta | z |']);
  });
  it('descending puts the largest first and still leaves empty last', () => {
    expect(sorted(NOTE, 0, 'desc').slice(2)).toEqual(['|  10 | beta | x |', '|2|Alpha| y |', '| 1 | **gamma** |  |', '|  | delta | z |']);
  });
  it('sorts text ignoring case and marks, and every row keeps its own text byte for byte', () => {
    const out = sorted(NOTE, 1, 'asc');
    expect(out.slice(2)).toEqual(['|2|Alpha| y |', '|  10 | beta | x |', '|  | delta | z |', '| 1 | **gamma** |  |']);
    expect(out.slice(0, 2)).toEqual(NOTE.slice(0, 2)); // header and separator untouched
    expect([...out.slice(2)].sort()).toEqual([...NOTE.slice(2)].sort());
  });
  it('puts numbers inside text in order, and keeps tied rows in their order', () => {
    const lines = ['| a | b |', '| --- | --- |', '| item 10 | 1 |', '| item 2 | 1 |', '| item 2 | 2 |'];
    expect(sorted(lines, 0, 'asc').slice(2)).toEqual(['| item 2 | 1 |', '| item 2 | 2 |', '| item 10 | 1 |']);
    expect(sorted(lines, 1, 'asc').slice(2)).toEqual(lines.slice(2));
  });
  it('sorting an already sorted column changes nothing', () => {
    const once = sorted(NOTE, 0, 'asc');
    expect(sorted(once, 0, 'asc')).toEqual(once);
  });
  it('empty cells come last in a text column too', () => {
    expect(sorted(NOTE, 2, 'asc').slice(2)).toEqual(['|  10 | beta | x |', '|2|Alpha| y |', '|  | delta | z |', '| 1 | **gamma** |  |']);
  });
});
