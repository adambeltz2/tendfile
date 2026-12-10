import { describe, expect, it } from 'vitest';
import { inboxItems } from '../src/inbox';
import { VaultIndex } from '../src/index';
import { inProjectFolderOnly, tendHints } from '../src/legacy-folders';
import { MemoryStorage } from '../src/memory-storage';
import { applyMove, planMove } from '../src/move';
import { isUntended, noteKind } from '../src/note-kind';
import { projectOfNote } from '../src/projects';
import { tendMany, tendNote } from '../src/tend';

/**
 * The acceptance test for "Tend what arrives": a vault brought in from outside, written the way other editors write it
 * (folders named people/, meetings/, tasks/, journal/, with and without front matter) and none of it saying what it is.
 * Everything must read as a plain note, be listed as untended, move nothing and write nothing until it is tended.
 */
const TODAY = '2026-12-10';
const OUTSIDE: Record<string, string> = {
  'people/Ken Moore.md': '# Ken Moore\nVP of sales.\n',
  'meetings/2026-12-03 sync.md': 'Agenda\n- [ ] Book the room\n',
  'tasks/Call Dana.md': '---\ntitle: Call Dana\nstatus: todo\n---\n',
  'topics/pricing.md': '# Pricing\n',
  'journal/2026-12-01.md': 'Dear diary\n',
  'inbox/scrap.md': 'a scrap',
  'projects/site/index.md': '---\ntitle: Website relaunch\ntype: project\nactive: true\n---\n',
  'projects/site/copy.md': '---\ntype: note\n---\nCopy for the site.\n',
  'deep/in/some/folder/loose.md': 'no front matter, no type\n',
  'obsidian/Daily.md': '---\naliases: [daily]\ntags: [x]\n---\nbody\n',
};

async function setup(files: Record<string, string> = OUTSIDE) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}
const snapshot = async (s: MemoryStorage) => Object.fromEntries(await Promise.all((await s.list()).map(async (f) => [f.path, await s.read(f.path)] as const)));

describe('files dropped in from outside', () => {
  it('read as plain notes: a folder name gives no kind, no task, no topic, no journal and no person', async () => {
    const { index } = await setup();
    for (const p of [
      'people/Ken Moore.md',
      'meetings/2026-12-03 sync.md',
      'topics/pricing.md',
      'journal/2026-12-01.md',
      'inbox/scrap.md',
      'deep/in/some/folder/loose.md',
      'obsidian/Daily.md',
    ])
      expect(noteKind(index.notes.get(p)!), p).toBe('note');
    expect(index.tasks().map((t) => t.title)).toEqual(['Book the room']); // only the inline checkbox; tasks/ makes no task file
    expect(index.notes.get('tasks/Call Dana.md')!.fileTask).toBeFalsy();
  });

  it('are listed as untended, wherever they sit, and typed or project notes are not', async () => {
    const { index } = await setup();
    const untended = [...index.notes.values()]
      .filter(isUntended)
      .map((n) => n.path)
      .sort();
    expect(untended).toEqual([
      'deep/in/some/folder/loose.md',
      'inbox/scrap.md',
      'journal/2026-12-01.md',
      'meetings/2026-12-03 sync.md',
      'obsidian/Daily.md',
      'people/Ken Moore.md',
      'tasks/Call Dana.md',
      'topics/pricing.md',
    ]);
    const inbox = inboxItems(index, TODAY).map((i) => i.path);
    for (const p of untended) expect(inbox, p).toContain(p);
    expect(inbox).not.toContain('projects/site/copy.md');
    expect(inbox).not.toContain('projects/site/index.md');
  });

  it('move nothing and write nothing: scanning, listing and suggesting leave every byte as it was', async () => {
    const { store, index } = await setup();
    const before = await snapshot(store);
    inboxItems(index, TODAY);
    tendHints(index);
    inProjectFolderOnly(index);
    await index.scan();
    expect(await snapshot(store)).toEqual(before);
  });

  it('get a suggestion from an old folder name, but it is only a suggestion', async () => {
    const { index } = await setup();
    const hints = tendHints(index);
    expect(hints.get('people/Ken Moore.md')).toMatchObject({ type: 'person' });
    expect(hints.get('meetings/2026-12-03 sync.md')).toMatchObject({ type: 'meeting' });
    expect(hints.get('journal/2026-12-01.md')).toMatchObject({ type: 'journal' });
    expect(hints.get('topics/pricing.md')).toMatchObject({ type: 'topic' });
    expect(hints.get('tasks/Call Dana.md')).toMatchObject({ type: 'task' });
    expect(hints.get('deep/in/some/folder/loose.md')).toBeUndefined();
    expect(hints.get('obsidian/Daily.md')).toBeUndefined();
  });

  it('are tended by writing the type line and nothing else, and stay tended after they move', async () => {
    const { store, index } = await setup();
    const before = await snapshot(store);
    const r = await tendNote(store, index, 'people/Ken Moore.md', { type: 'person' });
    expect(r.written).toBe(true);
    const after = await snapshot(store);
    expect(after['people/Ken Moore.md']).toBe('---\ntype: person\n---\n# Ken Moore\nVP of sales.\n');
    for (const p of Object.keys(before)) if (p !== 'people/Ken Moore.md') expect(after[p], p).toBe(before[p]);
    expect(isUntended(index.notes.get('people/Ken Moore.md')!)).toBe(false);
    expect(noteKind(index.notes.get('people/Ken Moore.md')!)).toBe('person');

    const plan = planMove(index, 'people/Ken Moore.md', 'elsewhere/at/all');
    await applyMove(store, index, plan, new Set(plan.inbound.map((e) => e.id)));
    const moved = index.notes.get('elsewhere/at/all/Ken Moore.md')!;
    expect(noteKind(moved)).toBe('person');
    expect(isUntended(moved)).toBe(false);
    expect(await store.read('elsewhere/at/all/Ken Moore.md')).toBe(after['people/Ken Moore.md']);
  });

  it('typed notes in a project folder that do not name it are offered a project: line, and nothing moves', async () => {
    const { store, index } = await setup();
    const found = inProjectFolderOnly(index).map((f) => [f.note.path, f.project]);
    expect(found).toEqual([['projects/site/copy.md', 'site']]);
    expect(projectOfNote(index, index.notes.get('projects/site/copy.md')!)).toBeUndefined(); // the folder alone does not make it belong
    await tendNote(store, index, 'projects/site/copy.md', { project: 'site' });
    expect(await store.read('projects/site/copy.md')).toBe('---\ntype: note\nproject: site\n---\nCopy for the site.\n');
    expect(projectOfNote(index, index.notes.get('projects/site/copy.md')!)?.name).toBe('site');
    expect(inProjectFolderOnly(index)).toEqual([]);
  });

  it('are tended many at once, one guarded write each', async () => {
    const { store, index } = await setup();
    const paths = [...index.notes.values()].filter((n) => n.path.startsWith('people/') || n.path.startsWith('meetings/')).map((n) => n.path);
    const r = await tendMany(store, index, paths, { type: 'note' });
    expect(r.done).toHaveLength(2);
    expect(r.skipped).toEqual([]);
    expect(inboxItems(index, TODAY).map((i) => i.path)).not.toContain('people/Ken Moore.md');
    expect(inboxItems(index, TODAY).map((i) => i.path)).toContain('topics/pricing.md');
  });
});

describe('moving a note changes only its path and the links to it', () => {
  const FILES: Record<string, string> = {
    'a/Note.md': '---\ntype: meeting\nproject: site\ntags: [x]\npinned: true\n---\nBody [[Other]]\n',
    'b/Other.md': '---\ntype: note\n---\nback to [[a/Note]]\n',
    'projects/site/index.md': '---\ntype: project\n---\n',
  };

  it('keeps the kind, the project and the pin, whichever folder it lands in', async () => {
    const { store, index } = await setup(FILES);
    const kind = noteKind(index.notes.get('a/Note.md')!);
    expect(kind).toBe('meeting');
    const project = projectOfNote(index, index.notes.get('a/Note.md')!)?.name;
    for (const dest of ['projects/site', 'people', 'z/y']) {
      const from = [...index.notes.keys()].find((k) => k.endsWith('/Note.md') && !k.startsWith('projects/site/index'))!;
      const plan = planMove(index, from, dest);
      await applyMove(store, index, plan, new Set(plan.inbound.map((e) => e.id)));
      const n = index.notes.get(plan.to)!;
      expect(noteKind(n), dest).toBe(kind);
      expect(projectOfNote(index, n)?.name, dest).toBe(project);
      expect(n.frontmatter.pinned, dest).toBe(true);
      expect(await store.read(plan.to)).toBe(FILES['a/Note.md']); // not one byte of the note itself changes
    }
  });
});

describe('project notes called index.md', () => {
  it('are found by their folder name in a link, and are not ambiguous with each other by title', async () => {
    const { index } = await setup({
      'projects/site/index.md': '---\ntype: project\n---\nBody\n',
      'projects/kitchen/index.md': '---\ntype: project\n---\nBody\n',
      'a.md': 'See [[site]] and [[kitchen]]',
    });
    const a = index.notes.get('a.md')!;
    expect(a.links.map((l) => index.resolveLink(a, l).path)).toEqual(['projects/site/index.md', 'projects/kitchen/index.md']);
  });
});
