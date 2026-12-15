import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { phraseDate } from '../src/natural-date';
import { fold, parseQuery, search } from '../src/query';
import { highlight } from '../web/util';

const TODAY = '2026-11-24';

async function vault(files: Record<string, string>): Promise<VaultIndex> {
  const i = new VaultIndex(new MemoryStorage(files));
  await i.scan();
  return i;
}
const paths = (i: VaultIndex, q: string, limit?: number): string[] => search(i, q, TODAY, limit).map((h) => `${h.kind}:${h.path}`);

describe('fold: what searches compare', () => {
  it('ignores case and accents, and reads - . _ / as the same', () => {
    expect(fold('Café 2026-12-11_x/y.z')).toBe('cafe 2026 12 11 x y z');
    expect(fold('Señor ÀÉÎÕÜ')).toBe('senor aeiou');
  });
  it('keeps every position: one character in, one out, so a match in the folded text is a match in the original', () => {
    const s = 'Réunion 2026.12.11 - Herff Jones';
    expect(fold(s)).toHaveLength(s.length);
    expect(highlight(s, ['2026-12-11'])).toBe('Réunion <mark>2026.12.11</mark> - Herff Jones');
    expect(highlight('Café notes', ['cafe'])).toBe('<mark>Café</mark> notes');
  });
});

describe('finding what you meant, however it was typed', () => {
  it('a date with dashes finds one written with dots, and the other way round', async () => {
    const i = await vault({
      'a.md': '# 2026.12.11 - Herff Jones Daily PMO\nBody\n',
      'b.md': '# Other\nOn 2026-12-09 we met.\n',
    });
    expect(paths(i, '2026-12-11')).toEqual(['note:a.md']);
    expect(paths(i, '2026.12.09')).toEqual(['note:b.md']);
    expect(paths(i, '"2026 12 11"')).toEqual(['note:a.md']);
  });
  it('accents do not matter either way', async () => {
    const i = await vault({ 'cafe.md': '# Café notes\n', 'plain.md': '# Cafe plan\n' });
    expect(paths(i, 'cafe').sort()).toEqual(['note:cafe.md', 'note:plain.md']);
    expect(paths(i, 'Café').sort()).toEqual(['note:cafe.md', 'note:plain.md']);
  });
  it('an id with a dash finds it with a space, and the other way round', async () => {
    const i = await vault({ 'a.md': '# Ticket\nSee TMD-969 and TMD 970.\n' });
    expect(paths(i, 'TMD 969')).toEqual(['note:a.md']);
    expect(paths(i, 'tmd-970')).toEqual(['note:a.md']);
  });
  it('a folder path finds the notes in it, and people with a dash in their name are found with it', async () => {
    const i = await vault({ 'projects/transformhj/x.md': '# X\nWith @adam-beltz\n' });
    expect(paths(i, 'projects/transformhj')).toEqual(['note:projects/transformhj/x.md']);
    expect(paths(i, '@adam-beltz')).toEqual(['note:projects/transformhj/x.md']);
  });
  it('the snippet is the line that matched, even when it matched through a different spelling', async () => {
    const i = await vault({ 'b.md': '# Other\nFirst line.\nOn 2026-12-09 we met at the café.\nLast line.\n', 'c.md': '# Dated 2026.12.09\nNothing else.\n' });
    const hits = search(i, '2026.12.09 cafe', TODAY);
    expect(hits.map((h) => h.snippet)).toEqual(['On 2026-12-09 we met at the café.']);
    // A heading is part of the text, so it can be the line that matched.
    expect(search(i, 'dated', TODAY).map((h) => h.snippet)).toEqual(['# Dated 2026.12.09']);
  });
  it('a word that is only separators looks for nothing and finds nothing, rather than everything', async () => {
    const i = await vault({ 'a.md': '# A\nx - y\n' });
    expect(paths(i, '-')).toEqual([]);
    expect(paths(i, '(')).toEqual([]); // a character that is not there is still just not found
  });
});

describe('best match first', () => {
  const at = (n: number): { mtime: number; size: number } => ({ mtime: n, size: 1 });
  async function ranked(): Promise<VaultIndex> {
    const { parseNote } = await import('../src/parse');
    const mk = (path: string, text: string, mtime: number) => parseNote(path, text, { ...at(mtime) });
    const notes = [
      mk('mention-old.md', '# Weekly sync\nDaily PMO is mentioned once here.\n', 1000),
      mk('contains.md', '# The Daily PMO notes\nBody\n', 2000),
      mk('mention-new.md', '# Other sync\nDaily PMO is mentioned here too.\n', 5000),
      mk('starts.md', '# Daily PMO notes and more\nBody\n', 3000),
      mk('exact.md', '# Daily PMO\nBody\n', 100),
      mk('tag.md', '---\ntags: [daily-pmo]\n---\n# Tagged\n', 4000),
    ];
    const map = new Map(notes.map((n) => [n.path, n]));
    return { notes: map, tasks: () => [] } as unknown as VaultIndex;
  }
  it('the note named exactly that is first, then titles that start with it, then titles that contain it, then the rest', async () => {
    const hits = search(await ranked(), 'daily pmo', TODAY).map((h) => h.path);
    expect(hits.slice(0, 3)).toEqual(['exact.md', 'starts.md', 'contains.md']);
  });
  it('among notes that only mention it, the one changed most recently comes first', async () => {
    const hits = search(await ranked(), 'daily pmo', TODAY).map((h) => h.path);
    expect(hits.indexOf('mention-new.md')).toBeLessThan(hits.indexOf('mention-old.md'));
  });
  it('asking about when still puts the newest first, whatever the words', async () => {
    const hits = search(await ranked(), 'modified:2000-01-01 daily', TODAY);
    expect(hits).toEqual([]); // modified: with one date means that day exactly, and nothing was changed then
    const times = search(await ranked(), 'modified:<2100-01-01 daily pmo', TODAY).map((h) => h.mtime ?? 0);
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });
  it('a box that shows only the first few still gets them in the order they are found, without looking at the rest', async () => {
    const idx = await ranked();
    expect(search(idx, 'daily pmo', TODAY, 1).map((h) => h.path)).toEqual(['mention-old.md']); // first found, not best
    expect(search(idx, 'daily pmo', TODAY)[0]?.path).toBe('exact.md');
  });
  it('a task with the words in its title comes before a note that only mentions them, and open before finished', async () => {
    const i = await vault({
      'plan.md': '# Plan\nNothing about invoices except this line: invoices.\n- [ ] Send invoices\n- [x] Archive invoices\n',
      'other.md': '# Other\nInvoices mentioned in passing.\n',
    });
    const hits = search(i, 'invoices', TODAY).map((h) => `${h.kind}:${h.path}:${h.title}`);
    expect(hits.slice(0, 2)).toEqual(['task:plan.md:Send invoices', 'task:plan.md:Archive invoices']);
  });
});

describe('due: understands the words quick add does', () => {
  const FILES = {
    'a.md': [
      '- [ ] Late one due:2026-11-20',
      '- [ ] Today one due:2026-11-24',
      '- [ ] Tomorrow one due:2026-11-25',
      `- [ ] Friday one due:${phraseDate(['friday'], TODAY)}`,
      '- [ ] Far one due:2027-03-01',
      '- [ ] No date',
      '',
    ].join('\n'),
  };
  const titles = async (q: string): Promise<string[]> => search(await vault(FILES), q, TODAY).map((h) => h.title);
  it('due:today, due:tomorrow, due:yesterday and due:friday', async () => {
    expect(await titles('due:today')).toEqual(['Today one']);
    expect(await titles('due:tomorrow')).toEqual(['Tomorrow one']);
    expect(await titles('due:yesterday')).toEqual([]);
    expect(await titles('due:friday')).toEqual(['Friday one']);
    expect(await titles('due:2026-11-24')).toEqual(['Today one']);
  });
  it('before and after work with the words too', async () => {
    expect(await titles('due:<today')).toEqual(['Late one']);
    expect(await titles('due:>tomorrow')).toContain('Far one');
    expect(await titles('due:>tomorrow')).not.toContain('Tomorrow one');
  });
  it('a date that cannot be read matches nothing (before it, too: never everything) and is named', async () => {
    expect(await titles('due:blah')).toEqual([]);
    expect(await titles('due:<blah')).toEqual([]);
    expect(parseQuery('due:blah #x', TODAY).unreadable).toEqual(['due:blah']);
    expect(parseQuery('due:<soonish', TODAY).unreadable).toEqual(['due:<soonish']);
    expect(parseQuery('modified:lately', TODAY).unreadable).toEqual(['modified:lately']);
    expect(parseQuery('due:tomorrow modified:week', TODAY).unreadable).toEqual([]);
    expect(parseQuery('due:', TODAY).unreadable).toEqual([]); // still being typed
  });
});
