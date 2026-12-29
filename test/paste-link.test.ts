import { describe, expect, it } from 'vitest';
import { pasteLink } from '../src/paste-link';

const at = (doc: string, word: string): [number, number] => [doc.indexOf(word), doc.indexOf(word) + word.length];

describe('pasteLink', () => {
  it('makes the selected words a link', () => {
    const doc = 'See the pricing page today.';
    const [a, b] = at(doc, 'pricing page');
    expect(pasteLink(doc, a, b, 'https://example.com/pricing')).toBe('[pricing page](https://example.com/pricing)');
  });
  it('ignores spaces around the address, and keeps spaces at the ends of the selection outside the link', () => {
    const doc = 'a b c';
    expect(pasteLink(doc, 1, 4, '  http://x.io/a\n')).toBe(' [b](http://x.io/a) ');
  });
  it('does nothing when nothing is selected or the selection is only spaces', () => {
    expect(pasteLink('a  b', 1, 1, 'https://x.io')).toBeUndefined();
    expect(pasteLink('a  b', 1, 3, 'https://x.io')).toBeUndefined();
  });
  it('does nothing when the clipboard is not a single web address', () => {
    expect(pasteLink('word', 0, 4, 'not a link')).toBeUndefined();
    expect(pasteLink('word', 0, 4, 'https://x.io and more')).toBeUndefined();
    expect(pasteLink('word', 0, 4, 'https://x.io\nhttps://y.io')).toBeUndefined();
    expect(pasteLink('word', 0, 4, 'ftp://x.io')).toBeUndefined();
  });
  it('does nothing over a multi-line selection or one that already has brackets', () => {
    expect(pasteLink('one\ntwo', 0, 7, 'https://x.io')).toBeUndefined();
    expect(pasteLink('see [a](b) now', 4, 10, 'https://x.io')).toBeUndefined();
  });
  it('keeps text as text in front matter and in code blocks', () => {
    const doc = '---\ntitle: Name\n---\n```\ncode word\n```\nplain word\n';
    const fm = at(doc, 'Name');
    expect(pasteLink(doc, fm[0], fm[1], 'https://x.io')).toBeUndefined();
    const code = at(doc, 'code word');
    expect(pasteLink(doc, code[0], code[1], 'https://x.io')).toBeUndefined();
    const plain = at(doc, 'plain word');
    expect(pasteLink(doc, plain[0], plain[1], 'https://x.io')).toBe('[plain word](https://x.io)');
  });
  it('accepts an address with balanced brackets, and refuses one that would break the link', () => {
    expect(pasteLink('x', 0, 1, 'https://en.wikipedia.org/wiki/Foo_(bar)')).toBe('[x](https://en.wikipedia.org/wiki/Foo_(bar))');
    expect(pasteLink('x', 0, 1, 'https://x.io/a)b')).toBeUndefined();
    expect(pasteLink('x', 0, 1, 'https://x.io/a[1]')).toBeUndefined();
  });
});
