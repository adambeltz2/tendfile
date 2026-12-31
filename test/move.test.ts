import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { applyMove, applyMoveMany, cleanFolder, duplicateNote, folderList, planMove, planMoveMany, relativePath } from '../src/move';

async function setup(files: Record<string, string>) {
  const storage = new MemoryStorage(files);
  const index = new VaultIndex(storage);
  await index.scan();
  return { storage, index };
}
const all = (p: { inbound: { id: string }[] }) => new Set(p.inbound.map((e) => e.id));

describe('helpers', () => {
  it('relativePath and cleanFolder', () => {
    expect(relativePath('a/b', 'a/c/x.md')).toBe('../c/x.md');
    expect(relativePath('', 'x/y.md')).toBe('x/y.md');
    expect(relativePath('a', 'a/x.md')).toBe('x.md');
    expect(relativePath('a/b', '_att/i.png')).toBe('../../_att/i.png');
    expect(cleanFolder(' /projects//site/ ')).toBe('projects/site');
    expect(() => cleanFolder('../x')).toThrow();
    expect(() => cleanFolder('.hidden')).toThrow();
  });
  it('folderList counts notes and includes parents', async () => {
    const { index } = await setup({ 'a/b/n.md': 'x', 'a/m.md': 'y', 'top.md': 'z' });
    expect(folderList(index)).toEqual([
      { folder: 'a', notes: 1 },
      { folder: 'a/b', notes: 1 },
    ]);
  });
});

describe('planMove and applyMove', () => {
  const FILES = {
    'inbox/note.md': '---\ntitle: Note\n---\nSee [other](../ref/other.md) and ![img](../_att/i.png) and [[ref/other]].\r\n- [ ] A task due:2026-11-30\n',
    'ref/other.md': 'Other',
    '_att/i.png': 'png',
    'a.md': 'Plain [[note]] and path [[inbox/note]] and md [x](inbox/note.md#top) end',
    'b/c.md': 'Relative [n](../inbox/note.md) here',
  };

  it('rewrites only links that would break, and keeps the rest of every file byte for byte', async () => {
    const { storage, index } = await setup(FILES);
    const plan = planMove(index, 'inbox/note.md', 'projects/site');
    expect(plan.to).toBe('projects/site/note.md');
    expect(plan.inbound.map((e) => [e.path, e.after])).toEqual([
      ['a.md', 'Plain [[note]] and path [[projects/site/note]] and md [x](projects/site/note.md#top) end'],
      ['b/c.md', 'Relative [n](../projects/site/note.md) here'],
    ]);
    expect(plan.outbound.map((e) => e.after)).toEqual(['See [other](../../ref/other.md) and ![img](../../_att/i.png) and [[ref/other]].']);
    await applyMove(storage, index, plan, all(plan));
    expect(await storage.read('projects/site/note.md')).toBe(
      '---\ntitle: Note\n---\nSee [other](../../ref/other.md) and ![img](../../_att/i.png) and [[ref/other]].\r\n- [ ] A task due:2026-11-30\n',
    );
    await expect(storage.read('inbox/note.md')).rejects.toBeDefined();
    expect(await storage.read('a.md')).toBe('Plain [[note]] and path [[projects/site/note]] and md [x](projects/site/note.md#top) end');
    expect(await storage.read('ref/other.md')).toBe('Other');
    expect(index.notes.has('projects/site/note.md')).toBe(true);
    // Every link still resolves.
    expect(
      index
        .backlinks('projects/site/note.md')
        .map((b) => b.from)
        .sort(),
    ).toEqual(['a.md', 'a.md', 'a.md', 'b/c.md']);
  });

  it("moving a note leaves a draw.io diagram where it is and rewrites the note's link to it", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" content="&lt;mxfile/&gt;"/>';
    const { storage, index } = await setup({ 'inbox/n.md': 'Flow\n\n![Flow](../_attachments/flow.drawio.svg)\n', '_attachments/flow.drawio.svg': svg });
    const plan = planMove(index, 'inbox/n.md', 'projects/site');
    expect(plan.outbound.map((e) => e.after)).toEqual(['![Flow](../../_attachments/flow.drawio.svg)']);
    await applyMove(storage, index, plan, all(plan));
    expect(await storage.read('projects/site/n.md')).toBe('Flow\n\n![Flow](../../_attachments/flow.drawio.svg)\n');
    expect(await storage.read('_attachments/flow.drawio.svg')).toBe(svg); // the diagram itself is untouched
    expect(index.resolveEmbed(index.notes.get('projects/site/n.md')!, '../../_attachments/flow.drawio.svg')).toBe('_attachments/flow.drawio.svg');
  });
  it('uses full paths for plain name links when the name is shared with another note', async () => {
    const { index } = await setup({ 'x/n.md': 'N', 'y/n.md': 'N2', 'link.md': 'Go [[x/n]] or [[n]]' });
    const plan = planMove(index, 'x/n.md', 'z');
    expect(plan.inbound[0]!.after).toBe('Go [[z/n]] or [[n]]');
  });

  it('undo is a move back, and refuses what it must', async () => {
    const { storage, index } = await setup(FILES);
    const plan = planMove(index, 'inbox/note.md', 'projects/site');
    await applyMove(storage, index, plan, all(plan));
    const back = planMove(index, 'projects/site/note.md', 'inbox');
    await applyMove(storage, index, back, all(back));
    expect(await storage.read('inbox/note.md')).toBe(FILES['inbox/note.md']);
    expect(await storage.read('b/c.md')).toBe(FILES['b/c.md']);
    expect(() => planMove(index, 'inbox/note.md', 'inbox')).toThrow('already in that folder');
    await storage.create('ref/note.md', 'taken');
    await index.scan();
    expect(() => planMove(index, 'inbox/note.md', 'ref')).toThrow('already exists');
    expect(() => planMove(index, 'nope.md', 'ref')).toThrow('No such note');
  });

  it('a link edit that no longer matches stops the move before anything is removed', async () => {
    const { storage, index } = await setup(FILES);
    const plan = planMove(index, 'inbox/note.md', 'projects/site');
    storage.external('a.md', 'changed under us [[inbox/note]]');
    await expect(applyMove(storage, index, plan, all(plan))).rejects.toBeDefined();
    expect(await storage.read('inbox/note.md')).toBe(FILES['inbox/note.md']);
  });

  it('moves to the vault root', async () => {
    const { storage, index } = await setup({ 'a/n.md': 'N' });
    const plan = planMove(index, 'a/n.md', '');
    expect(plan.to).toBe('n.md');
    await applyMove(storage, index, plan, new Set());
    expect(await storage.read('n.md')).toBe('N');
  });
});

describe('duplicateNote', () => {
  it('copies the content exactly beside the original, with a free name', async () => {
    const { storage, index } = await setup({ 'a/n.md': '---\ntitle: N\n---\r\nbody\n' });
    expect(await duplicateNote(storage, index, 'a/n.md')).toBe('a/n copy.md');
    expect(await duplicateNote(storage, index, 'a/n.md')).toBe('a/n copy 2.md');
    expect(await storage.read('a/n copy 2.md')).toBe('---\ntitle: "N copy"\n---\r\nbody\n');
    await storage.create('b/plain.md', 'no frontmatter\r\n');
    await index.scan();
    expect(await duplicateNote(storage, index, 'b/plain.md')).toBe('b/plain copy.md');
    expect(await storage.read('b/plain copy.md')).toBe('no frontmatter\r\n');
  });
});

describe('history follows a note', () => {
  it('moves saved versions with the note on a move and on a rename', async () => {
    const { storage, index } = await setup({ 'a/note.md': 'now\n' });
    const { snapshot, listVersions } = await import('../src/history');
    await snapshot(storage, 'a/note.md', 'old one\n', '2026-11-20T10-00-00');
    await snapshot(storage, 'a/note.md', 'old two\n', '2026-11-20T11-00-00');
    const plan = planMove(index, 'a/note.md', 'b');
    await applyMove(storage, index, plan, all(plan));
    expect((await listVersions(storage, 'b/note.md')).map((v) => v.stamp)).toEqual(['2026-11-20T11-00-00', '2026-11-20T10-00-00']);
    expect(await listVersions(storage, 'a/note.md')).toEqual([]);
    expect(await storage.read((await listVersions(storage, 'b/note.md'))[0]!.path)).toBe('old two\n');

    const { planRename, applyRename } = await import('../src/rename');
    const rp = planRename(index, 'b/note.md', 'renamed');
    await applyRename(storage, index, rp, { include: new Set(rp.edits.map((e) => e.id)), keepAlias: false });
    expect((await listVersions(storage, 'b/renamed.md')).length).toBe(2);
    expect(await listVersions(storage, 'b/note.md')).toEqual([]);
  });
});

describe('moving a note that links to a file', () => {
  it('re-points a plain file link (not only a picture) from the new folder', async () => {
    const { storage, index } = await setup({ 'a/n.md': 'Ticket [t](../_attachments/ticket.pdf) and ![p](../_attachments/p.png)\n' });
    await storage.createBinary('_attachments/ticket.pdf', new Uint8Array([1]));
    await storage.createBinary('_attachments/p.png', new Uint8Array([2]));
    await index.scan();
    const plan = planMove(index, 'a/n.md', 'x/y');
    expect(plan.outbound.map((e) => e.after)).toEqual(['Ticket [t](../../_attachments/ticket.pdf) and ![p](../../_attachments/p.png)']);
    await applyMove(storage, index, plan, all(plan));
    expect(await storage.read('x/y/n.md')).toBe('Ticket [t](../../_attachments/ticket.pdf) and ![p](../../_attachments/p.png)\n');
  });
});

describe('planMoveMany and applyMoveMany', () => {
  const FILES = {
    'inbox/a.md': 'A links to [b](b.md) and [[c]]\n',
    'inbox/b.md': 'B links back to [a](a.md)\n',
    'inbox/c.md': 'C\n',
    'ref/c.md': 'Other c\n',
    'top.md': 'Top: [a](inbox/a.md) and [[inbox/b]]\n',
    'dest/a.md': 'already here\n',
  };

  it('plans each note on its own and says which cannot move and why', async () => {
    const { index } = await setup(FILES);
    const plan = planMoveMany(index, ['inbox/a.md', 'inbox/b.md', 'inbox/c.md', 'ref/c.md', 'missing.md'], 'dest');
    expect(plan.plans.map((p) => p.to)).toEqual(['dest/b.md', 'dest/c.md']);
    expect(plan.skipped.map((s) => s.path)).toEqual(['inbox/a.md', 'ref/c.md', 'missing.md']);
    expect(plan.skipped[0]!.reason).toMatch(/already exists/);
    expect(plan.skipped[1]!.reason).toMatch(/also called c\.md/);
    expect(plan.links).toBeGreaterThan(0);
  });

  it('moves them all, keeps links between them working, and touches nothing else', async () => {
    const { storage, index } = await setup(FILES);
    const r = await applyMoveMany(storage, index, ['inbox/b.md', 'inbox/c.md'], 'archive/2026');
    expect(r.failed).toBeUndefined();
    expect(r.moved).toEqual([
      { from: 'inbox/b.md', to: 'archive/2026/b.md' },
      { from: 'inbox/c.md', to: 'archive/2026/c.md' },
    ]);
    expect([...index.files].sort()).toEqual(['archive/2026/b.md', 'archive/2026/c.md', 'dest/a.md', 'inbox/a.md', 'ref/c.md', 'top.md']);
    expect(await storage.read('archive/2026/b.md')).toBe('B links back to [a](../../inbox/a.md)\n');
    expect(await storage.read('inbox/a.md')).toBe('A links to [b](../archive/2026/b.md) and [[archive/2026/c]]\n'); // ref/c.md has the same name, so a plain [[c]] is made explicit
    expect(await storage.read('top.md')).toBe('Top: [a](inbox/a.md) and [[archive/2026/b]]\n');
    expect(await storage.read('archive/2026/c.md')).toBe('C\n');
    expect(await storage.read('dest/a.md')).toBe('already here\n');
  });

  it('stops at the first failure and says where, leaving what already moved', async () => {
    const { storage, index } = await setup(FILES);
    const r = await applyMoveMany(storage, index, ['inbox/b.md', 'inbox/a.md', 'inbox/c.md'], 'dest');
    expect(r.moved).toEqual([{ from: 'inbox/b.md', to: 'dest/b.md' }]);
    expect(r.failed?.path).toBe('inbox/a.md');
    expect(r.failed?.error).toMatch(/already exists/);
    expect(await storage.read('inbox/c.md')).toBe('C\n');
  });
});
