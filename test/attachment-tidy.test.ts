import { describe, expect, it } from 'vitest';
import { attachmentInfo, putBack, setAside, trashAttachments } from '../src/attachment-tidy';
import { listTrash, restoreNote } from '../src/delete';
import { checkHealth } from '../src/health';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

const BYTES = new Uint8Array([137, 80, 78, 71, 0, 255, 128, 7]);

async function setup() {
  const storage = new MemoryStorage({
    'a.md': 'Shows ![pic](_attachments/used.png) and links [spec](docs/spec.pdf)\n',
    'b.md': 'Nothing here\n',
  });
  await storage.createBinary('_attachments/used.png', BYTES);
  await storage.createBinary('_attachments/old.png', BYTES);
  await storage.createBinary('docs/spec.pdf', BYTES);
  await storage.createBinary('docs/unused.pdf', BYTES);
  const index = new VaultIndex(storage);
  await index.scan();
  return { storage, index };
}

describe('attachmentInfo', () => {
  it('says which notes use each file, a link to a file counting as use', async () => {
    const { index } = await setup();
    const info = Object.fromEntries(attachmentInfo(index).map((a) => [a.path, a.usedBy]));
    expect(info).toEqual({ '_attachments/used.png': ['a.md'], '_attachments/old.png': [], 'docs/spec.pdf': ['a.md'], 'docs/unused.pdf': [] });
  });
});

describe('setAside and putBack', () => {
  it('moves unused files to _unused/ byte for byte, refuses used ones, and touches no note', async () => {
    const { storage, index } = await setup();
    const note = await storage.read('a.md');
    const r = await setAside(storage, index, ['_attachments/old.png', '_attachments/used.png', 'missing.png']);
    expect(r.moved).toEqual([{ from: '_attachments/old.png', to: '_unused/_attachments/old.png' }]);
    expect(r.skipped).toEqual([
      { path: '_attachments/used.png', reason: 'a note uses it' },
      { path: 'missing.png', reason: 'it is not there' },
    ]);
    expect([...index.files].sort()).toEqual(['_attachments/used.png', '_unused/_attachments/old.png', 'a.md', 'b.md', 'docs/spec.pdf', 'docs/unused.pdf']);
    expect(await storage.readBinary('_unused/_attachments/old.png')).toEqual(BYTES);
    expect(await storage.read('a.md')).toBe(note);
  });

  it('a file set aside is not listed as unused again, and a file already set aside is left alone', async () => {
    const { storage, index } = await setup();
    expect(checkHealth(index).unusedAttachments).toEqual(['_attachments/old.png', 'docs/unused.pdf']);
    await setAside(storage, index, ['_attachments/old.png']);
    expect(checkHealth(index).unusedAttachments).toEqual(['docs/unused.pdf']);
    const again = await setAside(storage, index, ['_unused/_attachments/old.png']);
    expect(again.moved).toEqual([]);
    expect(again.skipped[0]!.reason).toBe('it is already set aside');
  });

  it('put back returns each file to its old path, or a numbered one if something is there now', async () => {
    const { storage, index } = await setup();
    const r = await setAside(storage, index, ['_attachments/old.png', 'docs/unused.pdf']);
    await storage.createBinary('docs/unused.pdf', new Uint8Array([1]));
    await index.scan();
    const back = await putBack(storage, index, r.moved);
    expect(back.moved.map((m) => m.to).sort()).toEqual(['_attachments/old.png', 'docs/unused (2).pdf']);
    expect(await storage.readBinary('_attachments/old.png')).toEqual(BYTES);
    expect(await storage.readBinary('docs/unused.pdf')).toEqual(new Uint8Array([1]));
  });
});

describe('trashAttachments', () => {
  it('moves an unused file to the trash and restores it byte for byte', async () => {
    const { storage, index } = await setup();
    const r = await trashAttachments(storage, index, ['_attachments/old.png', '_attachments/used.png'], '2026-12-31T10-00-00');
    expect(r.moved).toHaveLength(1);
    expect(r.skipped[0]).toEqual({ path: '_attachments/used.png', reason: 'a note uses it' });
    expect(index.files.has('_attachments/old.png')).toBe(false);
    const item = (await listTrash(storage)).find((i) => i.originalPath === '_attachments/old.png')!;
    expect(item).toBeTruthy();
    expect(await storage.readBinary(item.trashPath)).toEqual(BYTES);
    const restored = await restoreNote(storage, index, item);
    expect(restored).toBe('_attachments/old.png');
    expect(await storage.readBinary('_attachments/old.png')).toEqual(BYTES);
    expect(await listTrash(storage)).toEqual([]);
  });

  it('refuses a file a note started using after it was listed', async () => {
    const { storage, index } = await setup();
    const stat = await storage.stat('b.md');
    await storage.write('b.md', 'Now uses ![x](_attachments/old.png)\n', stat.mtime);
    await index.scan();
    const r = await trashAttachments(storage, index, ['_attachments/old.png'], '2026-12-31T10-00-00');
    expect(r.moved).toEqual([]);
    expect(index.files.has('_attachments/old.png')).toBe(true);
  });
});
