import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../src/memory-storage';
import { announcing, collect, isVisibleNote, type SyncMessage } from '../web/sync';

const heard: SyncMessage[] = [];
const ear = new BroadcastChannel('tendfile-sync');
ear.onmessage = (e: MessageEvent<SyncMessage>) => void heard.push(e.data);
/** A message posted on a channel arrives on the other one a moment later. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

afterEach(() => {
  heard.length = 0;
});

describe('which notes are announced', () => {
  it('only notes you can see: the hidden folders the app keeps for itself, and other files, are left out', () => {
    expect(isVisibleNote('a.md')).toBe(true);
    expect(isVisibleNote('notes/deep/b.md')).toBe(true);
    expect(isVisibleNote('.tendfile/history/a.md/2026.md')).toBe(false);
    expect(isVisibleNote('x/.hidden/c.md')).toBe(false);
    expect(isVisibleNote('pic.png')).toBe(false);
  });
});

describe('announcing writes to the other window', () => {
  it('announces a write, a create and a remove, naming the note, and passes everything through', async () => {
    const mem = new MemoryStorage({ 'a.md': '- [ ] one\n', 'b.md': 'b' });
    const s = announcing(mem, 'v');
    const e = await s.stat('a.md');
    await s.write('a.md', '- [x] one\n', e.mtime);
    await s.create('c.md', 'c');
    await s.remove('b.md', (await s.stat('b.md')).mtime);
    await settle();
    expect(heard).toEqual([
      { k: 'changed', vault: 'v', paths: ['a.md'], removed: false },
      { k: 'changed', vault: 'v', paths: ['c.md'], removed: false },
      { k: 'changed', vault: 'v', paths: ['b.md'], removed: true },
    ]);
    expect(await mem.read('a.md')).toBe('- [x] one\n');
    expect(await s.read('c.md')).toBe('c');
    expect((await s.list()).map((f) => f.path).sort()).toEqual(['a.md', 'c.md']);
  });

  it('says nothing for the app’s own hidden files, and nothing when a write is refused', async () => {
    const mem = new MemoryStorage({ 'a.md': 'a' });
    const s = announcing(mem, 'v');
    await s.create('.tendfile/history/a.md/1.md', 'old');
    await expect(s.write('a.md', 'new', 1)).rejects.toThrow(); // out of date: nothing is written, so nothing is announced
    await settle();
    expect(heard).toEqual([]);
    expect(await mem.read('a.md')).toBe('a');
  });

  it('a folder made or emptied is announced as a change that needs the folder read in full', async () => {
    const mem = new MemoryStorage({});
    const s = announcing(mem, 'v');
    await s.createFolder('x');
    await settle();
    expect(heard).toEqual([{ k: 'changed', vault: 'v', paths: [], removed: true }]);
  });

  it('keeps the optional removeEmptyFolders only where the storage has it', () => {
    const mem = new MemoryStorage({});
    expect(typeof announcing(mem, 'v').removeEmptyFolders).toBe(typeof mem.removeEmptyFolders);
    const bare = { ...mem, removeEmptyFolders: undefined } as unknown as MemoryStorage;
    expect(announcing(bare, 'v').removeEmptyFolders).toBeUndefined();
  });
});

describe('collecting announcements', () => {
  it('waits a moment, then reads each note once; many notes or a removal read the folder in full', () => {
    vi.useFakeTimers();
    const runs: [string[], boolean][] = [];
    const got = collect((p, full) => runs.push([p, full]), 100, 3);
    got({ k: 'changed', vault: 'v', paths: ['a.md'], removed: false });
    got({ k: 'changed', vault: 'v', paths: ['a.md', 'b.md'], removed: false });
    expect(runs).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(runs).toEqual([[['a.md', 'b.md'], false]]);
    got({ k: 'changed', vault: 'v', paths: ['a.md', 'b.md', 'c.md', 'd.md'], removed: false });
    vi.advanceTimersByTime(100);
    expect(runs[1]?.[1]).toBe(true);
    got({ k: 'changed', vault: 'v', paths: [], removed: true });
    vi.advanceTimersByTime(100);
    expect(runs[2]).toEqual([[], true]);
    vi.useRealTimers();
  });
});
