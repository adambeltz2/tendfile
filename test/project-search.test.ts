import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { parseQuery, search, splitProjectTerms } from '../src/query';
import { MemoryStorage } from '../src/memory-storage';

const FILES: Record<string, string> = {
  'projects/website-relaunch/index.md': '---\ntitle: Website relaunch\nactive: true\n---\n# Website relaunch\n',
  'projects/website-relaunch/Launch checklist.md': '---\nproject: website-relaunch\n---\n# Launch checklist\n- [ ] Check the footer\n',
  'meetings/Kickoff.md': '---\ntype: meeting\nproject: Website relaunch\n---\n# Kickoff\n- [ ] Book the agency\n',
  'notes/Agency call.md': '---\nproject: website-relaunch\n---\n# Agency call\n',
  'notes/Elsewhere.md': '# Elsewhere\nNothing about the site. A plain note.\n- [ ] Mention +website-relaunch here\n',
  'notes/Other.md': '---\nproject: Tax 2026\n---\n# Other\n',
  'projects/tax/index.md': '---\ntitle: Tax 2026\nactive: true\n---\n# Tax 2026\n',
  'notes/Orphan.md': '---\nproject: Someday\n---\n# Orphan\n',
};

async function index(): Promise<VaultIndex> {
  const idx = new VaultIndex(new MemoryStorage(FILES));
  await idx.scan();
  return idx;
}
const notePaths = (hits: ReturnType<typeof search>): string[] =>
  hits
    .filter((h) => h.kind === 'note')
    .map((h) => h.path)
    .sort();

describe('project: in a search', () => {
  it('finds the notes whose project: names it, wherever they sit', async () => {
    const idx = await index();
    const hits = search(idx, 'project:website-relaunch');
    expect(notePaths(hits)).toEqual([
      'meetings/Kickoff.md',
      'notes/Agency call.md',
      'projects/website-relaunch/Launch checklist.md',
      'projects/website-relaunch/index.md',
    ]);
  });

  it('matches the title, with case and punctuation ignored, and a quoted value with a space', async () => {
    const idx = await index();
    const a = notePaths(search(idx, 'project:website-relaunch'));
    expect(notePaths(search(idx, 'project:"Website relaunch"'))).toEqual(a);
    expect(notePaths(search(idx, 'PROJECT:WEBSITE_RELAUNCH'))).toEqual(a);
  });

  it('finds the tasks of the project, including a task that names it with +name in another note', async () => {
    const idx = await index();
    const tasks = search(idx, 'project:website-relaunch is:open')
      .filter((h) => h.kind === 'task')
      .map((h) => h.title)
      .sort();
    expect(tasks).toEqual(['Book the agency', 'Check the footer', 'Mention here'].sort());
  });

  it('combines with words and other operators', async () => {
    const idx = await index();
    expect(notePaths(search(idx, 'project:website-relaunch type:meeting'))).toEqual(['meetings/Kickoff.md']);
    expect(notePaths(search(idx, 'project:website-relaunch call'))).toEqual(['notes/Agency call.md']);
  });

  it('does not mix up two projects, and a name with no project note still finds the notes that say it', async () => {
    const idx = await index();
    expect(notePaths(search(idx, 'project:"tax 2026"'))).toEqual(['notes/Other.md', 'projects/tax/index.md']);
    expect(notePaths(search(idx, 'project:someday'))).toEqual(['notes/Orphan.md']);
    expect(search(idx, 'project:nothing-like-this')).toEqual([]);
  });

  it('writes nothing: the files are as they were', async () => {
    const storage = new MemoryStorage(FILES);
    const idx = new VaultIndex(storage);
    await idx.scan();
    search(idx, 'project:website-relaunch');
    for (const [p, t] of Object.entries(FILES)) expect(await storage.read(p)).toBe(t);
  });
});

describe('reading the project term', () => {
  it('parseQuery keeps the value, quotes removed', () => {
    expect(parseQuery('project:"Website relaunch" is:open').projects).toEqual(['website relaunch']);
    expect(parseQuery('project:site').projects).toEqual(['site']);
    expect(parseQuery('project:').projects).toEqual([]);
  });

  it('splitProjectTerms takes project terms out of a filter box and leaves the rest', () => {
    expect(splitProjectTerms('kick project:site')).toEqual({ rest: 'kick', projects: ['site'] });
    expect(splitProjectTerms('project:"Tax 2026"')).toEqual({ rest: '', projects: ['Tax 2026'] });
    expect(splitProjectTerms('ref/')).toEqual({ rest: 'ref/', projects: [] });
  });
});
