import { describe, expect, it } from 'vitest';
import { applyEntries, checkEntries, HideFolder } from '../src/import-manifest';
import { findFileRefs, unreferencedFiles } from '../src/import-attachments';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
const PNG2 = new Uint8Array([137, 80, 78, 71, 9, 9, 9]);

async function setup(files: Record<string, string>, binaries: Record<string, Uint8Array> = {}) {
  const store = new MemoryStorage(files);
  for (const [p, b] of Object.entries(binaries)) await store.createBinary(p, b);
  const index = new VaultIndex(store);
  await index.scan();
  const vocab = new VaultIndex(new HideFolder(store, '_import'));
  await vocab.scan();
  return { store, index, vocab };
}

describe('findFileRefs', () => {
  it('finds pictures, file links and wiki embeds, and skips notes, web addresses, code and front matter', () => {
    const text = [
      '---',
      'cover: "![](front.png)"',
      '---',
      'A ![alt](img/a%20b.png) and [the plan](docs/plan.pdf#page=2) and [[scan.pdf|Scan]] and ![[pic.jpg]].',
      'Not these: [note](other.md), [web](https://x.com/a.png), [[Some Note]], `![](code.png)`, [[v2.0 plan]].',
      '```',
      '![](fenced.png)',
      '```',
    ].join('\n');
    const refs = findFileRefs(text);
    expect(refs.map((r) => [r.target, r.embed, r.style, r.label, r.tail])).toEqual([
      ['img/a b.png', true, 'markdown', 'alt', ''],
      ['docs/plan.pdf', false, 'markdown', 'the plan', '#page=2'],
      ['scan.pdf', false, 'wiki', 'Scan', ''],
      ['pic.jpg', true, 'wiki', '', ''],
    ]);
  });
});

describe('importing the files a note points at', () => {
  const FILES = {
    'projects/site/index.md': '---\ntitle: Website\ntype: project\n---\n',
    '_import/Notes/Trip.md':
      '# Trip\n![map](../Images/map%20one.png) and [[Images/map one.png]] and [ticket](Docs/ticket.pdf) and ![[logo.png|Logo]]\nMissing: ![](nowhere.png)\n',
    '_import/Notes/Other.md': 'Same picture: ![](../Images/map%20one.png)\n',
    '_import/Images/map one.png': 'x',
    '_import/Docs/ticket.pdf': 'x',
    '_import/logo.png': 'x',
  };
  const BIN = { '_import/Images/map one.png': PNG, '_import/Docs/ticket.pdf': PNG2, '_import/logo.png': PNG };
  const prep = () => {
    const files: Record<string, string> = { ...FILES };
    for (const k of Object.keys(BIN)) delete files[k];
    return setup(files, BIN);
  };

  it('check reports what would be copied and what is missing, and writes nothing', async () => {
    const { store, index, vocab } = await prep();
    const before = await store.read('_import/Notes/Trip.md');
    const [trip] = await checkEntries(store, index, vocab, [{ path: '_import/Notes/Trip.md', folder: 'trips' }], '_import');
    expect(trip?.attachments).toEqual({ copy: 3, missing: ['nowhere.png'] });
    expect(trip?.warnings).toContain('points at nowhere.png, which is not in the vault, so it is left as it is');
    expect(await store.read('_import/Notes/Trip.md')).toBe(before);
    expect((await store.list()).some((f) => f.path.startsWith('_attachments/'))).toBe(false);
  });

  it('copies each file to the attachments folder once, points the note at it from its new folder, and leaves the originals', async () => {
    const { store, index } = await prep();
    const report = await applyEntries(
      store,
      index,
      [
        { path: '_import/Notes/Trip.md', folder: 'trips' },
        { path: '_import/Notes/Other.md', folder: 'trips' },
      ],
      { staging: '_import' },
    );
    expect(report.skipped).toEqual([]);
    expect(await store.read('trips/Trip.md')).toBe(
      '# Trip\n![map](../_attachments/map-one.png) and [map one.png](../_attachments/map-one.png) and [ticket](../_attachments/ticket.pdf) and ![Logo](../_attachments/logo.png)\nMissing: ![](../_import/Notes/nowhere.png)\n',
    );
    expect(await store.read('trips/Other.md')).toBe('Same picture: ![](../_attachments/map-one.png)\n');
    const files = (await store.list()).map((f) => f.path);
    expect(files.filter((f) => f.startsWith('_attachments/')).sort()).toEqual(['_attachments/logo.png', '_attachments/map-one.png', '_attachments/ticket.pdf']);
    expect(files).toEqual(expect.arrayContaining(['_import/Images/map one.png', '_import/Docs/ticket.pdf', '_import/logo.png']));
    expect(await store.readBinary('_attachments/map-one.png')).toEqual(PNG);
    // Nothing is left pointing at the staging folder, and no picture is reported missing.
    const after = new VaultIndex(store);
    await after.scan();
    expect([...after.notes.values()].flatMap((n) => n.embeds.map((e) => after.resolveEmbed(n, e.target)).filter((r) => !r)).length).toBe(1); // only nowhere.png
  });

  it('keeps a different file that has the same name, reuses an identical one, and runs again without changing anything more', async () => {
    const { store, index } = await setup(
      { 'a/One.md': 'A ![](logo.png)\n', 'b/Two.md': 'B ![](logo.png)\n', 'c/Three.md': 'C ![](logo.png)\n' },
      { 'a/logo.png': PNG, 'b/logo.png': PNG2, 'c/logo.png': PNG, '_attachments/logo.png': PNG },
    );
    const rows = ['a/One.md', 'b/Two.md', 'c/Three.md'].map((path) => ({ path }));
    await applyEntries(store, index, rows, { staging: 'a' });
    expect(await store.read('a/One.md')).toBe('A ![](../_attachments/logo.png)\n');
    expect(await store.read('b/Two.md')).toBe('B ![](../_attachments/logo-2.png)\n');
    expect(await store.read('c/Three.md')).toBe('C ![](../_attachments/logo.png)\n');
    const again = await applyEntries(store, index, rows, { staging: 'a' });
    expect(again.applied.every((a) => a.changes.length === 0)).toBe(true);
    expect(await store.read('b/Two.md')).toBe('B ![](../_attachments/logo-2.png)\n');
  });

  it('keeps line endings, and does nothing to files when attachments are turned off', async () => {
    const { store, index } = await setup({ '_import/A.md': 'x ![](p.png)\r\ny\r\n' }, { '_import/p.png': PNG });
    await applyEntries(store, index, [{ path: '_import/A.md' }], { staging: '_import', attachments: false });
    expect(await store.read('_import/A.md')).toBe('x ![](p.png)\r\ny\r\n');
    await applyEntries(store, index, [{ path: '_import/A.md' }], { staging: '_import' });
    expect(await store.read('_import/A.md')).toBe('x ![](../_attachments/p.png)\r\ny\r\n');
  });

  it('lists staged files no note points at', async () => {
    const { index } = await prep();
    const extra = new VaultIndex(new MemoryStorage({ '_import/N.md': '![](a.png)\n' }));
    await extra.scan();
    expect(unreferencedFiles(index, '_import', ['_import/Notes/Trip.md', '_import/Notes/Other.md'])).toEqual([]);
    expect(unreferencedFiles(index, '_import', ['_import/Notes/Other.md'])).toEqual(['_import/Docs/ticket.pdf', '_import/logo.png']);
  });
});
