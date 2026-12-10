import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { checkHealth } from '../src/health';
import { planRename, applyRename } from '../src/rename';
import { linkDrift, makeTaskNote, syncTaskLinks, taskOrigin } from '../src/tasklink';
import { StaleError, setTaskDone } from '../src/writeback';

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

const PROJECT = '---\ntitle: transformhj\ntype: project\n---\n# transformhj\n';
const NOTE_PATH = 'projects/transformhj/Media Architecture.md';
const NOTE = [
  '---',
  'title: Media Architecture',
  'project: transformhj',
  '---',
  '',
  '## Overview of Tasks',
  '- [ ] Setup workflows @adam-beltz #mediavalet due:2026-11-25',
  '- [ ] Product image #syndigo due:2026-11-26',
  '',
].join('\n');
const TASK_PATH = 'projects/transformhj/tasks/Setup workflows.md';
const vault = () => setup({ 'projects/transformhj/index.md': PROJECT, [NOTE_PATH]: NOTE });

describe('making a task its own note', () => {
  it('creates the task note, replaces only that line with a link, and lists the task once', async () => {
    const { store, index } = await vault();
    const r = await makeTaskNote(store, index, `${NOTE_PATH}:7`, '2026-11-30');
    expect(r.path).toBe(TASK_PATH);
    expect(r.line).toMatchObject({ before: '- [ ] Setup workflows @adam-beltz #mediavalet due:2026-11-25', after: '- [ ] [[Setup workflows]]', written: true });
    // The source note is identical apart from that one line.
    expect(await store.read(NOTE_PATH)).toBe(NOTE.replace('- [ ] Setup workflows @adam-beltz #mediavalet due:2026-11-25', '- [ ] [[Setup workflows]]'));
    const made = await store.read(TASK_PATH);
    expect(made).toContain('title: Setup workflows\nstatus: todo\ntype: task\ndue: 2026-11-25\ncreated: 2026-11-30\nproject: transformhj\n');
    expect(made).toContain('source: "[[Media Architecture]]"');
    expect(made).toContain('tags: [mediavalet]');
    expect(made).toContain('people: [adam-beltz]');
    // One task, not two, and the note knows the line that links to it.
    const tasks = index.tasks().filter((t) => t.title === 'Setup workflows');
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ kind: 'file', done: false, due: '2026-11-25', linkedFrom: [{ path: NOTE_PATH, line: 7 }] });
    expect(index.tasks().some((t) => t.id === `${NOTE_PATH}:7`)).toBe(false);
    // The other line is still an ordinary inline task.
    expect(index.getTask(`${NOTE_PATH}:8`)?.kind).toBe('inline');
  });

  it("keeps a status:doing line as the new note's status, and a ticked line as done with its day", async () => {
    const { store, index } = await setup({
      'n.md': '- [ ] Call Dana status:doing\n- [x] Send logos done:2026-11-20\n',
    });
    await makeTaskNote(store, index, 'n.md:1', '2026-11-30');
    await makeTaskNote(store, index, 'n.md:2', '2026-11-30');
    expect(await store.read('tasks/Call Dana.md')).toContain('status: doing');
    const logos = await store.read('tasks/Send logos.md');
    expect(logos).toContain('status: done');
    expect(logos).toContain('completed: 2026-11-20');
    expect(await store.read('n.md')).toBe('- [ ] [[Call Dana]]\n- [x] [[Send logos]]\n');
  });

  it('preserves indentation, the list marker and CRLF line endings', async () => {
    const { store, index } = await setup({ 'n.md': '# T\r\n  * [ ] Nested one due:2026-12-01\r\n' });
    await makeTaskNote(store, index, 'n.md:2', '2026-11-30');
    expect(await store.read('n.md')).toBe('# T\r\n  * [ ] [[Nested one]]\r\n');
  });

  it('uses a path in the link when the name is ambiguous', async () => {
    const { store, index } = await setup({ 'n.md': '- [ ] Pay rent\n', 'other/tasks/Pay rent.md': '---\nstatus: todo\ntype: task\n---\n' });
    const r = await makeTaskNote(store, index, 'n.md:1', '2026-11-30');
    expect(r.path).toBe('tasks/Pay rent.md');
    expect(r.line.after).toBe('- [ ] [[tasks/Pay rent]]');
    expect(index.linkLines()).toHaveLength(1);
  });

  it('leaves nothing behind when the source note changed while it ran', async () => {
    const { store, index } = await vault();
    await store.write(NOTE_PATH, NOTE.replace('Setup workflows', 'Edited elsewhere'), (await store.stat(NOTE_PATH)).mtime);
    await expect(makeTaskNote(store, index, `${NOTE_PATH}:7`, '2026-11-30')).rejects.toBeInstanceOf(StaleError);
    await index.scan();
    expect([...index.notes.keys()].some((p) => p.includes('tasks/'))).toBe(false);
    expect(await store.read(NOTE_PATH)).toContain('Edited elsewhere');
  });

  it('refuses a task that is already a note, and a line that is no longer there', async () => {
    const { store, index } = await vault();
    const r = await makeTaskNote(store, index, `${NOTE_PATH}:7`, '2026-11-30');
    await expect(makeTaskNote(store, index, r.taskId, '2026-11-30')).rejects.toThrow(/already a note/);
    await expect(makeTaskNote(store, index, `${NOTE_PATH}:99`, '2026-11-30')).rejects.toThrow();
  });

  it('carries a repeat rule over', async () => {
    const { store, index } = await setup({ 'n.md': '- [ ] Water plants rec:+1w due:2026-12-01\n' });
    await makeTaskNote(store, index, 'n.md:1', '2026-11-30');
    expect(await store.read('tasks/Water plants.md')).toContain('repeat: +1w');
  });
});

describe('a title with characters a file name cannot hold', () => {
  it('a slash, colon or quote in the title makes a flat file name, keeps the real title, and the line links to it', async () => {
    const { store, index } = await setup({
      'projects/p/index.md': '---\ntitle: p\ntype: project\n---\n',
      'projects/p/n.md': '---\ntype: note\nproject: p\n---\n- [ ] Review A/B plan due:2026-12-10\n- [ ] Ask: "why?" now\n',
    });
    const a = await makeTaskNote(store, index, 'projects/p/n.md:5', '2026-12-08');
    expect(a.path).toBe('projects/p/tasks/Review A-B plan.md');
    expect(await store.read('projects/p/n.md')).toBe('---\ntype: note\nproject: p\n---\n- [ ] [[Review A-B plan]]\n- [ ] Ask: "why?" now\n');
    expect(await store.read(a.path)).toContain('title: Review A/B plan\n');
    const b = await makeTaskNote(store, index, 'projects/p/n.md:6', '2026-12-08');
    expect(b.path.split('/').slice(0, -1).join('/')).toBe('projects/p/tasks'); // no folder was made from the slash or the colon
    const titles = index.tasks().map((t) => t.title);
    expect(titles).toEqual(expect.arrayContaining(['Review A/B plan']));
    expect(index.tasks().filter((t) => t.title === 'Review A/B plan')).toHaveLength(1); // one task, not two
  });
});

describe('closing it from either side', () => {
  async function linked() {
    const { store, index } = await vault();
    await makeTaskNote(store, index, `${NOTE_PATH}:7`, '2026-11-30');
    return { store, index };
  }

  it('ticking the task note brings the line along', async () => {
    const { store, index } = await linked();
    await setTaskDone(store, index, `${TASK_PATH}:3`, true, { completedOn: '2026-11-30' });
    expect(linkDrift(index)).toHaveLength(1);
    const sync = await syncTaskLinks(store, index, { completedOn: '2026-11-30' });
    expect(sync.changes).toHaveLength(1);
    expect(sync.changes[0]).toMatchObject({ path: NOTE_PATH, before: '- [ ] [[Setup workflows]]', after: '- [x] [[Setup workflows]]' });
    expect(linkDrift(index)).toHaveLength(0);
    expect(await store.read(TASK_PATH)).toContain('status: done');
  });

  it('ticking the line brings the task note along, and unticking reverses it', async () => {
    const { store, index } = await linked();
    const text = await store.read(NOTE_PATH);
    await store.write(NOTE_PATH, text.replace('- [ ] [[Setup workflows]]', '- [x] [[Setup workflows]]'), (await store.stat(NOTE_PATH)).mtime);
    await index.scan();
    expect(index.getTask(`${TASK_PATH}:3`)?.done).toBe(false); // not yet: the note still says todo
    const sync = await syncTaskLinks(store, index, { completedOn: '2026-12-01' });
    expect(sync.changes).toHaveLength(1);
    const done = await store.read(TASK_PATH);
    expect(done).toContain('status: done');
    expect(done).toContain('completed: 2026-12-01');
    // And back: the line is reopened by hand, the note follows.
    const t2 = await store.read(NOTE_PATH);
    await store.write(NOTE_PATH, t2.replace('- [x] [[Setup workflows]]', '- [ ] [[Setup workflows]]'), (await store.stat(NOTE_PATH)).mtime);
    await index.scan();
    await syncTaskLinks(store, index, { completedOn: '2026-12-02' });
    const back = await store.read(TASK_PATH);
    expect(back).toContain('status: todo');
    expect(back).not.toContain('completed:');
  });

  it('writes only the intended characters in each file', async () => {
    const { store, index } = await linked();
    const noteBefore = await store.read(NOTE_PATH);
    const taskBefore = await store.read(TASK_PATH);
    await setTaskDone(store, index, `${TASK_PATH}:3`, true);
    await syncTaskLinks(store, index);
    expect(await store.read(NOTE_PATH)).toBe(noteBefore.replace('- [ ] [[Setup workflows]]', '- [x] [[Setup workflows]]'));
    expect(await store.read(TASK_PATH)).toBe(taskBefore.replace('status: todo', 'status: done'));
  });

  it('a tie follows the task note, and nothing drifts once they agree', async () => {
    const { store, index } = await linked();
    expect(linkDrift(index)).toHaveLength(0);
    expect((await syncTaskLinks(store, index)).changes).toHaveLength(0);
  });

  it('skips a pair whose file changed under it, and tries again next time', async () => {
    const { store, index } = await linked();
    await setTaskDone(store, index, `${TASK_PATH}:3`, true);
    // Someone edits that very line after the index read it.
    await store.write(
      NOTE_PATH,
      (await store.read(NOTE_PATH)).replace('[[Setup workflows]]', '[[Setup workflows|the task]]'),
      (await store.stat(NOTE_PATH)).mtime,
    );
    const sync = await syncTaskLinks(store, index);
    expect(sync.skipped).toBe(1);
    expect(sync.changes).toHaveLength(0);
    await index.scan();
    expect((await syncTaskLinks(store, index)).changes).toHaveLength(1);
  });

  it('a finished repeating task stays open with its next date, and its line stays open', async () => {
    const { store, index } = await setup({ 'n.md': '- [ ] Water plants rec:+1w due:2026-12-01\n' });
    await makeTaskNote(store, index, 'n.md:1', '2026-11-30');
    const text = await store.read('n.md');
    await store.write('n.md', text.replace('- [ ]', '- [x]'), (await store.stat('n.md')).mtime);
    await index.scan();
    await syncTaskLinks(store, index, { completedOn: '2026-12-01' });
    const note = await store.read('tasks/Water plants.md');
    expect(note).toContain('status: todo');
    expect(note).toContain('due: 2026-12-08');
    expect(await store.read('n.md')).toBe('- [ ] [[Water plants]]\n');
  });

  it('two lines linking to one task note both end up in agreement', async () => {
    const { store, index } = await linked();
    const text = await store.read(NOTE_PATH);
    await store.write(NOTE_PATH, `${text}- [ ] [[Setup workflows]]\n`, (await store.stat(NOTE_PATH)).mtime);
    await index.scan();
    await setTaskDone(store, index, `${TASK_PATH}:3`, true);
    await syncTaskLinks(store, index);
    expect(linkDrift(index)).toHaveLength(0);
    expect((await store.read(NOTE_PATH)).match(/- \[x\] \[\[Setup workflows\]\]/g)).toHaveLength(2);
  });
});

describe('the tie in the files', () => {
  it('a checkbox line that links to an ordinary note stays an ordinary task', async () => {
    const { index } = await setup({ 'a.md': '- [ ] [[b]]\n', 'b.md': '# B\n' });
    expect(index.linkLines()).toHaveLength(0);
    expect(index.tasks()).toHaveLength(1);
  });

  it('a line with more text than the link is an ordinary task, even beside a task note', async () => {
    const { index } = await setup({ 'a.md': '- [ ] Ask about [[Pay rent]]\n', 'tasks/Pay rent.md': '---\nstatus: todo\ntype: task\n---\n' });
    expect(index.linkLines()).toHaveLength(0);
    expect(index.tasks()).toHaveLength(2);
  });

  it('an alias in the link still counts', async () => {
    const { index } = await setup({ 'a.md': '- [ ] [[Pay rent|rent]]\n', 'tasks/Pay rent.md': '---\nstatus: todo\ntype: task\n---\n' });
    expect(index.linkLines()).toHaveLength(1);
  });

  it('says where a task came from: the linking line first, else source:', async () => {
    const { store, index } = await vault();
    const r = await makeTaskNote(store, index, `${NOTE_PATH}:7`, '2026-11-30');
    expect(taskOrigin(index, r.path)).toEqual({ path: NOTE_PATH, title: 'Media Architecture', line: 7, heading: 'Overview of Tasks' });
    // Take the link away: the source: line still names the note.
    await store.write(NOTE_PATH, (await store.read(NOTE_PATH)).replace('- [ ] [[Setup workflows]]\n', ''), (await store.stat(NOTE_PATH)).mtime);
    await index.scan();
    expect(taskOrigin(index, r.path)).toEqual({ path: NOTE_PATH, title: 'Media Architecture' });
    expect(taskOrigin(index, 'projects/transformhj/index.md')).toBeUndefined();
  });

  it('renaming the task note in the app rewrites the line that links to it', async () => {
    const { store, index } = await vault();
    const r = await makeTaskNote(store, index, `${NOTE_PATH}:7`, '2026-11-30');
    const plan = planRename(index, r.path, 'Workflows ready');
    await applyRename(store, index, plan, { include: new Set(plan.edits.map((e) => e.id)), keepAlias: false });
    expect(await store.read(NOTE_PATH)).toContain('- [ ] [[Workflows ready]]');
    expect(index.linkLines()).toHaveLength(1);
  });

  it('renaming the source note rewrites the source: line too', async () => {
    const { store, index } = await vault();
    const r = await makeTaskNote(store, index, `${NOTE_PATH}:7`, '2026-11-30');
    const plan = planRename(index, NOTE_PATH, 'Media Plan');
    expect(plan.edits.some((e) => e.path === r.path && e.after.startsWith('source:'))).toBe(true);
    await applyRename(store, index, plan, { include: new Set(plan.edits.map((e) => e.id)), keepAlias: false });
    expect(await store.read(r.path)).toContain('source: "[[Media Plan]]"');
  });

  it('a source: link to a note that is gone shows as a broken link', async () => {
    const { store, index } = await vault();
    const r = await makeTaskNote(store, index, `${NOTE_PATH}:7`, '2026-11-30');
    await store.remove(NOTE_PATH, (await store.stat(NOTE_PATH)).mtime);
    await index.scan();
    expect(checkHealth(index).unresolved.some((u) => u.from === r.path)).toBe(true);
  });
});
