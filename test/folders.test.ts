import { describe, expect, it } from 'vitest';
import { makeFolder } from '../src/folders';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { applyMove, folderList, planMove } from '../src/move';
import { ExistsError } from '../src/storage';

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

describe('folders', () => {
  it('an empty folder on disk is in the index after a scan, and in the Move list with no notes', async () => {
    const { store, index } = await setup({ 'a/n.md': 'x' });
    await store.createFolder('plans/2027');
    await index.scan();
    expect(index.allFolders()).toEqual(['a', 'plans', 'plans/2027']);
    expect(folderList(index)).toEqual([
      { folder: 'a', notes: 1 },
      { folder: 'plans', notes: 0 },
      { folder: 'plans/2027', notes: 0 },
    ]);
  });

  it('makeFolder makes it at once, with parents, writes no file and changes no note', async () => {
    const { store, index } = await setup({ 'a.md': '# A\n' });
    const v = index.version;
    expect(await makeFolder(store, index, 'work/q1')).toEqual({ path: 'work/q1', created: true });
    expect(index.allFolders()).toEqual(['work', 'work/q1']);
    expect(index.version).toBeGreaterThan(v);
    expect((await store.list()).map((f) => f.path)).toEqual(['a.md']);
    expect(await store.read('a.md')).toBe('# A\n');
    expect(await makeFolder(store, index, 'work/q1')).toEqual({ path: 'work/q1', created: false });
  });

  it('cleans the name the way a Move destination is, and refuses what cannot be a folder', async () => {
    const { store, index } = await setup({ 'f.md': 'x' });
    expect((await makeFolder(store, index, ' /a:b/ c ')).path).toBe('a-b/c');
    await expect(makeFolder(store, index, '../x')).rejects.toThrow(/\.\./);
    await expect(makeFolder(store, index, '.secret')).rejects.toThrow(/dot/);
    await expect(makeFolder(store, index, '  ')).rejects.toThrow(/name/);
    await expect(makeFolder(store, index, 'f.md')).rejects.toBeInstanceOf(ExistsError);
  });

  it('a note can be moved into a folder that was empty, and the folder is no longer empty', async () => {
    const { store, index } = await setup({ 'a/n.md': '# N\n' });
    await makeFolder(store, index, 'dest');
    const plan = planMove(index, 'a/n.md', 'dest');
    await applyMove(store, index, plan, new Set());
    expect(await store.read('dest/n.md')).toBe('# N\n');
    expect(folderList(index).find((f) => f.folder === 'dest')).toEqual({ folder: 'dest', notes: 1 });
    expect(index.allFolders()).toContain('a'); // the old folder is still a folder, now empty
  });

  it('hidden folders are never listed', async () => {
    const { index } = await setup({ '.plainfile/history/x.md': 'h', 'v/n.md': 'x' });
    expect(index.allFolders()).toEqual(['v']);
  });
});
