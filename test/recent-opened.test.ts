import { describe, expect, it } from 'vitest';
import { liveOpened, openedAgo, OPENED_MAX, parseOpened, recordOpened, remapOpened } from '../src/recent-opened';

const L = [
  { path: 'a.md', at: 300 },
  { path: 'b.md', at: 200 },
  { path: 'c.md', at: 100 },
];

describe('recently opened', () => {
  it('puts a note at the top once, however often it is opened', () => {
    expect(recordOpened(L, 'c.md', 400).map((e) => e.path)).toEqual(['c.md', 'a.md', 'b.md']);
    expect(recordOpened(recordOpened(L, 'c.md', 400), 'c.md', 500)).toEqual([
      { path: 'c.md', at: 500 },
      { path: 'a.md', at: 300 },
      { path: 'b.md', at: 200 },
    ]);
    expect(recordOpened([], 'x.md', 1)).toEqual([{ path: 'x.md', at: 1 }]);
  });

  it('keeps only the newest OPENED_MAX', () => {
    let list: ReturnType<typeof recordOpened> = [];
    for (let i = 0; i < OPENED_MAX + 5; i++) list = recordOpened(list, `n${i}.md`, i);
    expect(list.length).toBe(OPENED_MAX);
    expect(list[0]?.path).toBe(`n${OPENED_MAX + 4}.md`);
    expect(list.some((e) => e.path === 'n0.md')).toBe(false);
  });

  it('leaves out notes that are gone, and changes nothing else', () => {
    expect(liveOpened(L, (p) => p !== 'b.md')).toEqual([L[0], L[2]]);
  });

  it('follows a renamed note, and a renamed folder with everything under it', () => {
    expect(remapOpened(L, 'b.md', 'sub/b2.md').map((e) => e.path)).toEqual(['a.md', 'sub/b2.md', 'c.md']);
    const f = [
      { path: 'p/x.md', at: 5 },
      { path: 'p/q/y.md', at: 4 },
      { path: 'p2/z.md', at: 3 },
    ];
    expect(remapOpened(f, 'p', 'proj').map((e) => e.path)).toEqual(['proj/x.md', 'proj/q/y.md', 'p2/z.md']); // p2 is not under p
  });

  it('merges two paths that become one, keeping the newest time', () => {
    expect(
      remapOpened(
        [
          { path: 'x.md', at: 9 },
          { path: 'y.md', at: 3 },
        ],
        'y.md',
        'x.md',
      ),
    ).toEqual([{ path: 'x.md', at: 9 }]);
  });

  it('reads whatever was stored, and drops what is not a path with a time', () => {
    expect(parseOpened(null)).toEqual([]);
    expect(parseOpened('not json')).toEqual([]);
    expect(parseOpened('{"a":1}')).toEqual([]);
    expect(
      parseOpened(JSON.stringify([{ path: 'a.md', at: 1 }, { path: 'b.md' }, { at: 2 }, 5, null, { path: 'a.md', at: 7 }, { path: 'c.md', at: 3 }])),
    ).toEqual([
      { path: 'c.md', at: 3 },
      { path: 'a.md', at: 1 },
    ]);
  });

  it('says when it was opened', () => {
    const now = Date.UTC(2026, 11, 12, 12, 0, 0);
    const min = 60_000;
    expect(openedAgo(now, now)).toBe('just now');
    expect(openedAgo(now - 12 * min, now)).toBe('12 min ago');
    expect(openedAgo(now - 12 * min, now, true)).toBe('12m');
    expect(openedAgo(now - 3 * 60 * min, now)).toBe('3 h ago');
    expect(openedAgo(now - 3 * 60 * min, now, true)).toBe('3h');
    expect(openedAgo(now - 24 * 60 * min, now)).toBe('yesterday');
    expect(openedAgo(now - 24 * 60 * min, now, true)).toBe('1d');
    expect(openedAgo(now - 5 * 24 * 60 * min, now)).toBe('5 days ago');
    expect(openedAgo(now - 60 * 24 * 60 * min, now)).toBe('2026-10-13');
    expect(openedAgo(now + 5 * min, now)).toBe('just now'); // a clock that moved back
  });
});
