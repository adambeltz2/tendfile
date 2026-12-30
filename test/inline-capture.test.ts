import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { addInlineTask, inlineTaskLine, insertTaskLine, journalForToday } from '../src/inline-capture';
import { MemoryStorage } from '../src/memory-storage';
import { parseQuickLine } from '../src/quickline';
import { ConflictError } from '../src/storage';
import { BUILT_IN } from '../src/templates';

const TODAY = '2026-12-28';
const JOURNAL = BUILT_IN.find((t) => t.name === 'Daily journal');

describe('inlineTaskLine', () => {
  it('keeps the typed words, people, tags, priority and date, and adds the day it was made', () => {
    const p = parseQuickLine('(A) Call Dana @dana #launch due:friday', TODAY);
    expect(inlineTaskLine(p, TODAY)).toBe(`- [ ] ${p.text} created:${TODAY}`);
    expect(inlineTaskLine(p, TODAY)).toBe('- [ ] (A) Call Dana @dana #launch due:2027-01-01 created:2026-12-28');
  });

  it('leaves out the +Project word and does not add a second created date', () => {
    expect(inlineTaskLine(parseQuickLine('Email Sam +Website', TODAY), TODAY)).toBe('- [ ] Email Sam created:2026-12-28');
    expect(inlineTaskLine({ text: 'Do it created:2026-12-01', title: 'Do it' }, TODAY)).toBe('- [ ] Do it created:2026-12-01');
  });

  it('refuses an empty task', () => {
    expect(() => inlineTaskLine({ text: '', title: '' }, TODAY)).toThrow();
  });
});

describe('insertTaskLine', () => {
  const L = '- [ ] New created:2026-12-28';

  it('goes at the end of a Tasks section, before the next heading, leaving every other line as it was', () => {
    const text = '---\ntype: journal\n---\n# Day\n\n## Tasks\n- [ ] One\n- [x] Two\n\n## Notes\nhello\n';
    const r = insertTaskLine(text, L);
    expect(r.content).toBe('---\ntype: journal\n---\n# Day\n\n## Tasks\n- [ ] One\n- [x] Two\n' + L + '\n\n## Notes\nhello\n');
    expect(r.line).toBe(9);
    expect(r.before).toBe('');
  });

  it("fills in the template's empty checkbox instead of leaving it beside the new line", () => {
    const text = '## Tasks\n- [ ] \n\n## Notes\n';
    const r = insertTaskLine(text, L);
    expect(r.content).toBe('## Tasks\n' + L + '\n\n## Notes\n');
    expect(r.before).toBe('- [ ] ');
    expect(r.line).toBe(2);
  });

  it("fills in an empty bullet left under Tasks (the journal template's), but never a bullet with text, or an empty one in another section", () => {
    expect(insertTaskLine('## Tasks\n- \n\n## Notes\n- \n', L).content).toBe('## Tasks\n' + L + '\n\n## Notes\n- \n');
    expect(insertTaskLine('## Tasks\n-\n', L).content).toBe('## Tasks\n' + L + '\n');
    expect(insertTaskLine('## Tasks\n- keep me\n', L).content).toBe('## Tasks\n- keep me\n' + L + '\n');
    expect(insertTaskLine('## Tasks\n- [ ] one\n\n## Notes\n- \n', L).content).toBe('## Tasks\n- [ ] one\n' + L + '\n\n## Notes\n- \n');
  });

  it('a Tasks heading inside a code fence or the front matter does not count', () => {
    const text = '---\nnote: "## Tasks"\n---\n```\n## Tasks\n```\nbody\n';
    expect(insertTaskLine(text, L).content).toBe(text + '\n' + L + '\n');
  });

  it('a deeper heading inside the section stays in the section; a same-level one ends it', () => {
    const text = '## Tasks\n- [ ] A\n### Later\n- [ ] B\n## Other\nx\n';
    expect(insertTaskLine(text, L).content).toBe('## Tasks\n- [ ] A\n### Later\n- [ ] B\n' + L + '\n## Other\nx\n');
  });

  it('with no Tasks section it goes at the end, after a blank line unless the last line is a list item', () => {
    expect(insertTaskLine('# Plan\nSome text\n', L).content).toBe('# Plan\nSome text\n\n' + L + '\n');
    expect(insertTaskLine('# Plan\n- [ ] A\n', L).content).toBe('# Plan\n- [ ] A\n' + L + '\n');
    expect(insertTaskLine('no newline at end', L).content).toBe('no newline at end\n\n' + L + '\n');
    expect(insertTaskLine('', L).content).toBe(L + '\n');
  });

  it('keeps Windows line endings', () => {
    const r = insertTaskLine('## Tasks\r\n- [ ] A\r\n## Notes\r\n', L);
    expect(r.content).toBe('## Tasks\r\n- [ ] A\r\n' + L + '\r\n## Notes\r\n');
  });
});

describe('addInlineTask and journalForToday', () => {
  const setup = async (files: Record<string, string>) => {
    const storage = new MemoryStorage(files);
    const index = new VaultIndex(storage);
    await index.scan();
    return { storage, index };
  };

  it('adds one line to the note and nothing else changes anywhere', async () => {
    const files = { 'p/index.md': '---\ntitle: Site\nactive: true\n---\n# Site\n\n## Tasks\n- [ ] Old\n', 'other.md': 'same\r\n' };
    const { storage, index } = await setup(files);
    const r = await addInlineTask(storage, index, 'p/index.md', '- [ ] New created:2026-12-28');
    expect(await storage.read('p/index.md')).toBe(files['p/index.md'] + '- [ ] New created:2026-12-28\n');
    expect(await storage.read('other.md')).toBe('same\r\n');
    expect(r).toMatchObject({ path: 'p/index.md', line: 9, before: '', after: '- [ ] New created:2026-12-28', written: true });
    expect(
      index
        .tasks()
        .map((t) => t.title)
        .sort(),
    ).toEqual(['New', 'Old']);
  });

  it('refuses when the note changed since it was read, and writes nothing', async () => {
    const { storage, index } = await setup({ 'a.md': 'one\n' });
    const real = storage.write.bind(storage);
    storage.write = async (p, c, m) => real(p, c, m - 1000);
    await expect(addInlineTask(storage, index, 'a.md', '- [ ] x')).rejects.toBeInstanceOf(ConflictError);
    expect(await storage.read('a.md')).toBe('one\n');
  });

  it("uses today's journal when there is one, and makes it from the template when there is not", async () => {
    const { storage, index } = await setup({ 'journal/2026-12-28.md': '---\ntitle: 2026-12-28\ntype: journal\ndate: 2026-12-28\n---\n## Tasks\n' });
    expect(await journalForToday(storage, index, JOURNAL, TODAY)).toBe('journal/2026-12-28.md');
    expect((await storage.list()).length).toBe(1);

    const empty = await setup({ 'x.md': 'x' });
    const path = await journalForToday(empty.storage, empty.index, JOURNAL, TODAY);
    expect(path).toBe('journal/2026-12-28.md');
    await addInlineTask(empty.storage, empty.index, path, '- [ ] New created:2026-12-28');
    const made = await empty.storage.read(path);
    expect(made).toContain('type: journal');
    expect(made).toContain('## Tasks\n- [ ] New created:2026-12-28\n');
    expect(made).not.toContain('- [ ] \n');
    expect(await empty.storage.read('x.md')).toBe('x');
    await expect(journalForToday(empty.storage, empty.index, undefined, '2026-12-29')).rejects.toThrow(/template/);
  });
});
