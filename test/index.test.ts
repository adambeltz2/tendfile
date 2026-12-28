import { describe, expect, it } from 'vitest';
import { checkHealth, ignoreInHealth } from '../src/health';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { search, todayView } from '../src/query';

const vault = () =>
  new MemoryStorage({
    'projects/a/kickoff.md': '---\ntype: meeting\n---\n- [ ] Send logo @dana due:2026-11-23\nSee [[pricing-research]] and [[Dana]] and [[pricing-reserach]].',
    'projects/a/pricing-research.md': '---\ntags: [pricing]\n---\nCompetitors charge $12.',
    'people/dana.md': '---\naliases: [Dana]\n---\nBrand lead.',
    'projects/a/tasks/copy.md': '---\ntitle: Write copy\nstatus: doing\ntype: task\ndue: 2026-11-24\n---\n',
    'projects/b/index.md': 'dup name',
    'projects/a/index.md': 'dup name',
    '_attachments/used.png': 'x',
    '_attachments/unused.png': 'x',
  });

async function build(store = vault()) {
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

describe('VaultIndex', () => {
  it('scans notes and keeps non-markdown files for attachment checks', async () => {
    const { index } = await build();
    expect(index.notes.size).toBe(6);
    expect(index.files.has('_attachments/used.png')).toBe(true);
  });

  it('only re-parses files that changed', async () => {
    const { store, index } = await build();
    store.external('people/dana.md', 'Brand lead, updated.');
    const r = await index.scan();
    expect(r.changed).toEqual(['people/dana.md']);
    expect(r.unchanged).toBe(5);
  });

  it('resolves links by name, alias and path, and computes back-links', async () => {
    const { index } = await build();
    expect(index.backlinks('projects/a/pricing-research.md')).toEqual([{ from: 'projects/a/kickoff.md', line: 5 }]);
    expect(index.backlinks('people/dana.md')).toHaveLength(1); // via the alias [[Dana]]
  });

  it('spots a rename made outside the app by content hash, leaving old links unresolved until fixed', async () => {
    const { store, index } = await build();
    store.externalRemove('projects/a/pricing-research.md');
    store.external('projects/a/pricing-analysis.md', '---\ntags: [pricing]\n---\nCompetitors charge $12.');
    const r = await index.scan();
    expect(r.renamed).toEqual([{ from: 'projects/a/pricing-research.md', to: 'projects/a/pricing-analysis.md' }]);
    expect(index.backlinks('projects/a/pricing-analysis.md')).toEqual([]); // link text not yet fixed
  });

  it('merges file tasks and inline tasks in one list', async () => {
    const { index } = await build();
    const tasks = index.tasks();
    expect(tasks.map((t) => t.kind).sort()).toEqual(['file', 'inline']);
    expect(tasks.find((t) => t.kind === 'file')).toMatchObject({ title: 'Write copy', due: '2026-11-24', status: 'doing' });
  });
});

describe('todayView', () => {
  it('groups overdue, today and this week, and leaves out done and undated tasks', async () => {
    const { index } = await build();
    const v = todayView(index.tasks(), '2026-11-23');
    expect(v.today.map((t) => t.title)).toEqual(['Send logo']);
    expect(v.thisWeek.map((t) => t.title)).toEqual(['Write copy']);
    expect(todayView(index.tasks(), '2026-11-25').overdue).toHaveLength(2);
  });
});

describe('todayView keep', () => {
  it('keeps listed done tasks visible so a ticked task does not vanish', async () => {
    const { index } = await build();
    const tasks = index.tasks().map((t) => (t.title === 'Write copy' ? { ...t, done: true } : t));
    expect(todayView(tasks, '2026-11-23').thisWeek).toEqual([]);
    const id = tasks.find((t) => t.title === 'Write copy')!.id;
    expect(todayView(tasks, '2026-11-23', new Set([id])).thisWeek.map((t) => t.title)).toEqual(['Write copy']);
  });
});

describe('search', () => {
  it('combines words and operators across notes and tasks', async () => {
    const { index } = await build();
    expect(search(index, 'pricing').map((h) => h.path)).toContain('projects/a/pricing-research.md');
    expect(search(index, 'is:task due:<2026-11-24').map((h) => h.title)).toEqual(['Send logo']);
    expect(search(index, 'tag:pricing').map((h) => h.kind)).toEqual(['note']);
    expect(search(index, 'folder:people').map((h) => h.path)).toEqual(['people/dana.md']);
    expect(search(index, '@dana is:open').map((h) => h.title)).toEqual(['Send logo']);
  });
});

describe('checkHealth', () => {
  it('reports unresolved links with a suggestion, duplicates and unused attachments', async () => {
    const { index } = await build();
    const r = checkHealth(index);
    expect(r.unresolved).toEqual([
      {
        from: 'projects/a/kickoff.md',
        line: 5,
        target: 'pricing-reserach',
        kind: 'wiki',
        suggestion: 'pricing-research',
        suggestionPath: 'projects/a/pricing-research.md',
      },
    ]);
    expect(r.duplicates).toEqual([]); // every project folder has an index.md, so that name is expected to repeat
    expect(r.unusedAttachments).toEqual(['_attachments/unused.png', '_attachments/used.png']);
  });
});

import { levenshtein } from '../src/health';
describe('checkHealth: what is not a problem', () => {
  const files = {
    'a/notes.md': 'No links here, nothing at all.',
    'a/tagged.md': '---\ntags: [work]\n---\nNo links, but tagged.',
    'a/typed.md': '---\ntype: meeting\n---\nNo links, but typed.',
    'a/projnote.md': '---\nproject: site\n---\nNo links, but in a project.',
    'a/inline.md': 'Has a tag #work in the text.',
    'a/index.md': 'folder note',
    'b/index.md': 'folder note',
    'a/tasks/do-it.md': '---\nstatus: todo\ntype: task\n---\n',
    'a/scratch.md': '---\nhealth: ignore\n---\nSee [[nowhere]] and ![[gone.png]]',
    'b/scratch.md': 'a second note of that name\n',
  };
  it('only a note with no links, no tag, no project and no type is an orphan, and an index name may repeat', async () => {
    const { index } = await build(new MemoryStorage(files));
    const r = checkHealth(index);
    expect(r.orphans).toEqual(['a/notes.md', 'b/scratch.md']);
    expect(r.duplicates).toEqual([]); // a/scratch.md is ignored, so b/scratch.md is not a duplicate of it
  });
  it('a note that says health: ignore is left out of every check', async () => {
    const { index } = await build(new MemoryStorage(files));
    const r = checkHealth(index);
    expect(r.unresolved).toEqual([]);
    expect(r.missingEmbeds).toEqual([]);
    expect(r.orphans).not.toContain('a/scratch.md');
  });
  it('Ignore note writes one frontmatter line and nothing else, and the note then drops out of the report', async () => {
    const text = '# Title\nSee [[nowhere]].\n';
    const store = new MemoryStorage({ 'x.md': text });
    const { index } = await build(store);
    expect(checkHealth(index).unresolved).toHaveLength(1);
    const done = await ignoreInHealth(store, index, 'x.md');
    expect(done.written).toBe(true);
    expect(await store.read('x.md')).toBe('---\nhealth: ignore\n---\n' + text);
    expect(checkHealth(index).unresolved).toEqual([]);
    expect((await ignoreInHealth(store, index, 'x.md')).written).toBe(false);
  });
});

describe('health performance helpers', () => {
  it('bounded edit distance gives up early but agrees when the answer is within the bound', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('kitten', 'sitting', 3)).toBe(3);
    expect(levenshtein('kitten', 'sitting', 2)).toBe(3); // max + 1: too far
    expect(levenshtein('a', 'abcdef', 2)).toBe(3);
    expect(levenshtein('same', 'same', 0)).toBe(0);
  });

  it('a quick health count leaves out the suggestions but finds the same problems', async () => {
    const { index } = await build();
    const quick = checkHealth(index, { suggestions: false });
    const full = checkHealth(index);
    expect(quick.unresolved.map((u) => u.target)).toEqual(full.unresolved.map((u) => u.target));
    expect(quick.unresolved[0]!.suggestion).toBeUndefined();
    expect(full.unresolved[0]!.suggestion).toBe('pricing-research');
    expect(quick.duplicates).toEqual(full.duplicates);
    expect(quick.orphans).toEqual(full.orphans);
  });
});

describe('performance budget', () => {
  it('a quick health count on 3000 notes with broken links is fast, because it skips spelling suggestions', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 3000; i++) files[`n/note-${i}.md`] = `Links [[note-${(i + 1) % 3000}]] and [[missing-${i % 50}]] and [[note-${(i * 7) % 3000}]].`;
    const store = new MemoryStorage(files);
    const index = new VaultIndex(store);
    await index.scan();
    const t0 = performance.now();
    const quick = checkHealth(index, { suggestions: false });
    const ms = performance.now() - t0;
    expect(quick.unresolved.length).toBe(3000);
    expect(ms).toBeLessThan(1500); // typically tens of milliseconds; the old version with suggestions took many seconds
  });
});

describe('MemoryStorage clock', () => {
  it('can start at a real time, for the demo', async () => {
    const { MemoryStorage } = await import('../src/memory-storage');
    const start = Date.now() - 86400000;
    const s = new MemoryStorage({ 'a.md': 'x' }, { clockStart: start });
    const [e] = await s.list();
    expect(e!.mtime).toBeGreaterThan(start);
    expect(e!.mtime).toBeLessThan(Date.now());
  });
});

describe('tasks() is cached per change', () => {
  it('returns the same list until the index changes, then a fresh one', async () => {
    const { MemoryStorage } = await import('../src/memory-storage');
    const store = new MemoryStorage({ 'a.md': '- [ ] One\n' });
    const index = new VaultIndex(store);
    await index.scan();
    const first = index.tasks();
    expect(index.tasks()).toBe(first);
    expect(index.getTask(first[0]!.id)?.title).toBe('One');
    store.external('a.md', '- [ ] One\n- [ ] Two\n');
    await index.scan();
    const second = index.tasks();
    expect(second).not.toBe(first);
    expect(second.map((t) => t.title)).toEqual(['One', 'Two']);
  });
});

describe('checkHealth: links to files that are not notes', () => {
  const build2 = async (files: Record<string, string>, binaries: string[] = []) => {
    const storage = new MemoryStorage(files);
    for (const b of binaries) await storage.createBinary(b, new Uint8Array([1, 2, 3]));
    const index = new VaultIndex(storage);
    await index.scan();
    return index;
  };

  it('a plain link to a PDF is a use of it, so it is not listed as unused', async () => {
    const index = await build2({ 'a/n.md': 'See [ticket](../_attachments/ticket.pdf) and [[b]].\n', 'a/b.md': 'b\n' }, [
      '_attachments/ticket.pdf',
      '_attachments/loose.pdf',
    ]);
    const r = checkHealth(index);
    expect(r.unusedAttachments).toEqual(['_attachments/loose.pdf']);
    expect(r.missingEmbeds).toEqual([]);
  });

  it('a link to a file that is not there is reported, with the file that moved as the suggestion', async () => {
    const index = await build2({ 'a/n.md': 'Old [ticket](old/ticket.pdf)\n' }, ['_attachments/ticket.pdf']);
    const r = checkHealth(index);
    expect(r.missingEmbeds).toMatchObject([{ from: 'a/n.md', line: 1, target: 'old/ticket.pdf', suggestionPath: '_attachments/ticket.pdf' }]);
  });

  it('web addresses, page links and folders are not reported as missing files', async () => {
    const index = await build2({ 'n.md': '[a](https://x.com/a.pdf) [b](about.html) [c](example.com) [d](docs/)\n' });
    expect(checkHealth(index).missingEmbeds).toEqual([]);
  });
});
