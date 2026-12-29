import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { listTopics, topicContext, topicDetail, topicTags } from '../src/meetings';
import { parseNote } from '../src/parse';

const TODAY = '2026-12-03';
const TOPIC = 'topics/Zaelab UAT.md';

async function setup(files: Record<string, string>) {
  const index = new VaultIndex(new MemoryStorage(files));
  await index.scan();
  return index;
}

const meeting = (title: string, date: string, body: string) => `---\ntitle: ${title}\ntype: meeting\ndate: ${date}\ntags: [meeting]\n---\n${body}`;
const topic = (tags: string) => `---\ntitle: Zaelab UAT\ntype: topic\n${tags}---\n## Where we are\nScripts drafted.\n`;

const FILES: Record<string, string> = {
  [TOPIC]: topic('tags: [zaelab-uat]\n'),
  'meetings/2026-11-30 UAT prep.md': meeting(
    '2026.11.30 UAT prep',
    '2026-11-30',
    '## Agenda\n- [[Zaelab UAT]]\n  - Agreed to review one ticket at a time\n  - Style guide is the blocker\n- [[Hiring plan]]\n  - not about the topic\n\n## Action items\n- [ ] Review THB-388 #zaelab-uat @adam due:2026-12-01\n',
  ),
  'meetings/2026-12-02 BI Team.md': meeting(
    '2026.12.02 BI Team',
    '2026-12-02',
    '## Notes\nStyle guide arrives Thursday #zaelab-uat\n  - then reviews can start\nUnrelated line\n',
  ),
  'meetings/2026-12-20 Later.md': meeting('2026.12.20 Later', '2026-12-20', '- [[Zaelab UAT]]\n  - planned for later\n'),
  'journal/2026-12-02.md':
    '---\ntitle: 2026-12-02\ntype: journal\ndate: 2026-12-02\n---\n## Tasks\n- [ ] Chase the style guide #zaelab-uat due:2026-12-04\n- [ ] Reply to Joe\n',
  'notes/Release checklist.md': '# Release checklist\nSee [[Zaelab UAT]] before shipping.\n',
  'topics/Hiring plan.md': '---\ntitle: Hiring plan\ntype: topic\n---\nx\n',
};

describe('the tags a topic claims', () => {
  const t = (fm: string) => topicTags(parseNote('topics/T.md', `---\ntitle: T\ntype: topic\n${fm}---\n`, { mtime: 0, size: 0 }));
  it('come from its own tags: line, in lower case and without #', () => {
    expect(t('tags: [Zaelab-UAT, "#Budget"]\n')).toEqual(['zaelab-uat', 'budget']);
  });
  it('leave out the general ones, and a topic with none claims nothing', () => {
    expect(t('tags: [topic, meeting, x]\n')).toEqual(['x']);
    expect(t('')).toEqual([]);
    expect(t('tags: []\n')).toEqual([]);
  });
});

describe('a topic collects by link and by tag', () => {
  it('counts open tasks that carry its tag, wherever they are, and the ones under its link', async () => {
    const index = await setup(FILES);
    const d = topicDetail(index, TOPIC, TODAY)!;
    expect(d.actions.map((a) => a.title).sort()).toEqual(['Chase the style guide', 'Review THB-388']);
    expect(d.topic.open).toBe(2);
  });

  it('counts a meeting that only uses the tag, and when it was last discussed, ignoring a meeting still ahead', async () => {
    const index = await setup(FILES);
    const t = listTopics(index, TODAY).find((x) => x.path === TOPIC)!;
    expect(t.meetings).toBe(2); // 30 Nov by link and tag, 2 Dec by tag only; 20 Dec has not happened
    expect(t.last).toBe('2026-12-02');
  });

  it('does nothing by tag for a topic that claims none', async () => {
    const index = await setup({ ...FILES, [TOPIC]: topic('') });
    const t = listTopics(index, TODAY).find((x) => x.path === TOPIC)!;
    expect(t.meetings).toBe(1); // only the 30 Nov meeting, which links it
    expect(topicDetail(index, TOPIC, TODAY)!.actions).toEqual([]);
  });
});

describe('the context a topic page gathers', () => {
  it('lists the meetings newest first with what was written under the link or the tag', async () => {
    const index = await setup(FILES);
    const c = topicContext(index, TOPIC, TODAY)!;
    expect(c.tags).toEqual(['zaelab-uat']);
    expect(c.meetings.map((m) => m.meeting.date)).toEqual(['2026-12-02', '2026-11-30']);
    expect(c.meetings[0]!.lines).toEqual([
      { text: 'Style guide arrives Thursday', depth: 0 },
      { text: 'then reviews can start', depth: 1 },
    ]);
    const first = c.meetings[1]!.lines.map((l) => l.text);
    expect(first).toContain('Agreed to review one ticket at a time');
    expect(first).toContain('Style guide is the blocker');
    expect(c.meetings[1]!.lines.find((l) => l.text.startsWith('Agreed'))!.depth).toBe(0); // the link line is left out, so its notes start at the left
    expect(first).not.toContain('not about the topic'); // that is under another topic's link
    expect(first).not.toContain('[[Zaelab UAT]]'); // a line that is only the link adds nothing
  });

  it('leaves out a meeting that has not happened yet, and lists other notes that link or tag it', async () => {
    const index = await setup(FILES);
    const c = topicContext(index, TOPIC, TODAY)!;
    expect(c.meetings.some((m) => m.meeting.path.includes('Later'))).toBe(false);
    const also = c.also.map((a) => a.path);
    expect(also).toContain('notes/Release checklist.md');
    expect(also).toContain('journal/2026-12-02.md');
    expect(also).not.toContain(TOPIC);
    expect(also.some((p) => p.startsWith('meetings/2026-11') || p.startsWith('meetings/2026-12-02'))).toBe(false);
  });

  it('shows a link that sits inside a longer line, keeping the rest of the sentence', async () => {
    const index = await setup({
      ...FILES,
      'meetings/2026-12-01 Sync.md': meeting('2026.12.01 Sync', '2026-12-01', '- Waiting on legal about [[Zaelab UAT]] scope\n'),
    });
    const c = topicContext(index, TOPIC, TODAY)!;
    const sync = c.meetings.find((m) => m.meeting.path.includes('12-01'))!;
    expect(sync.lines[0]!.text).toBe('Waiting on legal about Zaelab UAT scope');
  });

  it('is not made for a note that is not a topic', async () => {
    const index = await setup(FILES);
    expect(topicContext(index, 'notes/Release checklist.md', TODAY)).toBeUndefined();
  });
});

describe('the gathered context is kept until something changes', () => {
  it('gives the same answer again while nothing changed, and a new one after a note is edited or the day moves on', async () => {
    const store = new MemoryStorage(FILES);
    const index = new VaultIndex(store);
    await index.scan();
    const a = topicContext(index, TOPIC, TODAY)!;
    expect(topicContext(index, TOPIC, TODAY)).toBe(a);
    // A different day can change which meetings have happened, so it is worked out again.
    expect(topicContext(index, TOPIC, '2026-12-25')).not.toBe(a);
    const again = topicContext(index, TOPIC, TODAY)!;
    // An edit to a meeting is seen at once.
    const path = 'meetings/2026-12-02 BI Team.md';
    const stat = await store.stat(path);
    await store.write(path, (await store.read(path)) + 'Another point #zaelab-uat\n', stat.mtime);
    await index.refreshFile(path);
    const b = topicContext(index, TOPIC, TODAY)!;
    expect(b).not.toBe(again);
    expect(b.meetings[0]!.lines.map((l) => l.text)).toContain('Another point');
  });
});

describe('a topic spans projects: its open tasks are grouped by project', () => {
  const T = 'topics/Data migration.md';
  const files: Record<string, string> = {
    [T]: '---\ntitle: Data migration\ntype: topic\ntags: [dm]\n---\nx\n',
    'projects/b/index.md': '---\ntitle: Beta\ntype: project\nactive: true\nsortOrder: 2\n---\n',
    'projects/a/index.md': '---\ntitle: Alpha\ntype: project\nactive: true\nsortOrder: 1\n---\n',
    'projects/b/plan.md': '---\ntitle: Beta plan\ntype: note\nproject: Beta\n---\n- [ ] Beta task #dm due:2026-12-10\n',
    'projects/a/plan.md':
      '---\ntitle: Alpha plan\ntype: note\nproject: Alpha\n---\n- [ ] Alpha one #dm due:2026-12-12\n- [ ] Alpha two #dm due:2026-12-05\n- [ ] Alpha unrelated\n',
    'loose.md': '- [ ] Loose task #dm\n- [ ] Plus task +Beta #dm\n',
  };
  it('puts each task under its project, in project order, soonest due first inside, and the tasks in no project last', async () => {
    const index = await setup(files);
    const c = topicContext(index, T, TODAY)!;
    expect(c.byProject.map((g) => [g.project, g.tasks.map((t) => t.title)])).toEqual([
      ['Alpha', ['Alpha two', 'Alpha one']],
      ['Beta', ['Beta task', 'Plus task']],
      ['', ['Loose task']],
    ]);
    expect(c.byProject.map((g) => g.path)).toEqual(['projects/a/index.md', 'projects/b/index.md', undefined]);
    expect(c.actions).toHaveLength(5); // the list itself is unchanged: five tasks, each once
  });
  it('a vault without projects gives one group with no project, which the screen shows as a plain list', async () => {
    const index = await setup({ [T]: files[T] as string, 'n.md': '- [ ] Only task #dm\n' });
    const c = topicContext(index, T, TODAY)!;
    expect(c.byProject).toEqual([{ project: '', tasks: expect.any(Array) }]);
  });
});

describe('a link to a topic collects a task, as a tag does, wherever it is written', () => {
  const T = 'topics/Data migration.md';
  const base: Record<string, string> = { [T]: '---\ntitle: Data migration\ntype: topic\n---\nAbout it.\n' };
  const ids = async (files: Record<string, string>): Promise<string[]> => {
    const index = await setup({ ...base, ...files });
    return topicContext(index, T, TODAY)!.actions.map((a) => a.title);
  };
  it('an inline task whose own line links to the topic, in an ordinary note', async () => {
    expect(await ids({ 'n.md': '- [ ] Confirm the view [[Data migration]]\n- [ ] Unrelated\n' })).toEqual(['Confirm the view Data migration']);
  });
  it('a task note whose text links to the topic', async () => {
    expect(
      await ids({
        'tasks/Check quote.md': '---\ntitle: Check quote\ntype: task\nstatus: todo\n---\nSee [[Data migration]] for why.\n',
        'tasks/Other.md': '---\ntitle: Other\ntype: task\nstatus: todo\n---\nNothing.\n',
      }),
    ).toEqual(['Check quote']);
  });
  it('a checkbox line in the topic note that links to a task note', async () => {
    const files = {
      [T]: '---\ntitle: Data migration\ntype: topic\n---\n- [ ] [[Check quote]]\n',
      'tasks/Check quote.md': '---\ntitle: Check quote\ntype: task\nstatus: todo\n---\nBody.\n',
    };
    const index = await setup(files);
    expect(topicContext(index, T, TODAY)!.actions.map((a) => a.title)).toEqual(['Check quote']);
  });
  it('a finished task is not collected, and a task is counted once even when it links and carries the tag', async () => {
    expect(await ids({ 'n.md': '- [x] Done one [[Data migration]]\n' })).toEqual([]);
    const index = await setup({ [T]: '---\ntitle: Data migration\ntype: topic\ntags: [dm]\n---\nx\n', 'n.md': '- [ ] Both #dm [[Data migration]]\n' });
    expect(topicContext(index, T, TODAY)!.actions).toHaveLength(1);
  });
  it('a task under both a project and a topic shows under both, and is still one line', async () => {
    const index = await setup({
      [T]: '---\ntitle: Data migration\ntype: topic\n---\nx\n',
      'p/index.md': '---\ntitle: Alpha\ntype: project\nactive: true\n---\n',
      'p/plan.md': '---\ntitle: Plan\ntype: note\nproject: Alpha\n---\n- [ ] Both places [[Data migration]]\n',
    });
    const c = topicContext(index, T, TODAY)!;
    expect(c.byProject.map((g) => [g.project, g.tasks.length])).toEqual([['Alpha', 1]]);
    expect(index.tasks().filter((t) => !t.done)).toHaveLength(1);
  });
});
