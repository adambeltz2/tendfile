import { describe, expect, it } from 'vitest';
import { changedToday, daysSince, fileItem, reschedule, slipped, triage, undated, waitOn, waitingByPerson, waitingOn, weekAhead } from '../src/home';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

const TODAY = '2026-11-21';
const FILES: Record<string, string> = {
  'inbox/2026-11-21 1420.md': '---\ntitle: "2026-11-21 14:20"\ncreated: 2026-11-21\nproject:\ntags: []\npeople: []\n---\n\nCalled Dana\n',
  'inbox/2026-11-20 0900.md': '---\ntitle: "2026-11-20 09:00"\ncreated: 2026-11-20\ntags: [meeting]\n---\nalready tagged\n',
  'inbox/Inbox.md': '# Inbox\n- [ ] A loose line\n',
  'inbox/plain.md': 'no frontmatter at all',
  'tasks/Call Dana.md': '---\ntitle: Call Dana\nstatus: todo\ntype: task\ndue: 2026-11-19\ncreated: 2026-11-10\n---\n',
  'tasks/Waiting thing.md': '---\ntitle: Waiting thing\nstatus: waiting\ntype: task\ncreated: 2026-11-10\n---\n',
  'tasks/Done thing.md': '---\ntitle: Done thing\nstatus: done\ntype: task\n---\n',
  'projects/site/index.md':
    '---\ntitle: Site\ntype: project\nactive: true\n---\n- [ ] Overdue inline due:2026-11-01\n- [ ] Tomorrow inline due:2026-11-22\n- [ ] No date inline\n',
  'projects/site/tasks/Filed.md': '---\ntitle: Filed\nstatus: todo\ntype: task\nproject: site\ndue: 2026-11-25\n---\n',
};
async function setup() {
  const store = new MemoryStorage(FILES);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

describe('Home helpers', () => {
  it('triage lists untended notes (no type, wherever they sit) and unplanned task notes, newest first, and not what has a type, a plan or a project', async () => {
    const { index } = await setup();
    // A task note with a date has been planned, so it is not waiting for a decision any more. Tags alone do not say what a note is.
    expect(triage(index).map((t) => `${t.kind}:${t.title}`)).toEqual([
      'note:2026-11-21 14:20',
      'note:2026-11-20 09:00',
      'task:Waiting thing',
      'note:Inbox',
      'note:plain',
    ]);
    const typed = new MemoryStorage({ ...FILES, 'inbox/said.md': '---\ntype: note\n---\nsays what it is', 'elsewhere/loose.md': 'untended, not in inbox/' });
    const index2 = new VaultIndex(typed);
    await index2.scan();
    const titles = triage(index2).map((t) => t.title);
    expect(titles).not.toContain('said');
    expect(titles).toContain('loose');
  });

  it('finds what slipped, what is waited on and for how long, the week ahead and undated tasks', async () => {
    const { index } = await setup();
    expect(slipped(index, TODAY).map((t) => t.item.title)).toEqual(['Overdue inline', 'Call Dana']);
    expect(waitingOn(index, TODAY).map((w) => [w.task.item.title, w.days])).toEqual([['Waiting thing', 11]]);
    const week = weekAhead(index, TODAY);
    expect(week).toHaveLength(7);
    expect(week[1]).toMatchObject({ date: '2026-11-22', open: 1 });
    expect(week[4]).toMatchObject({ date: '2026-11-25', open: 1 });
    expect(
      undated(index)
        .map((t) => t.item.title)
        .sort(),
    ).toEqual(['A loose line', 'No date inline', 'Waiting thing']);
    expect(daysSince('2026-11-10', TODAY)).toBe(11);
    expect(daysSince(undefined, TODAY)).toBeUndefined();
  });

  it('fileItem writes only the type, project and tags chosen, and nothing else in the note', async () => {
    const { store, index } = await setup();
    const r = await fileItem(store, index, 'inbox/2026-11-21 1420.md', { type: 'note', project: 'site', tags: ['#meeting', 'launch'] });
    expect(r.written).toBe(true);
    expect(await store.read('inbox/2026-11-21 1420.md')).toBe(
      '---\ntitle: "2026-11-21 14:20"\ncreated: 2026-11-21\nproject: site\ntags: [meeting, launch]\npeople: []\ntype: note\n---\n\nCalled Dana\n',
    );
    expect(triage(index).map((t) => t.title)).not.toContain('2026-11-21 14:20');
    const again = await fileItem(store, index, 'inbox/2026-11-21 1420.md', { type: 'person', project: 'SITE', tags: ['meeting'] });
    expect(again.written).toBe(false); // already typed: tending never overwrites what a note says
    await fileItem(store, index, 'inbox/plain.md', { type: 'note', project: 'site' });
    expect(await store.read('inbox/plain.md')).toBe('---\ntype: note\nproject: site\n---\nno frontmatter at all');
  });

  it('reschedule edits one task, inline or in a note, and leaves the rest', async () => {
    const { store, index } = await setup();
    const inline = index.tasks().find((t) => t.title === 'Overdue inline')!;
    const file = index.tasks().find((t) => t.title === 'Call Dana')!;
    await reschedule(store, index, inline, '2026-11-23');
    await reschedule(store, index, file, null);
    expect(await store.read('projects/site/index.md')).toBe(FILES['projects/site/index.md']!.replace('due:2026-11-01', 'due:2026-11-23'));
    expect(await store.read('tasks/Call Dana.md')).toBe('---\ntitle: Call Dana\nstatus: todo\ntype: task\ncreated: 2026-11-10\n---\n');
    expect(slipped(index, TODAY)).toEqual([]);
  });
});

describe('changedToday', () => {
  it('lists the notes last changed on that local day, newest first, and nothing older or newer', async () => {
    const { index } = await setup();
    const at = (h: number, m: number, day = 21) => new Date(2026, 10, day, h, m).getTime();
    const stamp: Record<string, number> = {
      'inbox/plain.md': at(9, 5),
      'tasks/Call Dana.md': at(16, 40),
      'projects/site/index.md': at(12, 0),
      'tasks/Waiting thing.md': at(23, 59, 20), // the evening before
      'tasks/Done thing.md': at(0, 1, 22), // just after midnight
    };
    for (const n of index.notes.values()) n.mtime = stamp[n.path] ?? at(8, 0, 1);
    expect(changedToday(index, TODAY).map((n) => n.path)).toEqual(['tasks/Call Dana.md', 'projects/site/index.md', 'inbox/plain.md']);
    expect(changedToday(index, '2026-11-22').map((n) => n.path)).toEqual(['tasks/Done thing.md']);
    expect(changedToday(index, '2026-12-25')).toEqual([]);
  });

  it('puts notes with the same time in path order, so the list does not shuffle', async () => {
    const { index } = await setup();
    for (const n of index.notes.values()) n.mtime = new Date(2026, 10, 21, 10, 0).getTime();
    const paths = changedToday(index, TODAY).map((n) => n.path);
    expect(paths).toEqual([...paths].sort((a, b) => a.localeCompare(b)));
    expect(paths.length).toBe(index.notes.size);
  });
});

describe('waiting on people', () => {
  const T = '2026-12-31';
  const make = async (extra: Record<string, string>) => {
    const store = new MemoryStorage({
      'a.md':
        '- [ ] Needs the file status:waiting waiting:2026-12-01 @dana\n- [ ] Needs the key status:waiting waiting:2026-12-20 @Dana\n- [ ] Needs a call status:waiting waiting:2026-12-10 @ken\n- [ ] Needs a decision status:waiting waiting:2026-11-01\n- [ ] Plain @dana\n',
      ...extra,
    });
    const index = new VaultIndex(store);
    await index.scan();
    return { store, index };
  };
  it('groups the waiting list by person: longest wait first, the unnamed last, longest first inside a group', async () => {
    const { index } = await make({});
    const g = waitingByPerson(index, T);
    expect(g.map((x) => x.person.toLowerCase())).toEqual(['dana', 'ken', '']);
    expect(g[0]!.items.map((i) => [i.task.item.title, i.days])).toEqual([
      ['Needs the file', 30],
      ['Needs the key', 11],
    ]);
    expect(g[2]!.items.map((i) => i.task.item.title)).toEqual(['Needs a decision']);
  });
  it('waitOn marks one task waiting on a person in one guarded write, and only that line changes', async () => {
    const { store, index } = await make({});
    const before = await store.read('a.md');
    const t = index.tasks().find((x) => x.title === 'Plain')!;
    await waitOn(store, index, t, 'ken', T);
    const after = await store.read('a.md');
    expect(
      after
        .split('\n')
        .map((l, i) => (l === before.split('\n')[i] ? '' : l))
        .filter(Boolean),
    ).toEqual([`- [ ] Plain @dana status:waiting waiting:${T} @ken`]);
  });
  it('waitOn on a task note sets status, the day and people in its frontmatter', async () => {
    const { store, index } = await make({ 't.md': '---\ntitle: T\ntype: task\nstatus: todo\n---\n' });
    await waitOn(
      store,
      index,
      index.tasks().find((x) => x.title === 'T')!,
      'ken',
      T,
    );
    expect(await store.read('t.md')).toBe(`---\ntitle: T\ntype: task\nstatus: waiting\nwaiting: ${T}\npeople: [ken]\n---\n`);
  });
});
