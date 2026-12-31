import { describe, expect, it } from 'vitest';
import { adoptLegacyDir, migrateAppData } from '../src/app-data';
import { listTrash, restoreNote, TRASH_DIR } from '../src/delete';
import { listVersions, snapshot, versionDir } from '../src/history';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { loadTemplates } from '../src/templates';
import type { VaultStorage } from '../src/storage';

const enc = encodeURIComponent;
const all = async (s: MemoryStorage, dir: string): Promise<string[]> => (await s.listDir(dir)).map((f) => f.path).sort();

describe('the app folder was renamed from .plainfile to .tendfile', () => {
  it('moves the files of a legacy folder across byte for byte, and the old copies are gone', async () => {
    const s = new MemoryStorage({ '.plainfile/x/a.md': 'one\r\ntwo', '.plainfile/x/b.md': 'two', 'keep.md': 'k' });
    expect(await adoptLegacyDir(s, '.plainfile/x', '.tendfile/x')).toBe(2);
    expect(await s.read('.tendfile/x/a.md')).toBe('one\r\ntwo');
    expect(await s.read('.tendfile/x/b.md')).toBe('two');
    expect(await all(s, '.plainfile/x')).toEqual([]);
    expect(await s.read('keep.md')).toBe('k');
  });

  it('does it once per folder, tolerates a missing folder, and never throws', async () => {
    const s = new MemoryStorage({});
    expect(await adoptLegacyDir(s, '.plainfile/none', '.tendfile/none')).toBe(0);
    await s.create('.plainfile/none/late.md', 'x');
    expect(await adoptLegacyDir(s, '.plainfile/none', '.tendfile/none')).toBe(0); // already looked at this session
    const broken = { listDir: async () => Promise.reject(new Error('offline')) } as unknown as VaultStorage;
    expect(await adoptLegacyDir(broken, '.plainfile/y', '.tendfile/y')).toBe(0);
  });

  it('a file already at the new place: an identical old copy is dropped, a different one is kept and never overwrites', async () => {
    const s = new MemoryStorage({ '.plainfile/d/same.md': 'S', '.tendfile/d/same.md': 'S', '.plainfile/d/diff.md': 'old', '.tendfile/d/diff.md': 'new' });
    expect(await adoptLegacyDir(s, '.plainfile/d', '.tendfile/d')).toBe(1);
    expect(await all(s, '.plainfile/d')).toEqual(['.plainfile/d/diff.md']);
    expect(await s.read('.tendfile/d/diff.md')).toBe('new');
    expect(await s.read('.plainfile/d/diff.md')).toBe('old');
  });

  it('a note’s old versions are listed, newest first, with the new ones, and moved to the new folder', async () => {
    const note = 'notes/a.md';
    const s = new MemoryStorage({
      [`.plainfile/history/${enc(note)}/2026-11-01T10-00-00.md`]: 'v1',
      [`.plainfile/history/${enc(note)}/2026-11-02T10-00-00.md`]: 'v2',
    });
    expect(await snapshot(s, note, 'v3', '2026-11-03T10-00-00')).toBe(true);
    const versions = await listVersions(s, note);
    expect(versions.map((v) => v.stamp)).toEqual(['2026-11-03T10-00-00', '2026-11-02T10-00-00', '2026-11-01T10-00-00']);
    expect(versions.every((v) => v.path.startsWith(`${versionDir(note)}/`))).toBe(true);
    expect(await s.read(versions[2]!.path)).toBe('v1');
    expect(await all(s, `.plainfile/history/${enc(note)}`)).toEqual([]);
  });

  it('the trash of an older release is listed and a note can be restored from it', async () => {
    const s = new MemoryStorage({});
    const idx = new VaultIndex(s);
    await s.create('.plainfile/trash/2026-11-01T10-00-00__notes%2Fgone.md', '# Gone\n');
    const items = await listTrash(s);
    expect(items).toHaveLength(1);
    expect(items[0]!.trashPath.startsWith(`${TRASH_DIR}/`)).toBe(true);
    expect(items[0]!.originalPath).toBe('notes/gone.md');
    await restoreNote(s, idx, items[0]!);
    expect(await s.read('notes/gone.md')).toBe('# Gone\n');
    expect(await listTrash(s)).toEqual([]);
  });

  it('templates kept by an older release are found, with either a tendfile: or a plainfile: block', async () => {
    const block = (key: string, name: string): string => `---\n${key}:\n  name: ${name}\n  folder: x\n---\nbody\n`;
    const s = new MemoryStorage({ '.plainfile/templates/old.md': block('plainfile', 'Old one'), '.tendfile/templates/new.md': block('tendfile', 'New one') });
    const names = (await loadTemplates(s)).map((t) => t.name);
    expect(names).toContain('Old one');
    expect(names).toContain('New one');
    expect(await all(s, '.plainfile/templates')).toEqual([]);
    expect(await s.read('.tendfile/templates/old.md')).toBe(block('plainfile', 'Old one'));
  });

  it('the sweep adopts the trash, templates and every listed note’s history, and writes nothing else', async () => {
    const s = new MemoryStorage({
      'a.md': 'A',
      'b.md': 'B',
      [`.plainfile/history/${enc('a.md')}/2026-11-01T10-00-00.md`]: 'a1',
      [`.plainfile/history/${enc('b.md')}/2026-11-01T10-00-00.md`]: 'b1',
      '.plainfile/trash/2026-11-01T10-00-00__c.md': 'c',
      '.plainfile/templates/t.md': 't',
    });
    expect(await migrateAppData(s, ['a.md', 'b.md'])).toBe(4);
    expect(await s.read(`.tendfile/history/${enc('a.md')}/2026-11-01T10-00-00.md`)).toBe('a1');
    expect(await s.read(`.tendfile/history/${enc('b.md')}/2026-11-01T10-00-00.md`)).toBe('b1');
    expect(await s.read('.tendfile/trash/2026-11-01T10-00-00__c.md')).toBe('c');
    expect(await s.read('.tendfile/templates/t.md')).toBe('t');
    expect(await s.read('a.md')).toBe('A');
    const left = (await s.list()).map((f) => f.path).sort();
    expect(left).toEqual(['a.md', 'b.md']); // the app folders are hidden; only the notes are listed
    expect(await migrateAppData(s, ['a.md', 'b.md'])).toBe(0); // nothing left to find
  });

  it('a vault with no old folder is left exactly as it is', async () => {
    const s = new MemoryStorage({ 'a.md': 'A' });
    expect(await migrateAppData(s, ['a.md'])).toBe(0);
    expect((await s.list()).map((f) => f.path)).toEqual(['a.md']);
    expect(await all(s, '.tendfile')).toEqual([]);
  });
});
