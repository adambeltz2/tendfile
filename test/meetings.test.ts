import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import {
  isTopicNote,
  listTopics,
  makeNextMeeting,
  meetingChain,
  meetingTopics,
  meetingDate,
  meetingTemplate,
  nextMeetingName,
  planNextMeeting,
  startsWithDate,
  previewNextMeeting,
  seriesOf,
  topicDetail,
} from '../src/meetings';
import { parseNote } from '../src/parse';
import { syncTaskLinks } from '../src/tasklink';
import { setTaskDone } from '../src/writeback';

const TODAY = '2026-11-30';
const meta = { mtime: 1, size: 1 };
const note = (path: string, text: string) => parseNote(path, text, meta);

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

const M1 = '2026-11-23 Leadership meeting';
const M2 = '2026-11-30 Leadership meeting';
const meeting = (title: string, date: string, body: string, extra = '') =>
  `---\ntitle: ${title}\ntype: meeting\ndate: ${date}\npeople: [ken, sam]\nproject: transformhj\ntags: [meeting]\n${extra}---\n\n${body}`;
const FILES: Record<string, string> = {
  [`meetings/${M1}.md`]: meeting(
    'Leadership meeting',
    '2026-11-23',
    '## Agenda\n- [[Hiring plan]]\n- [[Office move]]\n\n## Action items\n- [x] Sign the lease @ken\n',
  ),
  [`meetings/${M2}.md`]: meeting(
    'Leadership meeting',
    '2026-11-30',
    '## Agenda\n- [[Hiring plan]]\n  - [ ] Draft the JD @sam due:2026-12-04\n- [[Q1 budget]]\n\n## Action items\n- [ ] Send the budget draft @ken due:2026-12-02\n',
    `previous: "[[${M1}]]"\n`,
  ),
  'topics/Hiring plan.md': '---\ntitle: Hiring plan\ntype: topic\n---\n## Where we are\n- [ ] Post the role @dana due:2026-12-08\n',
  'topics/Office move.md': '---\ntitle: Office move\ntype: topic\n---\nLease signed.\n',
  'topics/Q1 budget.md': '---\ntitle: Q1 budget\ntype: topic\n---\nDraft v2.\n',
  'topics/Vendor review.md': '---\ntitle: Vendor review\ntype: topic\n---\nThree shortlisted.\n',
};

describe('reading meetings and topics', () => {
  it('takes the date from date:, else the start of the file name, and the series from series:, else the title', () => {
    expect(meetingDate(note('m/a.md', '---\ndate: 2026-11-23\n---\n'))).toBe('2026-11-23');
    expect(meetingDate(note('m/2026-11-24 Sync.md', '# Sync\n'))).toBe('2026-11-24');
    expect(meetingDate(note('m/Sync.md', '# Sync\n'))).toBeUndefined();
    expect(seriesOf(note('m/a.md', '---\ntitle: Weekly sync\n---\n'))).toBe('Weekly sync');
    expect(seriesOf(note('m/a.md', '---\ntitle: Weekly sync 2\nseries: Weekly sync\n---\n'))).toBe('Weekly sync');
  });

  it('a topic is type: topic, wherever it sits; an untyped note in a topics/ folder is not one', () => {
    expect(isTopicNote(note('x/a.md', '---\ntype: topic\n---\n'))).toBe(true);
    expect(isTopicNote(note('topics/a.md', '# A\n'))).toBe(false);
    expect(isTopicNote(note('topics/a.md', '---\ntype: meeting\n---\n'))).toBe(false);
    expect(isTopicNote(note('notes/a.md', '# A\n'))).toBe(false);
  });
});

describe('the chain of meetings', () => {
  it('finds the meeting before and after from previous: links, and nothing is stored for next', async () => {
    const { index } = await setup(FILES);
    expect(meetingChain(index, `meetings/${M2}.md`).previous).toMatchObject({ path: `meetings/${M1}.md`, date: '2026-11-23' });
    expect(meetingChain(index, `meetings/${M1}.md`).next.map((m) => m.path)).toEqual([`meetings/${M2}.md`]);
    expect(meetingChain(index, `meetings/${M1}.md`).previous).toBeUndefined();
    expect(meetingChain(index, `meetings/${M2}.md`).next).toEqual([]);
  });

  it('follows a renamed meeting, because previous: is a link the rename rewrites', async () => {
    const { index } = await setup({ ...FILES, [`meetings/${M1}.md`]: FILES[`meetings/${M1}.md`] as string });
    expect(
      index.resolveLink(
        index.notes.get(`meetings/${M2}.md`)!,
        index.notes.get(`meetings/${M2}.md`)!.links.find((l) => l.target === M1)!,
      ).path,
    ).toBe(`meetings/${M1}.md`);
  });
});

describe('topics', () => {
  it('lists each topic with when it was last discussed, how many meetings, and the open tasks about it', async () => {
    const { index } = await setup(FILES);
    const by = Object.fromEntries(listTopics(index, TODAY).map((t) => [t.title, t]));
    expect(by['Hiring plan']).toMatchObject({ last: '2026-11-30', quietDays: 0, meetings: 2, series: ['Leadership meeting'] });
    // Open tasks: the one in the topic note, and the one indented under its bullet in the meeting. Not the unrelated action item.
    expect(by['Hiring plan']?.open).toBe(2);
    expect(by['Office move']).toMatchObject({ last: '2026-11-23', quietDays: 7, meetings: 1, open: 0 });
    expect(by['Q1 budget']).toMatchObject({ last: '2026-11-30', meetings: 1, open: 0 });
    expect(by['Vendor review']).toMatchObject({ last: undefined, meetings: 0, open: 0 });
  });

  it('a meeting still ahead has not discussed anything yet', async () => {
    const { index } = await setup({
      ...FILES,
      'meetings/2026-12-07 Leadership meeting.md': meeting('Leadership meeting', '2026-12-07', '## Agenda\n- [[Vendor review]]\n'),
    });
    const v = listTopics(index, TODAY).find((t) => t.title === 'Vendor review');
    expect(v).toMatchObject({ meetings: 0, last: undefined });
    expect(listTopics(index, '2026-12-08').find((t) => t.title === 'Vendor review')).toMatchObject({ meetings: 1, last: '2026-12-07' });
  });

  it('a task on the same line as the link counts for the topic, one elsewhere does not', async () => {
    const { index } = await setup({
      'meetings/2026-11-30 Sync.md': meeting('Sync', '2026-11-30', '- [ ] Ask about [[Hiring plan]]\n- [ ] Unrelated\n'),
      'topics/Hiring plan.md': '---\ntype: topic\n---\n',
    });
    const d = topicDetail(index, 'topics/Hiring plan.md', TODAY)!;
    expect(d.actions.map((t) => t.title)).toEqual(['Ask about Hiring plan']);
    expect(d.meetings.map((m) => m.date)).toEqual(['2026-11-30']);
  });

  it('a task on a link line counts too, through the task note it links to', async () => {
    const { store, index } = await setup(FILES);
    const plan = planNextMeeting(index, `meetings/${M2}.md`, TODAY);
    await makeNextMeeting(
      store,
      index,
      `meetings/${M2}.md`,
      { date: '2026-12-07', topics: [], actions: plan.actions.map((a) => a.key) },
      TODAY,
      meetingTemplate(undefined),
    );
    // The line under [[Hiring plan]] is now a link to a task note: it still counts for the topic.
    expect(topicDetail(index, 'topics/Hiring plan.md', TODAY)!.actions.map((t) => t.title)).toContain('Draft the JD');
  });
});

describe('the topics beside a meeting note', () => {
  it('lists each topic it links to with when it came up before this meeting, how many meetings, and what is open', async () => {
    const { index } = await setup(FILES);
    const by = Object.fromEntries(meetingTopics(index, `meetings/${M2}.md`, TODAY).map((t) => [t.title, t]));
    expect(Object.keys(by).sort()).toEqual(['Hiring plan', 'Q1 budget']);
    expect(by['Hiring plan']).toMatchObject({ before: '2026-11-23', meetings: 2, open: 2 });
    expect(by['Q1 budget']).toMatchObject({ before: undefined, meetings: 1 }); // first time it came up
    expect(meetingTopics(index, `meetings/${M1}.md`, TODAY).map((t) => t.title)).toEqual(['Hiring plan', 'Office move']);
    expect(meetingTopics(index, 'topics/Hiring plan.md', TODAY)).toEqual([]);
  });
});

describe('planning the next meeting', () => {
  it('suggests a week later with no earlier meeting, and the same gap as the one before when there is one', async () => {
    const { index } = await setup(FILES);
    expect(planNextMeeting(index, `meetings/${M1}.md`, TODAY)).toMatchObject({ date: '2026-11-30', gapDays: 7 });
    const plan = planNextMeeting(index, `meetings/${M2}.md`, TODAY);
    expect(plan).toMatchObject({ date: '2026-12-07', gapDays: 7, series: 'Leadership meeting', people: 'ken, sam', project: 'transformhj' });
  });

  it('uses a longer gap when the last two were further apart', async () => {
    const { index } = await setup({
      'meetings/2026-11-01 Monthly.md': meeting('Monthly', '2026-11-01', ''),
      'meetings/2026-11-29 Monthly.md': meeting('Monthly', '2026-11-29', '', 'previous: "[[2026-11-01 Monthly]]"\n'),
    });
    expect(planNextMeeting(index, 'meetings/2026-11-29 Monthly.md', TODAY)).toMatchObject({ gapDays: 28, date: '2026-12-27' });
  });

  it('ticks topics on the last agenda that still have open actions, and topics gone quiet, and leaves the rest', async () => {
    const { index } = await setup(FILES);
    const plan = planNextMeeting(index, `meetings/${M2}.md`, TODAY);
    const by = Object.fromEntries(plan.topics.map((t) => [t.title, t]));
    expect(by['Hiring plan']).toMatchObject({ onLast: true, open: 2, checked: true });
    expect(by['Q1 budget']).toMatchObject({ onLast: true, open: 0, checked: false });
    // Office move was on the earlier agenda only: offered, not ticked (last discussed 14 days before the new date is not "quiet" yet).
    expect(by['Office move']).toMatchObject({ onLast: false, checked: false });
    expect(plan.topics.map((t) => t.title)).not.toContain('Vendor review'); // no meeting of the series ever mentioned it
  });

  it('offers the open actions of the meeting: lines in it, and lines that already link to a task note', async () => {
    const { store, index } = await setup(FILES);
    const path = `meetings/${M2}.md`;
    const first = planNextMeeting(index, path, TODAY);
    expect(first.actions.map((a) => [a.title, a.kind])).toEqual([
      ['Draft the JD', 'inline'],
      ['Send the budget draft', 'inline'],
    ]);
    const { makeTaskNote } = await import('../src/tasklink');
    await makeTaskNote(store, index, first.actions[0]!.key, TODAY);
    expect(planNextMeeting(index, path, TODAY).actions.map((a) => [a.title, a.kind])).toEqual([
      ['Draft the JD', 'linked'],
      ['Send the budget draft', 'inline'],
    ]);
  });

  it('refuses a note that is not a meeting', async () => {
    const { index } = await setup({ 'a.md': '# A\n' });
    expect(() => planNextMeeting(index, 'a.md', TODAY)).toThrow(/not a meeting/);
  });
});

describe('making the next meeting', () => {
  const T = meetingTemplate(undefined);
  const OLD = `meetings/${M2}.md`;

  it('makes the note from the Meeting template with series, previous, topics under the agenda and actions as links', async () => {
    const { store, index } = await setup(FILES);
    const plan = planNextMeeting(index, OLD, TODAY);
    const r = await makeNextMeeting(
      store,
      index,
      OLD,
      { date: '2026-12-07', topics: ['topics/Hiring plan.md', 'topics/Q1 budget.md'], actions: plan.actions.map((a) => a.key) },
      TODAY,
      T,
    );
    expect(r.path).toBe('meetings/2026-12-07 Leadership meeting.md');
    const text = await store.read(r.path);
    expect(text).toBe(
      [
        '---',
        'title: Leadership meeting',
        'type: meeting',
        'date: 2026-12-07',
        'project: transformhj',
        'people: [ken, sam]',
        'tags: [meeting]',
        'series: Leadership meeting',
        `previous: "[[${M2}]]"`,
        '---',
        '',
        '## Agenda',
        '- [[Hiring plan]]',
        '- [[Q1 budget]]',
        '',
        '## Decisions',
        '',
        '## Action items',
        '- [ ] [[Draft the JD]]',
        '- [ ] [[Send the budget draft]]',
        '- [ ] ',
        '',
      ].join('\n'),
    );
    expect(r.cursor).toBe(text.indexOf('- [ ] \n') + '- [ ] '.length);
    // The chain is there, and so is the lineage of each action.
    expect(meetingChain(index, r.path).previous?.path).toBe(OLD);
    expect(meetingChain(index, OLD).next.map((m) => m.path)).toEqual([r.path]);
  });

  it("puts the next meeting in the folder of the one before it, not in the template's folder", async () => {
    const deep = 'projects/transformhj/meetings/daily pmo/2026-12-04 Leadership meeting.md';
    const { store, index } = await setup({ ...FILES, [deep]: FILES[OLD] as string });
    const r = await makeNextMeeting(store, index, deep, { date: '2026-12-07', topics: [], actions: [] }, TODAY, T);
    expect(r.path).toBe('projects/transformhj/meetings/daily pmo/2026-12-07 Leadership meeting.md');
    expect((await store.list()).some((f) => f.path === 'meetings/2026-12-07 Leadership meeting.md')).toBe(false);
    expect(await store.read(r.path)).toContain('series: Leadership meeting');
    // The preview in the dialog names the same file.
    const plan = planNextMeeting(index, deep, TODAY);
    expect(previewNextMeeting(index, plan, { date: '2026-12-08', topics: [], actions: [] }, TODAY, T).path).toBe(
      'projects/transformhj/meetings/daily pmo/2026-12-08 Leadership meeting.md',
    );
    // A meeting at the top of the folder makes the next one there too.
    const top = await setup({ 'old meeting.md': FILES[OLD] as string });
    const t = await makeNextMeeting(top.store, top.index, 'old meeting.md', { date: '2026-12-07', topics: [], actions: [] }, TODAY, T);
    expect(t.path).toBe('2026-12-07 Leadership meeting.md');
  });

  it('turns the carried lines of the last meeting into links to task notes, and changes nothing else in it', async () => {
    const { store, index } = await setup(FILES);
    const before = await store.read(OLD);
    const plan = planNextMeeting(index, OLD, TODAY);
    const r = await makeNextMeeting(store, index, OLD, { date: '2026-12-07', topics: [], actions: plan.actions.map((a) => a.key) }, TODAY, T);
    expect(r.tasks).toHaveLength(2);
    expect(await store.read(OLD)).toBe(
      before
        .replace('- [ ] Draft the JD @sam due:2026-12-04', '- [ ] [[Draft the JD]]')
        .replace('- [ ] Send the budget draft @ken due:2026-12-02', '- [ ] [[Send the budget draft]]'),
    );
    const jd = await store.read('tasks/Draft the JD.md');
    expect(jd).toContain('due: 2026-12-04');
    expect(jd).toContain('people: [sam]');
    expect(jd).toContain(`source: "[[${M2}]]"`);
  });

  it('carries only what is ticked, and leaves an action behind when it is not', async () => {
    const { store, index } = await setup(FILES);
    const plan = planNextMeeting(index, OLD, TODAY);
    const keep = plan.actions.find((a) => a.title === 'Send the budget draft')!;
    const r = await makeNextMeeting(store, index, OLD, { date: '2026-12-07', topics: [], actions: [keep.key] }, TODAY, T);
    const text = await store.read(r.path);
    expect(text).toContain('- [ ] [[Send the budget draft]]');
    expect(text).not.toContain('Draft the JD');
    expect(await store.read(OLD)).toContain('- [ ] Draft the JD @sam due:2026-12-04'); // untouched
    expect(text).not.toContain('## Topics'); // no topics chosen: the template's agenda is left as it is
  });

  it('ticking a carried action in either meeting ticks it in both', async () => {
    const { store, index } = await setup(FILES);
    const plan = planNextMeeting(index, OLD, TODAY);
    const r = await makeNextMeeting(store, index, OLD, { date: '2026-12-07', topics: [], actions: plan.actions.map((a) => a.key) }, TODAY, T);
    const task = r.tasks.find((t) => t.path.endsWith('Draft the JD.md'))!;
    await setTaskDone(store, index, task.taskId, true);
    await syncTaskLinks(store, index);
    expect(await store.read(r.path)).toContain('- [x] [[Draft the JD]]');
    expect(await store.read(OLD)).toContain('- [x] [[Draft the JD]]');
  });

  it('adds " 2" to the name and title when that meeting already exists, and never overwrites it', async () => {
    const { store, index } = await setup({ ...FILES, 'meetings/2026-12-07 Leadership meeting.md': 'mine\n' });
    const r = await makeNextMeeting(store, index, OLD, { date: '2026-12-07', topics: [], actions: [] }, TODAY, T);
    expect(r.path).toBe('meetings/2026-12-07 Leadership meeting 2.md');
    expect(await store.read('meetings/2026-12-07 Leadership meeting.md')).toBe('mine\n');
    expect(await store.read(r.path)).toContain('title: "Leadership meeting 2"');
  });

  it('puts topics in a new Topics section when the template has no agenda, and uses a custom Meeting template', async () => {
    const { store, index } = await setup({ ...FILES });
    const custom = { ...T, folder: 'mtg', filename: '{{title}} {{date}}', body: '\n## Notes\n{{cursor}}\n' };
    const r = await makeNextMeeting(store, index, OLD, { date: '2026-12-07', topics: ['topics/Hiring plan.md'], actions: [] }, TODAY, custom);
    // The file name pattern comes from the template; the folder is the previous meeting's, not the template's `mtg`.
    expect(r.path).toBe('meetings/Leadership meeting 2026-12-07.md');
    expect((await store.read(r.path)).endsWith('## Notes\n\n## Topics\n- [[Hiring plan]]\n')).toBe(true);
  });

  it('shows the same file in the preview that it then makes (task notes named as they will be)', async () => {
    const { store, index } = await setup(FILES);
    const plan = planNextMeeting(index, OLD, TODAY);
    const opts = { date: '2026-12-07', topics: ['topics/Hiring plan.md'], actions: plan.actions.map((a) => a.key) };
    const preview = previewNextMeeting(index, plan, opts, TODAY, T);
    const r = await makeNextMeeting(store, index, OLD, opts, TODAY, T);
    expect(await store.read(r.path)).toBe(preview.content);
    expect(r.path).toBe(preview.path);
  });

  it('refuses a missing date', async () => {
    const { store, index } = await setup(FILES);
    await expect(makeNextMeeting(store, index, OLD, { date: '', topics: [], actions: [] }, TODAY, T)).rejects.toThrow(/Pick a date/);
  });
});

describe('the name of the next meeting in a series', () => {
  it('moves a leading day in the title to the new day in the same style, and leaves other titles alone', () => {
    expect(nextMeetingName('2026.12.17 - Herff Jones Daily PMO', '2026-12-28')).toBe('2026.12.28 - Herff Jones Daily PMO');
    expect(nextMeetingName('2026-12-17 Standup', '2027-01-03')).toBe('2027-01-03 Standup');
    expect(nextMeetingName('2026.1.7 Review', '2026-02-09')).toBe('2026.2.9 Review');
    expect(nextMeetingName('Weekly sync', '2026-12-28')).toBe('Weekly sync');
    expect(nextMeetingName('2026 plan', '2026-12-28')).toBe('2026 plan');
    expect(startsWithDate('2026.12.17 - X')).toBe(true);
    expect(startsWithDate('Weekly 2026-12-17')).toBe(false);
  });

  const DAILY = {
    'pmo/2026-12-28 2026.12.17 - Herff Jones Daily PMO.md':
      '---\ntitle: "2026.12.17 - Herff Jones Daily PMO"\ntype: meeting\ndate: 2026-12-28\n---\n## Agenda\n-\n',
  };
  const from = 'pmo/2026-12-28 2026.12.17 - Herff Jones Daily PMO.md';

  it('a title that begins with a day gives a file named for that day once, not the day twice', async () => {
    const { index } = await setup(DAILY);
    const plan = planNextMeeting(index, from, TODAY);
    const r = previewNextMeeting(index, plan, { date: '2026-12-29', topics: [], actions: [] }, TODAY, meetingTemplate(undefined));
    expect(r.path).toBe('pmo/2026.12.29 - Herff Jones Daily PMO.md');
    expect(r.content).toContain('title: 2026.12.29 - Herff Jones Daily PMO');
  });

  it('a name typed in the dialog is both the title and the file name, and what is written is what was previewed', async () => {
    const { store, index } = await setup(DAILY);
    const plan = planNextMeeting(index, from, TODAY);
    const opts = { date: '2026-12-29', name: '2026.12.29 - Daily PMO (Dana out)', topics: [], actions: [] };
    expect(previewNextMeeting(index, plan, opts, TODAY, meetingTemplate(undefined)).path).toBe('pmo/2026.12.29 - Daily PMO (Dana out).md');
    const made = await makeNextMeeting(store, index, from, opts, TODAY, meetingTemplate(undefined));
    expect(made.path).toBe('pmo/2026.12.29 - Daily PMO (Dana out).md');
    expect(await store.read(made.path)).toContain('title: 2026.12.29 - Daily PMO (Dana out)');
  });

  it('a name without a day keeps the day in front of the file name, as before', async () => {
    const { index } = await setup(FILES);
    const plan = planNextMeeting(index, `meetings/${M2}.md`, TODAY);
    const r = previewNextMeeting(index, plan, { date: '2026-12-07', name: 'Leadership offsite', topics: [], actions: [] }, TODAY, meetingTemplate(undefined));
    expect(r.path).toBe('meetings/2026-12-07 Leadership offsite.md');
  });
});
