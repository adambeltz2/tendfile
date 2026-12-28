import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { makeJournalWithRollover, openBlocks, planRollover, previousJournal } from '../src/rollover';
import { ConflictError } from '../src/storage';
import { BUILT_IN } from '../src/templates';

const JOURNAL = BUILT_IN.find((t) => t.name === 'Daily journal')!;
const YDAY =
  '---\ntitle: 2026-12-27\ntype: journal\ndate: 2026-12-27\n---\n\n## Tasks\n- [ ] Call Dana due:2026-12-30\n- [x] Done thing\n- [ ] Write spec\n  - note under it\n  - [ ] sub task\n\n## Notes\nbody\n';

const setup = async (files: Record<string, string>) => {
  const storage = new MemoryStorage(files);
  const index = new VaultIndex(storage);
  await index.scan();
  return { storage, index };
};

describe('openBlocks', () => {
  it('finds open checkbox lines with what hangs under them, and nothing else', () => {
    const b = openBlocks(YDAY);
    expect(b.map((x) => x.lines)).toEqual([['- [ ] Call Dana due:2026-12-30'], ['- [ ] Write spec', '  - note under it', '  - [ ] sub task']]);
  });

  it('skips done tasks, empty checkboxes, front matter and code blocks', () => {
    const t = '---\ntags: [- [ ] no]\n---\n- [x] done\n- [ ] \n```\n- [ ] in code\n```\n~~~\n- [ ] in tilde code\n~~~\n* [ ] star\n1. [ ] numbered\n';
    expect(openBlocks(t).map((x) => x.lines)).toEqual([['* [ ] star'], ['1. [ ] numbered']]);
  });

  it('an open sub-task under a done task is a block of its own, taken out to the left edge', () => {
    const t = '- [x] parent\n  - [ ] child\n    detail\n- [ ] next\n';
    expect(openBlocks(t).map((x) => x.lines)).toEqual([['- [ ] child', '  detail'], ['- [ ] next']]);
  });

  it('a blank line ends a block, and Windows line endings read the same', () => {
    expect(openBlocks('- [ ] a\n  more\n\n  after blank\n').map((x) => x.lines)).toEqual([['- [ ] a', '  more']]);
    expect(openBlocks('- [ ] a\r\n- [ ] b\r\n').map((x) => x.lines)).toEqual([['- [ ] a'], ['- [ ] b']]);
  });
});

describe('previousJournal and planRollover', () => {
  it('is the latest journal before the day, even after a gap, and never the day itself or a later one', async () => {
    const { storage, index } = await setup({
      'journal/2026-12-20.md': '---\ntype: journal\ndate: 2026-12-20\n---\n- [ ] old\n',
      'journal/2026-12-24.md': '---\ntype: journal\ndate: 2026-12-24\n---\n- [ ] gap\n',
      'journal/2026-12-30.md': '---\ntype: journal\ndate: 2026-12-30\n---\n- [ ] later\n',
    });
    expect(previousJournal(index, '2026-12-28')?.date).toBe('2026-12-24');
    expect(previousJournal(index, '2026-12-20')).toBeUndefined();
    expect((await planRollover(storage, index, '2026-12-28'))?.blocks.map((b) => b.lines[0])).toEqual(['- [ ] gap']);
  });

  it('offers nothing when the earlier journal has no open tasks, or there is none', async () => {
    const a = await setup({ 'journal/2026-12-27.md': '---\ntype: journal\ndate: 2026-12-27\n---\n- [x] all done\n' });
    expect(await planRollover(a.storage, a.index, '2026-12-28')).toBeUndefined();
    const b = await setup({ 'x.md': 'x' });
    expect(await planRollover(b.storage, b.index, '2026-12-28')).toBeUndefined();
  });
});

describe('makeJournalWithRollover', () => {
  it('copy: the new journal gets the lines in its Tasks section and yesterday is byte-identical', async () => {
    const { storage, index } = await setup({ 'journal/2026-12-27.md': YDAY, 'other.md': 'same\r\n' });
    const plan = (await planRollover(storage, index, '2026-12-28'))!;
    const r = await makeJournalWithRollover(storage, index, JOURNAL, '2026-12-28', plan.from.path, plan.blocks, 'copy');
    expect(r.path).toBe('journal/2026-12-28.md');
    expect(r.removed).toEqual([]);
    const made = await storage.read(r.path);
    expect(made).toContain('## Tasks\n- [ ] Call Dana due:2026-12-30\n- [ ] Write spec\n  - note under it\n  - [ ] sub task\n');
    expect(made).toContain('## Notes');
    expect(made).not.toContain('- [ ] \n'); // the template's empty checkbox was filled, not left beside them
    expect(await storage.read('journal/2026-12-27.md')).toBe(YDAY);
    expect(await storage.read('other.md')).toBe('same\r\n');
  });

  it('move: the lines leave yesterday and nothing else in it changes', async () => {
    const { storage, index } = await setup({ 'journal/2026-12-27.md': YDAY });
    const plan = (await planRollover(storage, index, '2026-12-28'))!;
    const r = await makeJournalWithRollover(storage, index, JOURNAL, '2026-12-28', plan.from.path, plan.blocks, 'move');
    expect(r.removed.map((x) => x.text)).toEqual(['- [ ] Call Dana due:2026-12-30', '- [ ] Write spec']);
    expect(r.left).toBe(0);
    expect(await storage.read('journal/2026-12-27.md')).toBe(
      '---\ntitle: 2026-12-27\ntype: journal\ndate: 2026-12-27\n---\n\n## Tasks\n- [x] Done thing\n\n## Notes\nbody\n',
    );
    expect(index.tasks().filter((t) => t.title === 'Call Dana').length).toBe(1); // one open copy, in today's journal
  });

  it('only the chosen blocks come along', async () => {
    const { storage, index } = await setup({ 'journal/2026-12-27.md': YDAY });
    const plan = (await planRollover(storage, index, '2026-12-28'))!;
    const r = await makeJournalWithRollover(storage, index, JOURNAL, '2026-12-28', plan.from.path, [plan.blocks[1]!], 'move');
    expect(await storage.read(r.path)).toContain('- [ ] Write spec');
    expect(await storage.read(r.path)).not.toContain('Call Dana');
    expect(await storage.read('journal/2026-12-27.md')).toContain('- [ ] Call Dana');
  });

  it('move leaves a line alone when it was edited since it was shown, and says so', async () => {
    const { storage, index } = await setup({ 'journal/2026-12-27.md': YDAY });
    const plan = (await planRollover(storage, index, '2026-12-28'))!;
    const edited = YDAY.replace('Call Dana due', 'Call Dana now due');
    await storage.write('journal/2026-12-27.md', edited, (await storage.stat('journal/2026-12-27.md')).mtime);
    const r = await makeJournalWithRollover(storage, index, JOURNAL, '2026-12-28', plan.from.path, plan.blocks, 'move');
    expect(r.left).toBe(1);
    expect(r.removed.map((x) => x.text)).toEqual(['- [ ] Write spec']);
    expect(await storage.read('journal/2026-12-27.md')).toContain('- [ ] Call Dana now due');
  });

  it('two identical lines are two blocks: each move takes out one', async () => {
    const t = '---\ntype: journal\ndate: 2026-12-27\n---\n- [ ] same\n- [ ] same\n- [ ] other\n';
    const { storage, index } = await setup({ 'journal/2026-12-27.md': t });
    const plan = (await planRollover(storage, index, '2026-12-28'))!;
    const r = await makeJournalWithRollover(storage, index, JOURNAL, '2026-12-28', plan.from.path, [plan.blocks[0]!], 'move');
    expect(await storage.read('journal/2026-12-27.md')).toBe('---\ntype: journal\ndate: 2026-12-27\n---\n- [ ] same\n- [ ] other\n');
    expect(r.removed).toHaveLength(1);
  });

  it('keeps Windows line endings in yesterday', async () => {
    const t = '---\r\ntype: journal\r\ndate: 2026-12-27\r\n---\r\n- [ ] a\r\n- [x] b\r\n';
    const { storage, index } = await setup({ 'journal/2026-12-27.md': t });
    const plan = (await planRollover(storage, index, '2026-12-28'))!;
    await makeJournalWithRollover(storage, index, JOURNAL, '2026-12-28', plan.from.path, plan.blocks, 'move');
    expect(await storage.read('journal/2026-12-27.md')).toBe('---\r\ntype: journal\r\ndate: 2026-12-27\r\n---\r\n- [x] b\r\n');
  });

  it('keeps every line ending as it was, even in a file that mixes them', async () => {
    const t = '---\ntype: journal\ndate: 2026-12-27\n---\r\n- [ ] a\r\n- [x] b\n- [ ] c\n\r\nend';
    const { storage, index } = await setup({ 'journal/2026-12-27.md': t });
    const plan = (await planRollover(storage, index, '2026-12-28'))!;
    await makeJournalWithRollover(storage, index, JOURNAL, '2026-12-28', plan.from.path, plan.blocks, 'move');
    expect(await storage.read('journal/2026-12-27.md')).toBe('---\ntype: journal\ndate: 2026-12-27\n---\r\n- [x] b\n\r\nend');
  });

  it('if yesterday cannot be written, the lines are already safe in the new journal and still in the old one', async () => {
    const { storage, index } = await setup({ 'journal/2026-12-27.md': YDAY });
    const plan = (await planRollover(storage, index, '2026-12-28'))!;
    const real = storage.write.bind(storage);
    storage.write = async (p, c, m) => (p === 'journal/2026-12-27.md' ? real(p, c, m - 1000) : real(p, c, m));
    await expect(makeJournalWithRollover(storage, index, JOURNAL, '2026-12-28', plan.from.path, plan.blocks, 'move')).rejects.toBeInstanceOf(ConflictError);
    expect(await storage.read('journal/2026-12-28.md')).toContain('- [ ] Call Dana');
    expect(await storage.read('journal/2026-12-27.md')).toBe(YDAY);
  });
});
