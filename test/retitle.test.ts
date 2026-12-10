import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { retitleLine } from '../src/retitle';
import { StaleError, setTaskTitle } from '../src/writeback';

describe('retitleLine', () => {
  it('replaces the leading words and leaves every mark exactly as it was', () => {
    expect(retitleLine('- [ ] Call Dana @dana #ops due:2026-12-01 status:doing', 'Phone Dana back')).toBe(
      '- [ ] Phone Dana back @dana #ops due:2026-12-01 status:doing',
    );
    expect(retitleLine('  * [x] Old title   due:2026-12-01   done:2026-12-02', 'New')).toBe('  * [x] New due:2026-12-01   done:2026-12-02');
    expect(retitleLine('1. [ ] (A) Plan it rec:1w', 'Plan the week')).toBe('1. [ ] (A) Plan the week rec:1w'.replace('(A) ', '(A) '));
  });
  it('keeps the marks around a markdown title and replaces its words', () => {
    expect(retitleLine('- [ ] **Licensing** due:2026-12-01', 'Licensing review')).toBe('- [ ] Licensing review due:2026-12-01');
  });
  it('is null when nothing would change, the title is empty, or it is not a checkbox line', () => {
    expect(retitleLine('- [ ] Same title due:2026-12-01', 'Same title')).toBeNull();
    expect(retitleLine('- [ ] Something', '   ')).toBeNull();
    expect(retitleLine('Just a sentence', 'x')).toBeNull();
  });
  it('is null when a mark sits in the middle of the title, because there is no clean place to cut', () => {
    expect(retitleLine('- [ ] Call @dana about the plan', 'Ring her')).toBeNull();
  });
});

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

describe('setTaskTitle', () => {
  it('renames a checkbox line, changing only that line', async () => {
    const text = '# T\n\n- [ ] Call Dana @dana due:2026-12-01\n- [ ] Other\n\ntrailing';
    const { store, index } = await setup({ 'n.md': text });
    const r = await setTaskTitle(store, index, 'n.md:3', 'Phone Dana');
    expect(r).toMatchObject({ written: true, before: '- [ ] Call Dana @dana due:2026-12-01', after: '- [ ] Phone Dana @dana due:2026-12-01' });
    expect(await store.read('n.md')).toBe(text.replace('Call Dana', 'Phone Dana'));
    expect(index.getTask('n.md:3')?.title).toBe('Phone Dana');
  });
  it('renames a task note with a new title: line and nothing else', async () => {
    const text = '---\ntitle: Reply\nstatus: todo\ntype: task\ndue: 2026-12-02\n---\nBody stays\n';
    const { store, index } = await setup({ 'tasks/reply.md': text });
    const r = await setTaskTitle(store, index, 'tasks/reply.md:3', 'Reply to Sam: the quote');
    expect(r).toMatchObject({ written: true, line: 2, before: 'title: Reply' });
    expect(await store.read('tasks/reply.md')).toBe(text.replace('title: Reply', 'title: "Reply to Sam: the quote"'));
  });
  it('refuses an empty title and a line with a mark in the middle, and writes nothing', async () => {
    const text = '- [ ] Call @dana about the plan\n';
    const { store, index } = await setup({ 'n.md': text });
    await expect(setTaskTitle(store, index, 'n.md:1', '  ')).rejects.toThrow('needs a title');
    await expect(setTaskTitle(store, index, 'n.md:1', 'Ring her')).rejects.toThrow('rename it in the note');
    expect(await store.read('n.md')).toBe(text);
  });
  it('does not overwrite a line that changed since it was listed', async () => {
    const { store, index } = await setup({ 'n.md': '- [ ] Call Dana\n' });
    store.external('n.md', '- [ ] Call Dana, changed elsewhere\n');
    await expect(setTaskTitle(store, index, 'n.md:1', 'Ring Dana')).rejects.toBeInstanceOf(StaleError);
  });
});
