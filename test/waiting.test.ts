import { describe, expect, it } from 'vitest';
import { applyBulk, planBulk } from '../src/bulk';
import { waitingOn } from '../src/home';
import { VaultIndex } from '../src/index';
import { inlineWithStatus, stripInlineStatus } from '../src/inline-status';
import { MemoryStorage } from '../src/memory-storage';
import { parseNote } from '../src/parse';
import { setTaskDone, setTaskStatus } from '../src/writeback';

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

const DAY = '2026-12-08';

describe('the day a task started waiting', () => {
  it('waiting writes waiting:<day> once, keeps an existing day, and any other status removes it', () => {
    const open = '- [ ] Call Dana due:2026-12-20';
    const w = inlineWithStatus(open, 'waiting', DAY);
    expect(w).toBe('- [ ] Call Dana due:2026-12-20 status:waiting waiting:2026-12-08');
    expect(inlineWithStatus(w as string, 'waiting', '2026-12-30')).toBe(w); // the first day stays
    expect(inlineWithStatus(w as string, 'doing', DAY)).toBe('- [ ] Call Dana due:2026-12-20 status:doing');
    expect(inlineWithStatus(w as string, 'todo', DAY)).toBe(open);
    expect(inlineWithStatus(w as string, 'done', DAY)).toBe('- [x] Call Dana due:2026-12-20');
    expect(stripInlineStatus(w as string)).toBe(open);
    expect(inlineWithStatus(open, 'waiting')).toBe('- [ ] Call Dana due:2026-12-20 status:waiting'); // no day known: none written
  });

  it('is read from the line and from a task note, and is not part of the title', () => {
    const t = parseNote('n.md', '- [ ] Call Dana status:waiting waiting:2026-12-01\n', { mtime: 1, size: 0 }).tasks[0];
    expect(t).toMatchObject({ title: 'Call Dana', status: 'waiting', waiting: '2026-12-01' });
    const f = parseNote('tasks/x.md', '---\nstatus: waiting\ntype: task\nwaiting: 2026-12-02\n---\n', { mtime: 1, size: 0 }).fileTask;
    expect(f?.waiting).toBe('2026-12-02');
  });

  it('moving a checkbox line to waiting and back changes only that line, and ticking it done drops the day', async () => {
    const text = '# T\n\n- [ ] Call Dana @dana\n- [ ] Other\n';
    const { store, index } = await setup({ 'n.md': text });
    await setTaskStatus(store, index, 'n.md:3', 'waiting', { completedOn: DAY });
    expect(await store.read('n.md')).toBe(text.replace('Call Dana @dana', 'Call Dana @dana status:waiting waiting:2026-12-08'));
    expect(index.getTask('n.md:3')?.waiting).toBe(DAY);
    await setTaskDone(store, index, 'n.md:3', true, { completedOn: DAY });
    expect(await store.read('n.md')).toBe(text.replace('- [ ] Call Dana @dana', `- [x] Call Dana @dana done:${DAY}`));
    await setTaskStatus(store, index, 'n.md:3', 'waiting', { completedOn: DAY });
    await setTaskStatus(store, index, 'n.md:3', 'todo', { completedOn: DAY });
    expect(await store.read('n.md')).toBe(text);
  });

  it('a task note gets waiting: in its frontmatter when it moves to waiting, and loses it when it moves on', async () => {
    const text = '---\ntitle: Reply\nstatus: todo\ntype: task\n---\nBody\n';
    const { store, index } = await setup({ 'tasks/reply.md': text });
    await setTaskStatus(store, index, 'tasks/reply.md:3', 'waiting', { completedOn: DAY });
    expect(await store.read('tasks/reply.md')).toBe('---\ntitle: Reply\nstatus: waiting\ntype: task\nwaiting: 2026-12-08\n---\nBody\n');
    await setTaskStatus(store, index, 'tasks/reply.md:3', 'doing', { completedOn: DAY });
    expect(await store.read('tasks/reply.md')).toBe('---\ntitle: Reply\nstatus: doing\ntype: task\n---\nBody\n');
    await setTaskStatus(store, index, 'tasks/reply.md:3', 'waiting', { completedOn: DAY });
    await setTaskDone(store, index, 'tasks/reply.md:3', true, { completedOn: DAY });
    expect(await store.read('tasks/reply.md')).toBe(`---\ntitle: Reply\nstatus: done\ntype: task\ncompleted: ${DAY}\n---\nBody\n`);
  });

  it('the bulk Set status writes and removes the day the same way', async () => {
    const { store, index } = await setup({ 'n.md': '- [ ] A\n- [ ] B status:waiting waiting:2026-12-01\n' });
    const plan = await planBulk(store, index, ['n.md:1', 'n.md:2'], { kind: 'status', status: 'waiting', on: DAY });
    await applyBulk(store, index, plan.edits);
    expect(await store.read('n.md')).toBe('- [ ] A status:waiting waiting:2026-12-08\n- [ ] B status:waiting waiting:2026-12-01\n');
  });

  it('Home counts days waited from the waiting day, and from creation when there is none', async () => {
    const { index } = await setup({
      'n.md': '- [ ] New status:waiting waiting:2026-12-05 created:2026-11-01\n- [ ] Old status:waiting created:2026-12-01\n',
    });
    const w = waitingOn(index, DAY);
    expect(w.map((x) => [x.task.item.title, x.days])).toEqual([
      ['Old', 7],
      ['New', 3],
    ]);
  });
});
