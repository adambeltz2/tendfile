import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { makeTaskNote } from '../src/tasklink';
import { nameFollowsTitle, retitleTaskNote } from '../src/task-rename';

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

const SOURCE = '# Plan\n\n- [ ] Call Dana due:2026-11-25 @dana\n- [ ] Other\n';

/** A line made into its own task note, the way /tasknote does it. */
async function made() {
  const { store, index } = await setup({ 'plan.md': SOURCE, 'other.md': 'See [[Call Dana]] too.\n' });
  const task = index.tasks().find((t) => t.title === 'Call Dana')!;
  const r = await makeTaskNote(store, index, task.id, '2026-11-20');
  return { store, index, id: r.taskId, path: r.path };
}

describe('nameFollowsTitle', () => {
  it('is true when the file is named as the title would name it, in any case, and false for a name chosen on purpose', () => {
    expect(nameFollowsTitle('tasks/Call Dana.md', 'Call Dana')).toBe(true);
    expect(nameFollowsTitle('tasks/call dana.md', 'Call  Dana ')).toBe(true);
    expect(nameFollowsTitle('tasks/Dana.md', 'Call Dana')).toBe(false);
    expect(nameFollowsTitle('tasks/a-b.md', 'a/b')).toBe(true); // the characters a file name cannot hold become dashes
  });
});

describe('retitling a task note made from a line', () => {
  it('renames the file, rewrites the checkbox line and every other link to it, and changes nothing else', async () => {
    const { store, index, id, path } = await made();
    expect(path).toBe('tasks/Call Dana.md');
    const before = await store.read(path);
    const r = await retitleTaskNote(store, index, id, 'Call Dana about the quote');
    expect(r.renamed?.to).toBe('tasks/Call Dana about the quote.md');
    expect(await store.read('plan.md')).toBe('# Plan\n\n- [ ] [[Call Dana about the quote]]\n- [ ] Other\n');
    expect(await store.read('other.md')).toBe('See [[Call Dana about the quote]] too.\n');
    expect(await store.read('tasks/Call Dana about the quote.md')).toBe(before.replace('title: Call Dana\n', 'title: Call Dana about the quote\n'));
    expect((await store.list()).map((f) => f.path)).not.toContain('tasks/Call Dana.md');
    await index.scan();
    expect(index.getTask(r.taskId)?.title).toBe('Call Dana about the quote');
    expect(index.tasks().filter((t) => t.kind === 'file').length).toBe(1);
  });

  it('a name already taken gets the next free number, and the title is still the one typed', async () => {
    const { store, index, id } = await made();
    await store.create('tasks/Call Dana later.md', 'x\n');
    await index.scan();
    const r = await retitleTaskNote(store, index, id, 'Call Dana later');
    expect(r.renamed?.to).toBe('tasks/Call Dana later 2.md');
    expect(await store.read('tasks/Call Dana later 2.md')).toContain('title: Call Dana later\n');
    expect(await store.read('plan.md')).toContain('- [ ] [[Call Dana later 2]]');
  });

  it('a file named on purpose keeps its name: only the title line changes', async () => {
    const { store, index } = await setup({ 'tasks/dana-call.md': '---\ntitle: Call Dana\nstatus: todo\ntype: task\n---\n', 'n.md': '- [ ] [[dana-call]]\n' });
    const id = index.tasks().find((t) => t.kind === 'file')!.id;
    const r = await retitleTaskNote(store, index, id, 'Phone Dana');
    expect(r.renamed).toBeUndefined();
    expect(await store.read('tasks/dana-call.md')).toBe('---\ntitle: Phone Dana\nstatus: todo\ntype: task\n---\n');
    expect(await store.read('n.md')).toBe('- [ ] [[dana-call]]\n');
  });

  it('a title that only changes capital letters or spacing changes the title and leaves the file alone', async () => {
    const { store, index, id, path } = await made();
    const r = await retitleTaskNote(store, index, id, 'call dana');
    expect(r.renamed).toBeUndefined();
    expect(r.change.written).toBe(true);
    expect((await store.list()).map((f) => f.path)).toContain(path);
  });

  it('a task that is a line in a note cannot be retitled this way', async () => {
    const { store, index } = await setup({ 'plan.md': SOURCE });
    await expect(retitleTaskNote(store, index, index.tasks()[0]!.id, 'x')).rejects.toThrow(/line in a note/);
  });
});
