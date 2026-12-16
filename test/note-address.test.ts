import { describe, expect, it } from 'vitest';
import { noteHash, parseNoteHash } from '../src/note-address';

describe('the address of a note', () => {
  it('names a note by its path and reads it back, whatever characters the path holds', () => {
    for (const p of ['a.md', 'projects/Website relaunch/Plan.md', 'notes/What #1? 100% café.md', 'a b/c&d/é.md']) {
      expect(parseNoteHash(noteHash(p))).toBe(p);
    }
    expect(noteHash('projects/Plan b.md')).toBe('#/note/projects/Plan%20b.md');
    expect(noteHash('x/#1.md')).toBe('#/note/x/%231.md');
  });

  it('ignores any address that is not a note, and refuses a path that climbs out of the folder', () => {
    for (const h of [
      '',
      '#',
      '#/',
      '#/note/',
      '#/people/dana',
      '#note/a.md',
      '#/note//a.md',
      '#/note/../a.md',
      '#/note/a/./b.md',
      '#/note/%E0%A4%A.md',
      '#/note/a%5Cb.md',
      '#/note/%2E%2E/a.md',
    ])
      expect(parseNoteHash(h), h).toBeUndefined();
  });
});
