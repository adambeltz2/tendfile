import { describe, expect, it } from 'vitest';
import { findAll, matchFrom, MAX_MATCHES } from '../src/find';

describe('findAll', () => {
  it('finds every place, ignoring case by default, without overlapping', () => {
    expect(findAll('Table table TABLE', 'table').matches).toEqual([
      { from: 0, to: 5 },
      { from: 6, to: 11 },
      { from: 12, to: 17 },
    ]);
    expect(findAll('aaaa', 'aa').matches).toEqual([
      { from: 0, to: 2 },
      { from: 2, to: 4 },
    ]);
  });

  it('can match case, and treats what is typed as plain text, not a pattern', () => {
    expect(findAll('Table table', 'Table', true).matches).toEqual([{ from: 0, to: 5 }]);
    expect(findAll('a.b (x) a-b', '.').matches).toEqual([{ from: 1, to: 2 }]);
    expect(findAll('a.b (x) a-b', '(x)').matches).toEqual([{ from: 4, to: 7 }]);
    expect(findAll('a|b', 'a|b').matches).toHaveLength(1);
  });

  it('an empty query or no match finds nothing', () => {
    expect(findAll('abc', '').matches).toEqual([]);
    expect(findAll('abc', 'z').matches).toEqual([]);
    expect(findAll('', 'a').matches).toEqual([]);
  });

  it('keeps positions right when a letter changes length in lower case, and across lines', () => {
    const text = 'İ x\nİ x';
    const m = findAll(text, 'x').matches;
    expect(m.map((r) => text.slice(r.from, r.to))).toEqual(['x', 'x']);
    expect(findAll('one\ntwo\none', 'one').matches).toEqual([
      { from: 0, to: 3 },
      { from: 8, to: 11 },
    ]);
  });

  it('stops at the cap and says so', () => {
    const r = findAll('a'.repeat(MAX_MATCHES + 50), 'a');
    expect(r.matches).toHaveLength(MAX_MATCHES);
    expect(r.capped).toBe(true);
    expect(findAll('aaa', 'a').capped).toBe(false);
  });
});

describe('matchFrom', () => {
  const ms = [
    { from: 2, to: 4 },
    { from: 10, to: 12 },
    { from: 20, to: 22 },
  ];
  it('goes to the next match at or after the position, and wraps round', () => {
    expect(matchFrom(ms, 0)).toBe(0);
    expect(matchFrom(ms, 5)).toBe(1);
    expect(matchFrom(ms, 10)).toBe(1);
    expect(matchFrom(ms, 23)).toBe(0);
  });
  it('going back takes the match before the position, and wraps round', () => {
    expect(matchFrom(ms, 12, true)).toBe(1);
    expect(matchFrom(ms, 11, true)).toBe(0);
    expect(matchFrom(ms, 1, true)).toBe(2);
  });
  it('no matches is -1', () => {
    expect(matchFrom([], 0)).toBe(-1);
  });
});
