import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { createShare, parseShare, shareNote, shareTitle } from '../src/share';

describe('parseShare', () => {
  it('reads title, text and address from the share address', () => {
    expect(parseShare('?title=A%20page&text=Worth%20reading&url=https%3A%2F%2Fx.com%2Fa')).toEqual({
      title: 'A page',
      text: 'Worth reading',
      url: 'https://x.com/a',
    });
  });

  it('takes an address out of the text when there is no address of its own (Android)', () => {
    expect(parseShare('?title=Foo&text=Great%20article%20https%3A%2F%2Fx.com%2Fa_(b).')).toEqual({
      title: 'Foo',
      text: 'Great article',
      url: 'https://x.com/a_(b)',
    });
    expect(parseShare('?text=https%3A%2F%2Fx.com%2Fa')).toEqual({ title: '', text: '', url: 'https://x.com/a' });
  });

  it('keeps an address that is not a web address with the text, and caps a very long share', () => {
    expect(parseShare('?text=Hi&url=geo%3A1%2C2')).toEqual({ title: '', text: 'Hi\n\ngeo:1,2', url: '' });
    expect(parseShare(`?text=${'a'.repeat(50000)}`)?.text.length).toBe(20000);
  });

  it('is nothing when nothing was shared, so an ordinary page load is not a share', () => {
    expect(parseShare('')).toBeUndefined();
    expect(parseShare('?go=quick')).toBeUndefined();
    expect(parseShare('?title=&text=%20&url=')).toBeUndefined();
  });
});

describe('the note a share makes', () => {
  const at = (s: Parameters<typeof shareNote>[0]) => shareNote(s, '2026-12-28', '09-12');

  it('titles it from the title, the first line of the text, the site, or the time', () => {
    expect(shareTitle({ title: 'T', text: 'x', url: '' }, 'd', 't')).toBe('T');
    expect(shareTitle({ title: '', text: '# First line\nmore', url: '' }, 'd', 't')).toBe('First line');
    expect(shareTitle({ title: '', text: '', url: 'https://www.example.com/a' }, 'd', 't')).toBe('example.com');
    expect(shareTitle({ title: '', text: '', url: '' }, '2026-12-28', '09-12')).toBe('Shared 2026-12-28 09-12');
  });

  it('leaves type empty so it waits in the Inbox, and puts the text and address in the body byte for byte', () => {
    const r = at({ title: 'Say "hi"', text: 'Line one\n{{date}} stays as typed', url: 'https://x.com/a' });
    expect(r.path).toBe('inbox/Say -hi-.md');
    expect(r.content).toBe(
      '---\ntitle: "Say \\"hi\\""\ntype:\ncreated: 2026-12-28\nproject:\ntags: []\npeople: []\n---\n\nLine one\n{{date}} stays as typed\n\nhttps://x.com/a\n',
    );
  });

  it('a share with only an address still makes a note', () => {
    expect(at({ title: '', text: '', url: 'https://x.com/a' }).content.endsWith('---\n\nhttps://x.com/a\n')).toBe(true);
  });
});

describe('createShare', () => {
  const FILES = { 'inbox/Idea.md': 'I was here first\r\n', 'a/b.md': '---\ntype: note\n---\nkeep\n' };
  const setup = async () => {
    const storage = new MemoryStorage(FILES);
    const index = new VaultIndex(storage);
    await index.scan();
    return { storage, index };
  };

  it('writes one untended note and leaves every other file byte-identical', async () => {
    const { storage, index } = await setup();
    const r = await createShare(storage, index, { title: 'Read later', text: 'Notes', url: 'https://x.com/a' }, '2026-12-28', '09-12');
    expect(r.path).toBe('inbox/Read later.md');
    expect(await storage.read(r.path)).toBe(r.content);
    expect(await storage.read('inbox/Idea.md')).toBe('I was here first\r\n');
    expect(await storage.read('a/b.md')).toBe('---\ntype: note\n---\nkeep\n');
    expect((await storage.list()).map((f) => f.path).sort()).toEqual(['a/b.md', 'inbox/Idea.md', 'inbox/Read later.md']);
    expect(index.notes.get(r.path)?.type).toBeFalsy(); // untended: it is in the Inbox
    expect(index.notes.get(r.path)?.title).toBe('Read later');
  });

  it('never overwrites: a taken name gets a number in the file name and the title', async () => {
    const { storage, index } = await setup();
    const r = await createShare(storage, index, { title: 'Idea', text: 'second', url: '' }, '2026-12-28', '09-12');
    expect(r.path).toBe('inbox/Idea 2.md');
    expect(index.notes.get('inbox/Idea 2.md')?.title).toBe('Idea 2');
    expect(await storage.read('inbox/Idea.md')).toBe('I was here first\r\n');
    const again = await createShare(storage, index, { title: 'Idea', text: 'third', url: '' }, '2026-12-28', '09-12');
    expect(again.path).toBe('inbox/Idea 3.md');
  });
});
