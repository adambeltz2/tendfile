import { describe, expect, it } from 'vitest';
import { cleanQuery, isSaved, MAX_SAVED, moveSearch, parseSaved, pinSearch, unpinSearch } from '../src/saved-searches';

describe('saved searches', () => {
  it('cleans a query: spaces collapsed, ends trimmed', () => {
    expect(cleanQuery('  tag:launch   is:open ')).toBe('tag:launch is:open');
  });
  it('reads a stored list tolerantly', () => {
    expect(parseSaved(null)).toEqual([]);
    expect(parseSaved('x')).toEqual([]);
    expect(parseSaved(['a  b', 3, '', ' ', 'a b', 'c', null])).toEqual(['a b', 'c']);
    expect(parseSaved(Array.from({ length: 20 }, (_, i) => `q${i}`))).toHaveLength(MAX_SAVED);
  });
  it('pins at the end, once, never an empty search, and not past the limit', () => {
    expect(pinSearch([], '  is:open ')).toEqual(['is:open']);
    expect(pinSearch(['is:open'], 'is:open')).toEqual(['is:open']);
    expect(pinSearch(['a'], '   ')).toEqual(['a']);
    const full = Array.from({ length: MAX_SAVED }, (_, i) => `q${i}`);
    expect(pinSearch(full, 'new')).toBe(full);
    expect(pinSearch(['a'], 'b')).toEqual(['a', 'b']);
  });
  it('tells whether a search is pinned, ignoring stray spaces', () => {
    expect(isSaved(['a b'], ' a   b ')).toBe(true);
    expect(isSaved(['a b'], 'a')).toBe(false);
  });
  it('unpins', () => {
    expect(unpinSearch(['a', 'b', 'c'], ' b ')).toEqual(['a', 'c']);
    expect(unpinSearch(['a'], 'zzz')).toEqual(['a']);
  });
  it('moves one place, and not past either end', () => {
    expect(moveSearch(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveSearch(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    const l = ['a', 'b'];
    expect(moveSearch(l, 0, -1)).toBe(l);
    expect(moveSearch(l, 1, 1)).toBe(l);
    expect(moveSearch(l, 5, 1)).toBe(l);
  });
});
