import { describe, expect, it } from 'vitest';
import { emptyTrail, moveTo, remapTrail, stopFrom, TRAIL_MAX, visit } from '../src/note-trail';

const all = () => true;
const go = (...paths: string[]) => paths.reduce((t, p) => visit(t, p), emptyTrail());

describe('the trail of notes you opened', () => {
  it('starts empty, with nowhere to step', () => {
    const t = emptyTrail();
    expect(stopFrom(t, -1, all)).toBeUndefined();
    expect(stopFrom(t, 1, all)).toBeUndefined();
  });

  it('steps back through the notes in order, and forward again', () => {
    let t = go('a.md', 'b.md', 'c.md');
    expect(t.paths[t.at]).toBe('c.md');
    expect(stopFrom(t, 1, all)).toBeUndefined();
    t = moveTo(t, stopFrom(t, -1, all) as number);
    expect(t.paths[t.at]).toBe('b.md');
    t = moveTo(t, stopFrom(t, -1, all) as number);
    expect(t.paths[t.at]).toBe('a.md');
    expect(stopFrom(t, -1, all)).toBeUndefined();
    t = moveTo(t, stopFrom(t, 1, all) as number);
    expect(t.paths[t.at]).toBe('b.md');
  });

  it('opening a note part way back drops what was ahead; the same note twice is one stop', () => {
    let t = go('a.md', 'b.md', 'c.md');
    t = moveTo(moveTo(t, 1), 0); // back to a
    t = visit(t, 'd.md');
    expect(t.paths).toEqual(['a.md', 'd.md']);
    expect(stopFrom(t, 1, all)).toBeUndefined();
    expect(visit(t, 'd.md')).toBe(t);
  });

  it('skips notes that are gone, and stops when none are left', () => {
    const t = moveTo(go('a.md', 'gone.md', 'c.md'), 2);
    expect(stopFrom(t, -1, (p) => p !== 'gone.md')).toBe(0);
    expect(stopFrom(t, -1, (p) => p === 'c.md')).toBeUndefined();
  });

  it('keeps the newest stops when it is full', () => {
    let t = emptyTrail();
    for (let i = 0; i < TRAIL_MAX + 5; i++) t = visit(t, `n${i}.md`);
    expect(t.paths).toHaveLength(TRAIL_MAX);
    expect(t.paths[t.at]).toBe(`n${TRAIL_MAX + 4}.md`);
    expect(t.paths[0]).toBe('n5.md');
  });

  it('follows a note or a folder that was renamed or moved', () => {
    const t = remapTrail(go('x.md', 'old/a.md', 'old/sub/b.md'), 'old', 'new');
    expect(t.paths).toEqual(['x.md', 'new/a.md', 'new/sub/b.md']);
    expect(remapTrail(t, 'x.md', 'y.md').paths[0]).toBe('y.md');
    expect(remapTrail(t, 'new/a', 'zzz').paths).toEqual(t.paths); // a prefix of a name is not a folder
  });
});
