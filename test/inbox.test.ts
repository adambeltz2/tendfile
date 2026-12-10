import { describe, expect, it } from 'vitest';
import { deleteNote, planDelete } from '../src/delete';
import { fileItem, reschedule } from '../src/home';
import { deferItem, inboxItems, keepNote } from '../src/inbox';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

const TODAY = '2026-11-21';
const FILES: Record<string, string> = {
  'inbox/2026-11-21 1420.md': '---\ntitle: "2026-11-21 14:20"\ncreated: 2026-11-21\nproject:\ntags: []\n---\n\nCalled Dana\n',
  'inbox/plain.md': 'no frontmatter at all',
  'tasks/Call Dana.md': '---\ntitle: Call Dana\nstatus: todo\ntype: task\ncreated: 2026-11-10\n---\n',
  'tasks/Planned.md': '---\ntitle: Planned\nstatus: todo\ntype: task\ndue: 2026-11-25\n---\n',
  'tasks/Tagged.md': '---\ntitle: Tagged\nstatus: todo\ntype: task\ntags: [home]\n---\n',
  'tasks/Done.md': '---\ntitle: Done\nstatus: done\ntype: task\n---\n',
  'projects/site/index.md': '---\ntitle: Site\ntype: project\nactive: true\n---\n',
  'ref.md': '---\ntype: note\n---\nSee [[plain]] for details.\n',
  'people/Dana.md': '---\ntype: person\n---\n',
  'elsewhere/untyped.md': 'An untyped note in any folder.\n',
};
async function setup() {
  const store = new MemoryStorage(FILES);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}
const titles = (xs: { title: string }[]) => xs.map((x) => x.title).sort();

describe('what is in the Inbox', () => {
  it('is the untended notes (no type, in any folder) and the task notes nobody has decided about, and not typed, planned, tagged, done or filed ones', async () => {
    const { index } = await setup();
    expect(titles(inboxItems(index, TODAY))).toEqual(['2026-11-21 14:20', 'Call Dana', 'plain', 'untyped']);
  });

  it('filing, planning, putting off, keeping or discarding each takes an item out', async () => {
    const { store, index } = await setup();
    await fileItem(store, index, 'tasks/Call Dana.md', { project: 'site' });
    expect(titles(inboxItems(index, TODAY))).not.toContain('Call Dana');

    await reschedule(
      store,
      index,
      index.tasks().find((t) => t.title === 'Call Dana')!,
      '2026-11-30',
    );
    await deferItem(store, index, 'inbox/plain.md', '2026-11-22');
    expect(titles(inboxItems(index, TODAY))).toEqual(['2026-11-21 14:20', 'untyped']);
    await fileItem(store, index, 'elsewhere/untyped.md', { type: 'note' });
    expect(titles(inboxItems(index, TODAY))).toEqual(['2026-11-21 14:20']);

    await keepNote(store, index, 'inbox/2026-11-21 1420.md');
    expect(inboxItems(index, TODAY)).toEqual([]);
  });
});

describe('putting an item off', () => {
  it('writes one start: line, and the item comes back on that day', async () => {
    const { store, index } = await setup();
    const r = await deferItem(store, index, 'tasks/Call Dana.md', '2026-11-23');
    expect(await store.read('tasks/Call Dana.md')).toBe('---\ntitle: Call Dana\nstatus: todo\ntype: task\ncreated: 2026-11-10\nstart: 2026-11-23\n---\n');
    expect(r).toMatchObject({ written: true, after: 'start: 2026-11-23' });
    expect(titles(inboxItems(index, '2026-11-22'))).not.toContain('Call Dana');
    expect(titles(inboxItems(index, '2026-11-23'))).toContain('Call Dana');
  });

  it('works on a note with no frontmatter, leaving its text as it was', async () => {
    const { store, index } = await setup();
    await deferItem(store, index, 'inbox/plain.md', '2026-11-23');
    expect(await store.read('inbox/plain.md')).toBe('---\nstart: 2026-11-23\n---\nno frontmatter at all');
  });

  it('refuses anything that is not a day', async () => {
    const { store, index } = await setup();
    await expect(deferItem(store, index, 'inbox/plain.md', 'tomorrow')).rejects.toThrow(/looks like/);
  });
});

describe('keeping a quick note', () => {
  it('writes type: note and leaves the file where it is, so a link to it is untouched', async () => {
    const { store, index } = await setup();
    const r = await keepNote(store, index, 'inbox/plain.md');
    expect(r).toMatchObject({ path: 'inbox/plain.md', written: true, after: '---' }); // the first added line is the new front matter fence
    expect(await store.read('inbox/plain.md')).toBe('---\ntype: note\n---\nno frontmatter at all');
    expect(index.files.has('inbox/plain.md')).toBe(true);
    expect(titles(inboxItems(index, TODAY))).not.toContain('plain');
    expect(await store.read('ref.md')).toBe('---\ntype: note\n---\nSee [[plain]] for details.\n');
  });

  it('never overwrites a type the note already has', async () => {
    const { store, index } = await setup();
    const before = await store.read('people/Dana.md');
    const r = await keepNote(store, index, 'people/Dana.md');
    expect(r.written).toBe(false);
    expect(await store.read('people/Dana.md')).toBe(before);
  });
});

describe('discarding', () => {
  it('moves the note to the trash, from where it can be restored', async () => {
    const { store, index } = await setup();
    const plan = planDelete(index, 'inbox/plain.md', '2026-11-21T10-00-00');
    const r = await deleteNote(store, index, plan, { trash: true });
    expect(r.trashedTo).toBeTruthy();
    expect(titles(inboxItems(index, TODAY))).not.toContain('plain');
    expect(await store.read(r.trashedTo as string)).toBe('no frontmatter at all');
  });
});
