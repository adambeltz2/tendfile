import { describe, expect, it } from 'vitest';
import { allFolderPaths, ancestorsOf, buildTree, visibleRows } from '../src/folder-tree';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

async function setup(files: Record<string, string>, folders: string[] = []) {
  const store = new MemoryStorage(files);
  for (const f of folders) await store.createFolder(f);
  const index = new VaultIndex(store);
  await index.scan();
  return index;
}
const FILES = {
  'top.md': '---\ntype: note\n---\nTop\n',
  'people/Ken.md': '---\ntype: person\n---\n# Ken\n',
  'people/Untyped.md': '# Untyped\n',
  'projects/site/index.md': '---\ntype: project\n---\n',
  'projects/site/deep/Note.md': '# Deep\n',
  'reference/a.md': '---\ntype: note\n---\n# A\n',
  '_attachments/pic.png': 'x',
  '.plainfile/history/x.md': 'hidden',
};
const labels = (rows: ReturnType<typeof visibleRows>) =>
  rows.map((r) => `${' '.repeat(r.level - 1)}${r.kind === 'folder' ? r.folder.name + '/' : r.note.title}`);

describe('buildTree', () => {
  it('has every visible folder, empty ones too, and counts the notes in each with those under it', async () => {
    const root = buildTree(await setup(FILES, ['empty', 'projects/site/ideas']));
    expect(root.folders.map((f) => f.name)).toEqual(['_attachments', 'empty', 'people', 'projects', 'reference']);
    const by = (p: string) => allFolderPaths(root).includes(p);
    expect(by('projects/site/ideas')).toBe(true);
    const projects = root.folders.find((f) => f.name === 'projects')!;
    expect(projects.count).toBe(2);
    expect(projects.folders[0]!.folders.map((f) => f.name)).toEqual(['deep', 'ideas']);
    expect(root.folders.find((f) => f.name === 'empty')!.count).toBe(0);
    expect(root.folders.find((f) => f.name === '_attachments')!.count).toBe(0);
    expect(root.count).toBe(6);
  });

  it('never shows hidden folders or the notes in them', async () => {
    const root = buildTree(await setup(FILES));
    expect(allFolderPaths(root).some((p) => p.startsWith('.'))).toBe(false);
    expect(root.count).toBe(6);
  });

  it('counts untended notes (no type), however deep, and a folder means nothing', async () => {
    const root = buildTree(await setup(FILES));
    expect(root.untended).toBe(2); // people/Untyped and projects/site/deep/Note; people/ makes nobody a person
    expect(root.folders.find((f) => f.name === 'people')!.untended).toBe(1);
    expect(root.folders.find((f) => f.name === 'projects')!.untended).toBe(1);
  });

  it('sorts folders by name and notes by title, numbers in order', async () => {
    const root = buildTree(
      await setup({ 'f/Note 10.md': '# Note 10\n', 'f/Note 2.md': '# Note 2\n', 'f/alpha.md': '# alpha\n', 'B/x.md': '#', 'a/x.md': '#' }),
    );
    expect(root.folders.map((f) => f.name)).toEqual(['a', 'B', 'f']);
    expect(root.folders.find((f) => f.name === 'f')!.notes.map((n) => n.title)).toEqual(['alpha', 'Note 2', 'Note 10']);
  });
});

describe('visibleRows', () => {
  it('shows the top of the vault with only the open folders expanded: folders first, then notes', async () => {
    const root = buildTree(await setup(FILES));
    expect(labels(visibleRows(root, new Set()))).toEqual(['_attachments/', 'people/', 'projects/', 'reference/', 'top']);
    expect(labels(visibleRows(root, new Set(['people', 'projects'])))).toEqual([
      '_attachments/',
      'people/',
      ' Ken',
      ' Untyped',
      'projects/',
      ' site/',
      'reference/',
      'top',
    ]);
    const open = new Set(allFolderPaths(root));
    expect(visibleRows(root, open).filter((r) => r.kind === 'note')).toHaveLength(6);
  });

  it('with Untended only, lists just the untended notes and the folders that hold them, all open', async () => {
    const root = buildTree(await setup(FILES));
    expect(labels(visibleRows(root, new Set(), true))).toEqual(['people/', ' Untyped', 'projects/', ' site/', '  deep/', '   Deep']);
  });
});

describe('ancestorsOf', () => {
  it('gives the folders above a path, shallowest first', () => {
    expect(ancestorsOf('a/b/c.md')).toEqual(['a', 'a/b']);
    expect(ancestorsOf('top.md')).toEqual([]);
  });
});
