import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { ConflictError } from '../src/storage';
import { isUntended } from '../src/note-kind';
import { parseNote } from '../src/parse';
import { planTend, retypeText, tendMany, tendNote, tendText } from '../src/tend';

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

describe('tendText', () => {
  it('adds a type to a note with no front matter, keeping its line endings and the rest byte for byte', () => {
    const r = tendText('# Hi\r\nbody\r\n', { type: 'person' }, { projects: [] });
    expect(r).toEqual({ changed: true, next: '---\r\ntype: person\r\n---\r\n# Hi\r\nbody\r\n' });
  });

  it('adds one line to existing front matter and keeps key order and comments', () => {
    const text = '---\ntitle: A\n# keep me\ntags: [x]\n---\nbody\n';
    const r = tendText(text, { type: 'note' }, { projects: [] });
    expect(r.next).toBe('---\ntitle: A\n# keep me\ntags: [x]\ntype: note\n---\nbody\n');
  });

  it('never overwrites a type the note already has, and refuses a type that is not a word', () => {
    expect(tendText('---\ntype: meeting\n---\n', { type: 'person' }, { type: 'meeting', projects: [] }).changed).toBe(false);
    expect(tendText('body', { type: 'two words' }, { projects: [] }).changed).toBe(false);
  });

  it('tending as a task also writes status: todo, but never over a status the note has', () => {
    expect(tendText('# Call\n', { type: 'task' }, { projects: [] }).next).toBe('---\ntype: task\nstatus: todo\n---\n# Call\n');
    const had = '---\nstatus: doing\n---\nbody\n';
    expect(tendText(had, { type: 'task' }, { projects: [] }).next).toBe('---\nstatus: doing\ntype: task\n---\nbody\n');
    expect(tendText('x', { type: 'note' }, { projects: [] }).next).not.toContain('status');
  });

  it('adds people to the people list, once each, without the @', () => {
    const once = tendText('body\n', { people: ['@dana', 'ken'] }, { projects: [] });
    expect(once.next).toBe('---\npeople: [dana, ken]\n---\nbody\n');
    expect(tendText(once.next, { people: ['Dana'] }, { projects: [] }).changed).toBe(false);
  });

  it('names a project once, whatever the capitals', () => {
    const once = tendText('body', { project: 'site' }, { projects: [] });
    expect(once.next).toBe('---\nproject: site\n---\nbody');
    expect(tendText(once.next, { project: 'SITE' }, { projects: ['site'] }).changed).toBe(false);
  });
});

describe('tendNote and tendMany', () => {
  const FILES = {
    'people/Ken.md': '# Ken\nVP of sales.\n',
    'meetings/Sync.md': 'Agenda\n',
    'typed.md': '---\ntype: topic\n---\nAlready said.\n',
  };

  it('writes only the added lines, moves nothing and leaves other files alone', async () => {
    const { store, index } = await setup(FILES);
    const r = await tendNote(store, index, 'people/Ken.md', { type: 'person' });
    expect(r).toMatchObject({ path: 'people/Ken.md', written: true });
    expect(await store.read('people/Ken.md')).toBe('---\ntype: person\n---\n# Ken\nVP of sales.\n');
    expect(await store.read('meetings/Sync.md')).toBe(FILES['meetings/Sync.md']);
    expect((await store.list()).map((f) => f.path).sort()).toEqual(Object.keys(FILES).sort());
    expect(index.notes.get('people/Ken.md')!.type).toBe('person');
  });

  it('a note tended as a task is listed in the tasks, not only typed', async () => {
    const { store, index } = await setup({ 'loose.md': '# Call Dana\n' });
    await tendNote(store, index, 'loose.md', { type: 'task' });
    expect(index.tasks().map((t) => t.path)).toEqual(['loose.md']);
  });

  it('is guarded by the modified time and refuses a file that changed after it was read', async () => {
    class Racing extends MemoryStorage {
      race = false;
      override async read(path: string): Promise<string> {
        const text = await super.read(path);
        if (this.race) {
          this.race = false;
          await super.write(path, 'Edited elsewhere.\n', (await super.stat(path)).mtime);
        }
        return text;
      }
    }
    const store = new Racing(FILES);
    const index = new VaultIndex(store);
    await index.scan();
    store.race = true;
    await expect(tendNote(store, index, 'people/Ken.md', { type: 'person' })).rejects.toBeInstanceOf(ConflictError);
    expect(await store.read('people/Ken.md')).toBe('Edited elsewhere.\n');
    await index.refreshFile('people/Ken.md');
    const r = await tendMany(store, index, ['people/Ken.md'], { type: 'person' });
    expect(r.done).toHaveLength(1); // once the index has the new text, tending goes through
  });

  it('tends many at once, skipping what already says what it is, and reports each change', async () => {
    const { store, index } = await setup(FILES);
    const plan = await planTend(store, index, Object.keys(FILES), { type: 'note' });
    expect(plan.total).toBe(3);
    expect(plan.items.map((i) => i.path).sort()).toEqual(['meetings/Sync.md', 'people/Ken.md']);
    expect(plan.items[0]).toMatchObject({ before: '# Ken', after: '---' });
    const r = await tendMany(store, index, Object.keys(FILES), { type: 'note' });
    expect(r.done.map((d) => d.path).sort()).toEqual(['meetings/Sync.md', 'people/Ken.md']);
    expect(r.skipped).toEqual([]);
    expect(await store.read('typed.md')).toBe(FILES['typed.md']);
    expect(await store.read('meetings/Sync.md')).toBe('---\ntype: note\n---\nAgenda\n');
  });

  it('plans without writing', async () => {
    const { store, index } = await setup(FILES);
    await planTend(store, index, ['people/Ken.md'], { type: 'person' });
    expect(await store.read('people/Ken.md')).toBe(FILES['people/Ken.md']);
  });
});

describe('saying what a note is from its Properties', () => {
  const quick = '---\ntitle: "2026-12-18 10:00"\ntype:\ncreated: 2026-12-18\nproject:\ntags: []\npeople: []\n---\n\nBody\n';
  const noteOf = (text: string) => parseNote('inbox/a.md', text, { mtime: 0, size: 0 });

  it('a quick note has an empty type line, and is still untended until one is chosen', () => {
    expect(isUntended(noteOf(quick))).toBe(true);
    expect(noteOf(quick).type).toBeUndefined();
    expect(isUntended(noteOf(retypeText(quick, 'note')))).toBe(false);
  });

  it('fills the empty type line in place and changes nothing else', () => {
    expect(retypeText(quick, 'meeting')).toBe(quick.replace('type:\n', 'type: meeting\n'));
  });

  it('replaces a type that is already there, and keeps line endings', () => {
    expect(retypeText('---\ntype: note\n---\nx', 'person')).toBe('---\ntype: person\n---\nx');
    expect(retypeText('---\r\ntype: note\r\n---\r\nx', 'topic')).toBe('---\r\ntype: topic\r\n---\r\nx');
  });

  it('makes a task a real task note by adding a status when it has none, and keeps the one it has', () => {
    const t = noteOf(retypeText(quick, 'task'));
    expect(t.fileTask?.status).toBe('todo');
    expect(retypeText('---\ntitle: A\nstatus: doing\n---\n', 'task')).toBe('---\ntitle: A\nstatus: doing\ntype: task\n---\n');
  });

  it('refuses anything that is not a plain word, and adds frontmatter to a note that has none', () => {
    expect(retypeText(quick, 'a b: c')).toBe(quick);
    expect(retypeText(quick, '')).toBe(quick);
    expect(retypeText('Just text', 'note')).toBe('---\ntype: note\n---\nJust text');
  });
});
