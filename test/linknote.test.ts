import { describe, expect, it } from 'vitest';
import { linkAt, newNoteForLink, trimUrl } from '../src/linknote';

describe('links in the editor', () => {
  it('finds the link under the cursor', () => {
    const line = 'See [[Local Model Setup|the setup]] and [spec](notes/spec.md#top) or [web](https://x.com).';
    expect(linkAt(line, 10)).toEqual({ kind: 'wiki', target: 'Local Model Setup' });
    expect(linkAt('[[Plan#Goals]]', 3)).toEqual({ kind: 'wiki', target: 'Plan', heading: 'Goals' });
    expect(linkAt(line, line.indexOf('[spec') + 2)).toEqual({ kind: 'md', target: 'notes/spec.md', heading: 'top' });
    expect(linkAt(line, line.indexOf('[web') + 2)).toEqual({ kind: 'url', target: 'https://x.com' }); // a web address opens in a new tab
    expect(linkAt(line, 0)).toBeUndefined();
  });
  it('makes a missing note beside the one that links to it', () => {
    const a = newNoteForLink('projects/x/index.md', { kind: 'wiki', target: 'New Idea' }, '2026-11-22');
    expect(a.path).toBe('projects/x/New Idea.md');
    expect(a.content).toBe('---\ntitle: New Idea\ncreated: 2026-11-22\n---\n\n');
    expect(newNoteForLink('a.md', { kind: 'wiki', target: 'people/Sam' }, 'd').path).toBe('people/Sam.md');
    expect(newNoteForLink('notes/a.md', { kind: 'md', target: '../b.md' }, 'd').path).toBe('b.md');
  });
});

describe('web addresses', () => {
  it('finds a bare address, an [text](address) and an <address> under the cursor, and not the full stop after it', () => {
    const line = 'See https://example.com/a. Then [docs](https://docs.test/z) and <https://x.test/y>.';
    expect(linkAt(line, 10)).toEqual({ kind: 'url', target: 'https://example.com/a' });
    expect(linkAt(line, 'See https://example.com/a'.length)).toBeUndefined(); // on the full stop, not the address
    expect(linkAt(line, line.indexOf('docs') + 1)).toEqual({ kind: 'url', target: 'https://docs.test/z' });
    expect(linkAt(line, line.indexOf('x.test') + 1)).toEqual({ kind: 'url', target: 'https://x.test/y' });
    expect(linkAt(line, 1)).toBeUndefined();
    expect(linkAt('click at the end https://a.test', 'click at the end https://a.test'.length)).toBeUndefined(); // end of the line is for the cursor
  });
});

describe('trimUrl and brackets', () => {
  it('keeps a closing bracket that closes one inside the address', () => {
    expect(trimUrl('https://en.wikipedia.org/wiki/Foo_(bar)')).toBe('https://en.wikipedia.org/wiki/Foo_(bar)');
    expect(trimUrl('https://en.wikipedia.org/wiki/Foo_(bar).')).toBe('https://en.wikipedia.org/wiki/Foo_(bar)');
    expect(trimUrl('https://en.wikipedia.org/wiki/Foo_(bar)),')).toBe('https://en.wikipedia.org/wiki/Foo_(bar)');
    expect(trimUrl('https://x.com/a_(b)_(c)')).toBe('https://x.com/a_(b)_(c)');
  });

  it('drops a bracket and punctuation that belong to the sentence', () => {
    expect(trimUrl('https://x.com/a)')).toBe('https://x.com/a');
    expect(trimUrl('https://x.com/a).')).toBe('https://x.com/a');
    expect(trimUrl('https://x.com/a,')).toBe('https://x.com/a');
    expect(trimUrl('https://x.com/a?!')).toBe('https://x.com/a');
    expect(trimUrl('https://x.com/a')).toBe('https://x.com/a');
  });

  it('a bare address with brackets is one link in the editor, and is whole when clicked', () => {
    const line = 'Read https://en.wikipedia.org/wiki/Foo_(bar) now, or (https://x.com/page) later.';
    expect(linkAt(line, line.indexOf('Foo') + 1)).toEqual({ kind: 'url', target: 'https://en.wikipedia.org/wiki/Foo_(bar)' });
    expect(linkAt(line, line.indexOf('x.com') + 1)).toEqual({ kind: 'url', target: 'https://x.com/page' });
    // The closing bracket of the sentence is not part of the second link.
    expect(linkAt(line, line.indexOf('page)') + 4)).toBeUndefined();
  });
});
