import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { addInlineTask } from '../src/inline-capture';
import { createShare } from '../src/share';
import { makeJournalWithRollover, planRollover } from '../src/rollover';
import { applyTagChange, planTagChange } from '../src/tag-manager';
import { applyBulk } from '../src/bulk';
import { findMentions, planMentionLink } from '../src/mentions';
import { BUILT_IN } from '../src/templates';
import { VaultIndex } from '../src/index';
import { DropboxStorage } from '../src/dropbox-storage';
import { addTaskNote } from '../src/capture';
import { setPriority } from '../src/home';
import { buildPeople } from '../src/people';
import { applyPersonRename, planPersonRename, undoPersonRename } from '../src/people-rename';
import { MemoryStorage } from '../src/memory-storage';
import { applyMove, planMove } from '../src/move';
import { tendNote } from '../src/tend';
import { isUntended } from '../src/note-kind';
import { NodeStorage } from '../src/node-storage';
import { planDelete, deleteNote } from '../src/delete';
import { applyFolderMove, planFolderMove } from '../src/folder-move';
import { applyRename, planRename } from '../src/rename';
import { ConflictError, ExistsError, type VaultStorage } from '../src/storage';
import { makeNextMeeting, meetingTemplate } from '../src/meetings';
import { makeTaskNote, syncTaskLinks } from '../src/tasklink';
import { setTaskDone, setTaskStatus } from '../src/writeback';
import { FakeDropbox } from './helpers/fake-dropbox';

async function folders(s: VaultStorage): Promise<string[]> {
  let got: string[] = [];
  await s.list({ onFolders: (f) => (got = f) });
  return [...got].sort();
}

/**
 * The storage contract. Every adapter (in memory, a folder on disk, the browser's folder access, and
 * any future cloud adapter, such as Google Drive) must pass these same tests, so the parser, index
 * and write-back code can rely on it. To add an adapter, add one line to ADAPTERS.
 */
interface Adapter {
  name: string;
  make: (files: Record<string, string>) => Promise<VaultStorage>;
}

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

const ADAPTERS: Adapter[] = [
  { name: 'MemoryStorage', make: async (files) => new MemoryStorage(files) },
  {
    name: 'NodeStorage (a real folder)',
    make: async (files) => {
      const root = await mkdtemp(join(tmpdir(), 'plainfile-contract-'));
      dirs.push(root);
      const s = new NodeStorage(root);
      for (const [p, t] of Object.entries(files)) await s.create(p, t);
      return s;
    },
  },
  {
    name: 'DropboxStorage (the whole Dropbox)',
    make: async (files) => {
      const fake = new FakeDropbox();
      const s = new DropboxStorage({ getToken: async () => 'good', fetch: fake.fetch });
      for (const [p, t] of Object.entries(files)) await s.create(p, t);
      return s;
    },
  },
  {
    name: 'DropboxStorage (a folder inside Dropbox)',
    make: async (files) => {
      const fake = new FakeDropbox();
      fake.seed({ 'Other/keep.md': 'not in the vault', 'Vault2/x.md': 'neither' });
      const s = new DropboxStorage({ getToken: async () => 'good', root: '/Notes/Vault', fetch: fake.fetch });
      for (const [p, t] of Object.entries(files)) await s.create(p, t);
      return s;
    },
  },
];

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 15));

for (const { name, make } of ADAPTERS) {
  describe(`storage contract: ${name}`, () => {
    it('creates files and folders, reads them back exactly, and reports size and mtime', async () => {
      const s = await make({});
      const e = await s.create('a/b/new note.md', '---\r\ntitle: Ünï\r\n---\r\nline\n');
      expect(e.path).toBe('a/b/new note.md');
      expect(await s.read('a/b/new note.md')).toBe('---\r\ntitle: Ünï\r\n---\r\nline\n');
      const st = await s.stat('a/b/new note.md');
      expect(st.mtime).toBe(e.mtime);
      expect(st.size).toBeGreaterThan(0);
    });

    it('refuses to create over an existing file and leaves it alone', async () => {
      const s = await make({ 'x.md': 'one' });
      await expect(s.create('x.md', 'two')).rejects.toBeInstanceOf(ExistsError);
      expect(await s.read('x.md')).toBe('one');
    });

    it('write replaces content and changes the mtime', async () => {
      const s = await make({ 'x.md': 'one' });
      const before = await s.stat('x.md');
      await tick();
      const after = await s.write('x.md', 'two', before.mtime);
      expect(await s.read('x.md')).toBe('two');
      expect(after.mtime).not.toBe(before.mtime);
      expect((await s.stat('x.md')).mtime).toBe(after.mtime);
    });

    it('write with a stale mtime throws ConflictError and changes nothing', async () => {
      const s = await make({ 'x.md': 'one' });
      const first = await s.stat('x.md');
      await tick();
      await s.write('x.md', 'changed elsewhere', first.mtime);
      await expect(s.write('x.md', 'mine', first.mtime)).rejects.toBeInstanceOf(ConflictError);
      expect(await s.read('x.md')).toBe('changed elsewhere');
    });

    it('remove checks the mtime, then deletes', async () => {
      const s = await make({ 'x.md': 'one' });
      const first = await s.stat('x.md');
      await tick();
      await s.write('x.md', 'two', first.mtime);
      await expect(s.remove('x.md', first.mtime)).rejects.toBeInstanceOf(ConflictError);
      expect(await s.read('x.md')).toBe('two');
      await s.remove('x.md', (await s.stat('x.md')).mtime);
      await expect(s.stat('x.md')).rejects.toBeDefined();
    });

    it('stores and returns bytes exactly, refuses to overwrite, and lists the file with its size', async () => {
      const s = await make({});
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 128, 10, 13, 0, 1]);
      const e = await s.createBinary('_attachments/a/pic.png', png);
      expect(e.size).toBe(png.length);
      expect([...(await s.readBinary('_attachments/a/pic.png'))]).toEqual([...png]);
      await expect(s.createBinary('_attachments/a/pic.png', new Uint8Array([1]))).rejects.toBeInstanceOf(ExistsError);
      expect([...(await s.readBinary('_attachments/a/pic.png'))]).toEqual([...png]);
      expect((await s.list()).find((f) => f.path === '_attachments/a/pic.png')?.size).toBe(png.length);
    });

    it('lists every visible file with forward slashes, skipping hidden folders, however deep', async () => {
      const deep = 'l1/l2/l3/l4/l5/l6/l7/l8/l9/l10/l11/l12/deep.md';
      const s = await make({ 'top.md': 'a', 'f/n.md': 'b', [deep]: 'c', 'img/p.png': 'x', '.plainfile/h.md': 'hidden', '.git/x': 'hidden' });
      const paths = (await s.list()).map((f) => f.path).sort();
      expect(paths).toEqual(['f/n.md', 'img/p.png', deep, 'top.md'].sort());
    });

    it('listDir returns direct children including hidden folders, and nothing for a missing folder', async () => {
      const s = await make({ '.plainfile/trash/a.md': 'x', '.plainfile/trash/b.md': 'y', '.plainfile/other.md': 'z' });
      expect((await s.listDir('.plainfile/trash')).map((f) => f.path).sort()).toEqual(['.plainfile/trash/a.md', '.plainfile/trash/b.md']);
      expect(await s.listDir('nope/nothing')).toEqual([]);
    });

    it('createFolder makes an empty folder that is listed, makes parents, and is fine to repeat', async () => {
      const s = await make({ 'a/n.md': 'x' });
      await s.createFolder('b/c/d');
      await s.createFolder('b/c/d');
      expect(await folders(s)).toEqual(['a', 'b', 'b/c', 'b/c/d']);
      expect((await s.list()).map((f) => f.path)).toEqual(['a/n.md']); // no file was made
    });

    it('createFolder refuses a name a file already has, and leaves the file alone', async () => {
      const s = await make({ 'a.md': 'x', 'f/n.md': 'y' });
      await expect(s.createFolder('a.md')).rejects.toBeInstanceOf(ExistsError);
      await expect(s.createFolder('f/n.md/inside')).rejects.toBeInstanceOf(ExistsError);
      expect(await s.read('a.md')).toBe('x');
    });

    it('lists folders without hidden ones, and a folder stays after its last file is removed', async () => {
      const s = await make({ 'keep/one.md': 'a', '.plainfile/h.md': 'hidden', '.git/x': 'hidden' });
      await s.createFolder('.hidden-empty');
      await s.createFolder('empty');
      expect(await folders(s)).toEqual(['empty', 'keep']);
      await s.remove('keep/one.md', (await s.stat('keep/one.md')).mtime);
      expect(await folders(s)).toEqual(['empty', 'keep']);
    });

    it('a file made inside a new folder keeps the folder, and a folder made by create is listed', async () => {
      const s = await make({});
      await s.createFolder('x');
      await s.create('x/y/z.md', 'n');
      expect(await folders(s)).toEqual(['x', 'x/y']);
    });

    it('list stays accurate after changes made through the interface', async () => {
      const s = await make({ 'a.md': '1' });
      await s.create('b/c.md', '2');
      await s.remove('a.md', (await s.stat('a.md')).mtime);
      expect((await s.list()).map((f) => f.path)).toEqual(['b/c.md']);
    });
  });

  /**
   * The same user actions on every adapter must leave exactly the same files. This is the safety net for
   * the whole app: any adapter, now or later, behaves like the others, byte for byte.
   */
  describe(`end to end on ${name}`, () => {
    const FILES = {
      'inbox/Kickoff.md': '---\ntitle: Kickoff\n---\n- [ ] Send logos @dana due:2026-11-23\nSee [[Other]] and [r](../ref/Other.md)\r\n',
      'ref/Other.md': '# Other\nback to [[inbox/Kickoff]]\n',
      'plain.md': 'plain [[Kickoff]]',
    };
    async function tree(s: VaultStorage): Promise<Record<string, string>> {
      const out: Record<string, string> = {};
      for (const f of await s.list()) out[f.path] = await s.read(f.path);
      return out;
    }

    it('tick a task, rename, move and delete leave the expected files and nothing else', async () => {
      const s = await make(FILES);
      const index = new VaultIndex(s);
      await index.scan();

      await setTaskDone(s, index, 'inbox/Kickoff.md:4', true);
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [x] Send logos @dana due:2026-11-23');
      expect(await s.read('ref/Other.md')).toBe(FILES['ref/Other.md']);

      const made = await addTaskNote(s, index, { title: 'Contract task', due: '2026-11-30', created: '2026-11-21' });
      expect(await s.read(made.path)).toBe(
        '---\ntitle: Contract task\nstatus: todo\ntype: task\ndue: 2026-11-30\ncreated: 2026-11-21\ntags: []\npeople: []\n---\n\n',
      );
      await setTaskDone(s, index, made.taskId, true);
      expect((await s.read(made.path)).split('\n')[2]).toBe('status: done');

      // A priority is one piece of text on the line, and in a task note one frontmatter value.
      const logos = index.tasks().find((t) => t.title === 'Send logos')!;
      await setPriority(s, index, logos, 'A');
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [x] (A) Send logos @dana due:2026-11-23');
      await setPriority(s, index, index.getTask(made.taskId)!, 'B');
      expect(await s.read(made.path)).toContain('people: []\npriority: B\n---');
      await setPriority(s, index, index.getTask(made.taskId)!, null);
      await setPriority(
        s,
        index,
        index.tasks().find((t) => t.title === 'Send logos')!,
        null,
      );
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [x] Send logos @dana due:2026-11-23');
      expect((await s.read(made.path)).includes('priority')).toBe(false);

      // Renaming a person rewrites the @mention on that one line, and Undo puts it back.
      const rp = await planPersonRename(s, index, buildPeople(index, '2026-11-23'), 'dana', 'Dana Lee');
      await applyPersonRename(s, index, rp, { keepAlias: false });
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [x] Send logos @Dana-Lee due:2026-11-23');
      await undoPersonRename(s, index, rp);
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [x] Send logos @dana due:2026-11-23');

      // A status on a checkbox line is one word on that line; ticking removes it again.
      const logos2 = index.tasks().find((t) => t.title === 'Send logos')!;
      await setTaskStatus(s, index, logos2.id, 'doing');
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [ ] Send logos @dana due:2026-11-23 status:doing');
      await setTaskDone(s, index, logos2.id, true);
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [x] Send logos @dana due:2026-11-23');

      // Finishing a task records the day on the same line (and in a task note's frontmatter); reopening removes it.
      await setTaskDone(s, index, logos2.id, false, { completedOn: '2026-11-23' });
      await setTaskDone(s, index, logos2.id, true, { completedOn: '2026-11-23' });
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [x] Send logos @dana due:2026-11-23 done:2026-11-23');
      await setTaskDone(s, index, logos2.id, false, { completedOn: '2026-11-23' });
      await setTaskDone(s, index, logos2.id, true);
      expect((await s.read('inbox/Kickoff.md')).split('\n')[3]).toBe('- [x] Send logos @dana due:2026-11-23');
      const doneAt = await addTaskNote(s, index, { title: 'Dated task', created: '2026-11-21' });
      await setTaskDone(s, index, doneAt.taskId, true, { completedOn: '2026-11-23' });
      expect(await s.read(doneAt.path)).toContain('status: done\n');
      expect(await s.read(doneAt.path)).toContain('completed: 2026-11-23\n');
      await setTaskDone(s, index, doneAt.taskId, false, { completedOn: '2026-11-23' });
      expect((await s.read(doneAt.path)).includes('completed')).toBe(false);
      await s.remove(doneAt.path, (await s.stat(doneAt.path)).mtime);
      await index.scan();

      // A task line made into its own note leaves a link, and ticking either one ticks both (the same files on every adapter).
      await s.create('link.md', '# Plan\n- [ ] Link me due:2026-11-25\n');
      await index.refreshFile('link.md');
      const own = await makeTaskNote(s, index, 'link.md:2', '2026-11-24');
      expect(await s.read('link.md')).toBe('# Plan\n- [ ] [[Link me]]\n');
      expect(await s.read(own.path)).toBe(
        '---\ntitle: Link me\nstatus: todo\ntype: task\ndue: 2026-11-25\ncreated: 2026-11-24\nsource: "[[link]]"\ntags: []\npeople: []\n---\n\n',
      );
      await setTaskDone(s, index, own.taskId, true);
      expect((await syncTaskLinks(s, index)).changes).toHaveLength(1);
      expect(await s.read('link.md')).toBe('# Plan\n- [x] [[Link me]]\n');
      expect((await s.read(own.path)).split('\n')[2]).toBe('status: done');
      await s.remove('link.md', (await s.stat('link.md')).mtime);
      await s.remove(own.path, (await s.stat(own.path)).mtime);
      await index.scan();

      // The next meeting is a new dated note that links back, with its open action carried as a task note (the same files on every adapter).
      await s.create(
        'meetings/2026-11-23 Sync.md',
        '---\ntitle: Sync\ntype: meeting\ndate: 2026-11-23\npeople: [ken]\n---\n## Agenda\n- \n\n## Action items\n- [ ] Book the room due:2026-11-27\n',
      );
      await index.refreshFile('meetings/2026-11-23 Sync.md');
      const next = await makeNextMeeting(
        s,
        index,
        'meetings/2026-11-23 Sync.md',
        { date: '2026-11-30', topics: [], actions: ['meetings/2026-11-23 Sync.md:11'] },
        '2026-11-24',
        meetingTemplate(undefined),
      );
      expect(next.path).toBe('meetings/2026-11-30 Sync.md');
      expect(await s.read(next.path)).toContain('previous: "[[2026-11-23 Sync]]"');
      expect(await s.read(next.path)).toContain('- [ ] [[Book the room]]');
      expect(await s.read('meetings/2026-11-23 Sync.md')).toContain('- [ ] [[Book the room]]');
      for (const p of ['meetings/2026-11-23 Sync.md', next.path, 'tasks/Book the room.md']) await s.remove(p, (await s.stat(p)).mtime);
      await index.scan();

      // Finishing a repeating task adds its next copy just below it, and unticking takes that copy away.
      await s.create('rep.md', '- [ ] Team sync due:2026-11-24 rec:1w\n');
      await index.refreshFile('rep.md');
      const rep = index.tasks().find((t) => t.title === 'Team sync')!;
      await setTaskDone(s, index, rep.id, true, { completedOn: '2026-11-24' });
      expect(await s.read('rep.md')).toBe('- [x] Team sync due:2026-11-24 rec:1w done:2026-11-24\n- [ ] Team sync due:2026-12-01 rec:1w\n');
      await setTaskDone(s, index, rep.id, false, { completedOn: '2026-11-24' });
      expect(await s.read('rep.md')).toBe('- [ ] Team sync due:2026-11-24 rec:1w\n');
      await s.remove('rep.md', (await s.stat('rep.md')).mtime);
      await index.scan();

      // Something shared in from another app is one new untended note, the same bytes on every adapter, and no other file changes.
      const shared = await createShare(s, index, { title: 'Read later', text: 'Worth a look', url: 'https://x.com/a' }, '2026-11-24', '09-12');
      expect(shared.path).toBe('inbox/Read later.md');
      expect(await s.read(shared.path)).toBe(
        '---\ntitle: "Read later"\ntype:\ncreated: 2026-11-24\nproject:\ntags: []\npeople: []\n---\n\nWorth a look\n\nhttps://x.com/a\n',
      );
      expect(isUntended(index.notes.get(shared.path)!)).toBe(true);
      await s.remove(shared.path, (await s.stat(shared.path)).mtime);
      await index.scan();

      // A quick-added task can be one checkbox line in an existing note: the same bytes on every adapter, and only that line is added.
      await s.create('qa.md', '# Plan\n\n## Tasks\n- [ ] One\n\n## Notes\nx\n');
      await index.refreshFile('qa.md');
      const inline = await addInlineTask(s, index, 'qa.md', '- [ ] Two created:2026-11-24');
      expect(inline).toMatchObject({ path: 'qa.md', line: 5, before: '', written: true });
      expect(await s.read('qa.md')).toBe('# Plan\n\n## Tasks\n- [ ] One\n- [ ] Two created:2026-11-24\n\n## Notes\nx\n');
      await s.remove('qa.md', (await s.stat('qa.md')).mtime);
      await index.scan();

      // Renaming a tag changes the tags: list and the #words of every note that has it, and Undo puts every byte back, the same on every adapter.
      const tagFiles = { 'tg1.md': '---\ntitle: T\ntags: [Launch, ops]\n---\nbody #launch\n', 'tg2.md': 'x #launch\r\ny\r\n' };
      for (const [p, t] of Object.entries(tagFiles)) {
        await s.create(p, t);
        await index.refreshFile(p);
      }
      const tagEdits = await planTagChange(s, index, { kind: 'rename', from: ['launch'], to: 'go-live' });
      await applyTagChange(s, index, tagEdits);
      expect(await s.read('tg1.md')).toBe('---\ntitle: T\ntags: [go-live, ops]\n---\nbody #go-live\n');
      expect(await s.read('tg2.md')).toBe('x #go-live\r\ny\r\n');
      await applyTagChange(s, index, tagEdits, 'back');
      for (const [p, t] of Object.entries(tagFiles)) expect(await s.read(p)).toBe(t);
      for (const p of Object.keys(tagFiles)) await s.remove(p, (await s.stat(p)).mtime);
      await index.scan();

      // A note's name said in plain words in another note becomes a link on one line only, the same on every adapter, and Undo restores the bytes.
      const menFiles = { 'mn-target.md': '---\ntitle: Cutover plan\n---\nx\n', 'mn-src.md': 'Review the cutover plan today.\r\nNext line stays.\r\n' };
      for (const [p, t] of Object.entries(menFiles)) {
        await s.create(p, t);
        await index.refreshFile(p);
      }
      const menTarget = index.notes.get('mn-target.md')!;
      const menEdit = planMentionLink(index, findMentions(index, menTarget).list[0]!, menTarget)!;
      await applyBulk(s, index, [menEdit]);
      expect(await s.read('mn-src.md')).toBe('Review the [[cutover plan]] today.\r\nNext line stays.\r\n');
      await applyBulk(s, index, [menEdit], 'back');
      expect(await s.read('mn-src.md')).toBe(menFiles['mn-src.md']);
      for (const p of Object.keys(menFiles)) await s.remove(p, (await s.stat(p)).mtime);
      await index.scan();

      // A new journal can bring the earlier journal's open tasks along: moved, they are written to the new note and taken out of the old one.
      const yday = '---\ntitle: 2026-11-23\ntype: journal\ndate: 2026-11-23\n---\n\n## Tasks\n- [ ] Call Dana\n- [x] Done\n\n## Notes\nhi\n';
      await s.create('jr/2026-11-23.md', yday);
      await index.refreshFile('jr/2026-11-23.md');
      const plan = (await planRollover(s, index, '2026-11-24'))!;
      const rolled = await makeJournalWithRollover(
        s,
        index,
        BUILT_IN.find((t) => t.name === 'Daily journal')!,
        '2026-11-24',
        plan.from.path,
        plan.blocks,
        'move',
      );
      expect(await s.read(rolled.path)).toContain('## Tasks\n- [ ] Call Dana\n');
      expect(await s.read('jr/2026-11-23.md')).toBe(yday.replace('- [ ] Call Dana\n', ''));
      for (const p of ['jr/2026-11-23.md', rolled.path]) await s.remove(p, (await s.stat(p)).mtime);
      await index.scan();

      // Tending writes only the type line; the same bytes on every adapter, and nothing else in the file changes.
      expect(isUntended(index.notes.get('plain.md')!)).toBe(true);
      const tended = await tendNote(s, index, 'plain.md', { type: 'note' });
      expect(tended.written).toBe(true);
      expect(await s.read('plain.md')).toBe('---\ntype: note\n---\nplain [[Kickoff]]');
      expect(isUntended(index.notes.get('plain.md')!)).toBe(false);

      // Moving a note changes its path and the links to it, and nothing about what it is.
      const kindBefore = index.notes.get('inbox/Kickoff.md')!.type;
      // An empty folder is real: it is made, listed, and still there after everything else has happened.
      await s.createFolder('archive/2026');

      const mv = planMove(index, 'inbox/Kickoff.md', 'projects/site');
      await applyMove(s, index, mv, new Set(mv.inbound.map((e) => e.id)));
      expect(await s.read('ref/Other.md')).toBe('# Other\nback to [[projects/site/Kickoff]]\n');
      expect((await s.read('projects/site/Kickoff.md')).endsWith('[r](../../ref/Other.md)\r\n')).toBe(true);
      expect(index.notes.get('projects/site/Kickoff.md')!.type).toBe(kindBefore);

      const rn = planRename(index, 'ref/Other.md', 'Renamed');
      await applyRename(s, index, rn, { include: new Set(rn.edits.map((e) => e.id)), keepAlias: false });
      expect(Object.keys(await tree(s)).sort()).toEqual(['plain.md', 'projects/site/Kickoff.md', 'ref/Renamed.md', 'tasks/Contract task.md']);

      const del = planDelete(index, 'plain.md', '2026-11-21T00-00-00');
      await deleteNote(s, index, del, { trash: true });
      expect(Object.keys(await tree(s)).sort()).toEqual(['projects/site/Kickoff.md', 'ref/Renamed.md', 'tasks/Contract task.md']);
      expect((await s.listDir('.plainfile/trash')).length).toBe(1);
      expect(await folders(s)).toEqual(expect.arrayContaining(['archive', 'archive/2026', 'projects/site']));

      // Renaming a folder moves its files and its empty folders, rewrites the links to it, and leaves no old folder behind.
      await s.createFolder('projects/site/later');
      await index.scan();
      await applyFolderMove(s, index, planFolderMove(index, 'projects/site', 'projects/web'));
      expect(Object.keys(await tree(s)).sort()).toEqual(['projects/web/Kickoff.md', 'ref/Renamed.md', 'tasks/Contract task.md']);
      expect(await s.read('ref/Renamed.md')).toBe('# Other\nback to [[projects/web/Kickoff]]\n');
      const after = await folders(s);
      expect(after).toEqual(expect.arrayContaining(['archive', 'archive/2026', 'projects/web', 'projects/web/later']));
      expect(after).not.toContain('projects/site');
      expect(after).not.toContain('projects/site/later');
    });
  });
}
