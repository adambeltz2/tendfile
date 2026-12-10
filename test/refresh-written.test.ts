import { describe, expect, it } from 'vitest';
import { DropboxStorage } from '../src/dropbox-storage';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { setTaskDone } from '../src/writeback';
import { FakeDropbox } from './helpers/fake-dropbox';

const FILES = { 'a.md': '# A\n- [ ] Call Dana due:2026-11-21 @dana #x\n- [ ] Other\n', 'tasks/T.md': '---\ntitle: T\nstatus: todo\ntype: task\n---\n' };

describe('after a write, the index takes in what was written without asking the storage again', () => {
  it('on Dropbox a tick is stat, read, upload: no second lookup before the write and nothing after it', async () => {
    const fake = new FakeDropbox();
    fake.seed(FILES);
    const s = new DropboxStorage({ getToken: async () => 'good', fetch: fake.fetch });
    const index = new VaultIndex(s);
    await index.scan();
    const from = fake.calls.length;
    const t = index.tasks().find((x) => x.title === 'Call Dana')!;
    await setTaskDone(s, index, t.id, true, { completedOn: '2026-11-21' });
    expect(fake.calls.slice(from)).toEqual(['/files/get_metadata', '/files/download', '/files/upload']);
  });

  it('and the index is exactly what a fresh scan of the files would build', async () => {
    const fake = new FakeDropbox();
    fake.seed(FILES);
    const s = new DropboxStorage({ getToken: async () => 'good', fetch: fake.fetch });
    const index = new VaultIndex(s);
    await index.scan();
    await setTaskDone(s, index, index.tasks().find((x) => x.title === 'Call Dana')!.id, true, { completedOn: '2026-11-21' });
    await setTaskDone(s, index, index.tasks().find((x) => x.title === 'T')!.id, true, { completedOn: '2026-11-21' });
    const fresh = new VaultIndex(new DropboxStorage({ getToken: async () => 'good', fetch: fake.fetch }));
    await fresh.scan();
    for (const path of ['a.md', 'tasks/T.md']) expect(index.notes.get(path)).toEqual(fresh.notes.get(path));
    expect(index.tasks().map((t) => [t.title, t.done])).toEqual(fresh.tasks().map((t) => [t.title, t.done]));
  });

  it('on any storage the written text is not read back (and the file on disk has only the one change)', async () => {
    class Counting extends MemoryStorage {
      reads: string[] = [];
      override async read(path: string) {
        this.reads.push(path);
        return super.read(path);
      }
    }
    const store = new Counting(FILES);
    const index = new VaultIndex(store);
    await index.scan();
    const t = index.tasks().find((x) => x.title === 'Other')!;
    store.reads = [];
    await setTaskDone(store, index, t.id, true);
    expect(store.reads).toEqual(['a.md']); // read once, to edit; not again to refresh
    expect(await store.read('a.md')).toBe('# A\n- [ ] Call Dana due:2026-11-21 @dana #x\n- [x] Other\n');
    expect(index.tasks().find((x) => x.title === 'Other')?.done).toBe(true);
  });
});
