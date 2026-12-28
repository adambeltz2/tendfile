import { describe, expect, it } from 'vitest';
import { excerpt, linkSpan } from '../src/link-preview';

describe('excerpt', () => {
  it('leaves out the front matter and the leading blank lines, and keeps the lines as written', () => {
    const r = excerpt('---\ntitle: T\ntags: [a]\n---\n\n\nFirst **line**\n- [ ] a task\nLast\n');
    expect(r).toEqual({ text: 'First **line**\n- [ ] a task\nLast', more: false });
  });

  it('does not repeat a first heading that is the title', () => {
    expect(excerpt('# Pricing\n\nBody text\n', 'Pricing').text).toBe('Body text');
    expect(excerpt('# Something else\nBody\n', 'Pricing').text).toBe('# Something else\nBody');
  });

  it('stops at 8 lines and says there is more', () => {
    const r = excerpt(Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n'));
    expect(r.text.split('\n')).toHaveLength(8);
    expect(r.more).toBe(true);
    expect(excerpt('a\nb\n').more).toBe(false);
  });

  it('cuts a very long note at 600 characters with an ellipsis, and collapses runs of blank lines', () => {
    const long = excerpt('x'.repeat(900));
    expect(long.text.length).toBeLessThanOrEqual(601);
    expect(long.text.endsWith('…')).toBe(true);
    expect(long.more).toBe(true);
    expect(excerpt('one\n\n\n\ntwo\n').text).toBe('one\n\ntwo');
  });

  it('copes with Windows line endings, a byte order mark, and an empty or front-matter-only note', () => {
    expect(excerpt('\ufeff---\r\ntitle: T\r\n---\r\nhello\r\nthere\r\n').text).toBe('hello\nthere');
    expect(excerpt('')).toEqual({ text: '', more: false });
    expect(excerpt('---\ntitle: T\n---\n')).toEqual({ text: '', more: false });
  });
});

describe('linkSpan', () => {
  it('finds the whole wiki or markdown link around a column', () => {
    const l = 'see [[Pricing|the price]] and [list](notes/list.md) ok';
    expect(linkSpan(l, 8)).toEqual({ from: 4, to: 25 });
    expect(linkSpan(l, 40)).toEqual({ from: 30, to: 51 });
    expect(linkSpan(l, 1)).toBeUndefined();
    expect(linkSpan('![img](a.png)', 4)).toBeUndefined();
  });
});
