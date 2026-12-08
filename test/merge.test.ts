import { describe, expect, it } from 'vitest';
import { merge3 } from '../src/merge';

const base = ['# Plan', '', '- [ ] one', '- [ ] two', '- [ ] three', '', 'Notes here', 'More notes', 'End'].join('\n');

describe('merge3', () => {
  it('takes the other side when only one side changed', () => {
    expect(merge3(base, base, 'x')).toBe('x');
    expect(merge3(base, 'y', base)).toBe('y');
    expect(merge3(base, 'same', 'same')).toBe('same');
  });

  it('combines edits to different parts of the note, leaving every other byte alone', () => {
    const ours = base.replace('Notes here', 'Notes here, typed in this tab');
    const theirs = base.replace('- [ ] one', '- [x] one');
    expect(merge3(base, ours, theirs)).toBe(base.replace('Notes here', 'Notes here, typed in this tab').replace('- [ ] one', '- [x] one'));
  });

  it('combines an insertion at the top with an edit at the bottom', () => {
    const ours = 'Added line\n' + base;
    const theirs = base.replace('End', 'The end');
    expect(merge3(base, ours, theirs)).toBe('Added line\n' + base.replace('End', 'The end'));
  });

  it('combines two insertions in different places and a deletion elsewhere', () => {
    const ours = base.replace('- [ ] two', '- [ ] two\n- [ ] two and a half');
    const theirs = base.replace('More notes\n', '').replace('End', 'End\nAppended');
    expect(merge3(base, ours, theirs)).toBe(ours.replace('More notes\n', '').replace('End', 'End\nAppended'));
  });

  it('keeps Windows line endings on the lines it does not touch', () => {
    const crlf = base.replace(/\n/g, '\r\n');
    const ours = crlf.replace('Notes here', 'Notes here!');
    const theirs = crlf.replace('End', 'The end');
    expect(merge3(crlf, ours, theirs)).toBe(crlf.replace('Notes here', 'Notes here!').replace('End', 'The end'));
  });

  it('gives up when both sides changed the same line differently', () => {
    expect(merge3(base, base.replace('three', 'THREE'), base.replace('three', 'tres'))).toBeNull();
  });

  it('gives up when the changes are on lines right next to each other', () => {
    expect(merge3(base, base.replace('two', 'TWO'), base.replace('three', 'THREE'))).toBeNull();
  });

  it('gives up when both sides insert at the same spot differently', () => {
    expect(merge3(base, base.replace('Notes here', 'A\nNotes here'), base.replace('Notes here', 'B\nNotes here'))).toBeNull();
  });

  it('accepts the same change made on both sides, and merges it with another', () => {
    const both = base.replace('three', 'THREE');
    expect(merge3(base, both.replace('End', 'The end'), both)).toBe(both.replace('End', 'The end'));
  });

  it('gives up rather than compare enormous differing notes', () => {
    const big = (p: string): string => Array.from({ length: 3000 }, (_, i) => `${p}${i}`).join('\n');
    expect(merge3(big('a'), big('b'), big('c'))).toBeNull();
  });
});
