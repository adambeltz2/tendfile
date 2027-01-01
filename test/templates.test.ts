import { describe, expect, it } from 'vitest';
import { addTaskNote, cleanTaskText, taskFileName } from '../src/capture';
import { VaultIndex } from '../src/index';
import { insertTaskLine } from '../src/inline-capture';
import { MemoryStorage } from '../src/memory-storage';
import {
  BUILT_IN,
  clock,
  createFromTemplate,
  freePath,
  numberTitle,
  loadTemplates,
  parseTemplateFile,
  promptDefault,
  renderTemplate,
  saveTemplateFile,
  slug,
  STARTER_TEMPLATE,
  templateExtras,
  templateFiles,
  templateFromNote,
  templateToFile,
} from '../src/templates';

const TODAY = '2026-11-21';
const byName = (n: string) => BUILT_IN.find((t) => t.name === n)!;

async function setup(files: Record<string, string> = {}) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

describe('the Daily journal template', () => {
  it('has Priorities, Tasks, Notes and End of day, in that order, with the cursor under Priorities', () => {
    const r = renderTemplate(byName('Daily journal'), {}, TODAY);
    expect(r.path).toBe('journal/2026-11-21.md');
    expect(r.content).toBe(
      '---\ntitle: 2026-11-21\ntype: journal\ndate: 2026-11-21\n---\n\n## Priorities\n- \n\n## Tasks\n- \n\n## Notes\n- \n\n## End of day\n- \n',
    );
    expect(r.cursor).toBe(r.content.indexOf('## Priorities\n') + '## Priorities\n- '.length); // in the first bullet, ready to type
  });
  it('a task added to the journal lands under its Tasks heading, not under Priorities', () => {
    const r = renderTemplate(byName('Daily journal'), {}, TODAY);
    const added = insertTaskLine(r.content, '- [ ] Call Dana').content;
    expect(added).toContain('## Tasks\n- [ ] Call Dana\n');
    expect(added.indexOf('## Priorities')).toBeLessThan(added.indexOf('Call Dana'));
    expect(added.indexOf('Call Dana')).toBeLessThan(added.indexOf('## Notes'));
  });
  it('the empty bullet under Tasks is filled in by the first task, not left empty above it, and the other sections are untouched', () => {
    const r = renderTemplate(byName('Daily journal'), {}, TODAY);
    const added = insertTaskLine(r.content, '- [ ] Call Dana');
    expect(added.before).toBe('- ');
    expect(added.content).toBe(r.content.replace('## Tasks\n- \n', '## Tasks\n- [ ] Call Dana\n'));
    const second = insertTaskLine(added.content, '- [ ] Email Sam');
    expect(second.content).toContain('## Tasks\n- [ ] Call Dana\n- [ ] Email Sam\n\n## Notes\n- \n');
  });
});

describe('renderTemplate', () => {
  it('fills prompts and date variables and works out the path', () => {
    const r = renderTemplate(byName('Meeting'), { title: 'Kickoff', attendees: 'dana, sam', project: 'site' }, TODAY);
    expect(r.path).toBe('meetings/Kickoff.md');
    expect(r.content).toContain('title: Kickoff\ntype: meeting\ndate: 2026-11-21\nproject: site\npeople: [dana, sam]\ntags: [meeting]');
    expect(r.content).toContain('- [ ] ');
  });

  it('the Meeting template asks for a series and writes it, or leaves it empty', () => {
    const t = byName('Meeting');
    expect(t.prompts.map((p) => p.id)).toContain('series');
    const named = renderTemplate(t, { title: 'Sync', attendees: '', project: '', series: 'Leadership sync' }, TODAY);
    expect(named.content).toContain('tags: [meeting]\nseries: Leadership sync\nprevious:');
    const none = renderTemplate(t, { title: 'Sync', attendees: '', project: '' }, TODAY);
    expect(none.content).not.toContain('{{');
    expect(none.content).toMatch(/\nseries:\s*\nprevious:/);
  });

  it('places the cursor where {{cursor}} was and removes the marker', () => {
    const r = renderTemplate(byName('Meeting'), { title: 'x', attendees: '' }, TODAY);
    expect(r.content).not.toContain('{{');
    expect(r.cursor).toBeDefined();
    expect(r.content.slice((r.cursor as number) - 6, r.cursor)).toBe('- [ ] ');
  });

  it('computes date offsets for prompt defaults', () => {
    const due = byName('Task').prompts.find((p) => p.id === 'due')!;
    expect(promptDefault(due, TODAY)).toBe('2026-11-28');
  });

  it('removes characters that are not allowed in file names', () => {
    const r = renderTemplate(byName('Note'), { title: 'a/b: c?' }, TODAY);
    expect(r.path).toBe('inbox/a-b- c-.md');
  });

  it('a task template creates a file the parser treats as a task', async () => {
    const { store, index } = await setup();
    await createFromTemplate(store, index, byName('Task'), { title: 'Write launch email', due: '2026-11-24' }, TODAY);
    expect(index.tasks()).toMatchObject([{ kind: 'file', title: 'Write launch email', due: '2026-11-24', status: 'todo' }]);
  });
});

describe('createFromTemplate', () => {
  it('never overwrites: a taken name gets a number', async () => {
    const { store, index } = await setup({ 'inbox/Idea.md': 'mine' });
    const r = await createFromTemplate(store, index, byName('Note'), { title: 'Idea' }, TODAY);
    expect(r.path).toBe('inbox/Idea 2.md');
    expect(await store.read('inbox/Idea.md')).toBe('mine');
    const r3 = await createFromTemplate(store, index, byName('Note'), { title: 'Idea' }, TODAY);
    expect(r3.path).toBe('inbox/Idea 3.md');
  });
});

describe('template files', () => {
  const file = `---\ntendfile:\n  name: Weekly review\n  folder: reviews\n  filename: "{{date}} review"\n  description: Look back\ntitle: Review {{date}}\ntags: [review]\n---\n## Wins\n{{cursor}}\n## Next week {{focus}}\n`;

  it('reads settings, strips them from the new file and finds prompts', () => {
    const t = parseTemplateFile('.tendfile/templates/review.md', file)!;
    expect(t).toMatchObject({ name: 'Weekly review', folder: 'reviews', description: 'Look back' });
    expect(t.fm).toBe('title: Review {{date}}\ntags: [review]');
    expect(t.prompts.map((p) => p.id)).toEqual(['focus']);
    const r = renderTemplate(t, { focus: 'launch' }, TODAY);
    expect(r.path).toBe('reviews/2026-11-21 review.md');
    expect(r.content).not.toContain('tendfile');
    expect(r.content).toContain('## Next week launch');
  });

  it('ignores a markdown file without tendfile settings', () => {
    expect(parseTemplateFile('t.md', '---\ntitle: x\n---\nbody')).toBeNull();
    expect(parseTemplateFile('t.md', 'no frontmatter')).toBeNull();
  });

  it('loads user templates from the hidden folder and lets them replace a built-in', async () => {
    const own = file.replace('Weekly review', 'Meeting');
    const { store } = await setup({ '.tendfile/templates/review.md': file, '.tendfile/templates/meeting.md': own });
    const all = await loadTemplates(store);
    expect(all.map((t) => t.name)).toEqual([
      'Note',
      'Task',
      'Project',
      'Project task',
      'Project note',
      'Quick note',
      'Snippet',
      'Topic',
      'Daily journal',
      'Person',
      'Weekly review',
      'Meeting',
    ]);
    expect(all.find((t) => t.name === 'Meeting')!.source).toBe('.tendfile/templates/meeting.md');
  });
});

describe('cleanTaskText', () => {
  it('makes one line of text, without list or checkbox markup', () => {
    expect(cleanTaskText('- [ ] Buy milk\nand eggs')).toBe('Buy milk and eggs');
  });
});

describe('task files', () => {
  it('start with a created date and empty tags and people to fill in', async () => {
    const { store, index } = await setup();
    const r = await createFromTemplate(store, index, byName('Task'), { title: 'Write launch email', due: '2026-11-24' }, TODAY);
    expect(r.content).toBe('---\ntitle: Write launch email\nstatus: todo\ntype: task\ndue: 2026-11-24\ncreated: 2026-11-21\ntags: []\npeople: []\n---\n\n\n');
    expect(index.tasks()[0]).toMatchObject({ title: 'Write launch email', created: '2026-11-21', who: [] });
  });

  it('read people from the frontmatter as @names, like an inline task', async () => {
    const { index } = await setup({ 'tasks/a.md': '---\nstatus: todo\ntype: task\npeople: [Dana, "Sam Lee"]\ncreated: 2026-11-20\n---\n' });
    expect(index.tasks()[0]).toMatchObject({ who: ['@dana', '@sam-lee'], created: '2026-11-20' });
  });
});

describe('projects', () => {
  it('slug makes folder-friendly names', () => {
    expect(slug('Kitchen Remodel!')).toBe('kitchen-remodel');
    expect(slug('  Café & Bar 2026 ')).toBe('café-bar-2026');
  });

  it('a new project is a folder with a note named after it, numbered after the last one', async () => {
    const { store, index } = await setup({ 'projects/a/index.md': '---\ntype: project\nactive: true\nsortOrder: 4\n---\n' });
    expect(templateExtras(index)).toEqual({ sortOrder: '5' });
    const r = await createFromTemplate(store, index, byName('Project'), { title: 'Kitchen Remodel', goal: 'New cabinets' }, TODAY);
    expect(r.path).toBe('projects/kitchen-remodel/kitchen-remodel.md');
    expect(r.content).toBe(
      '---\ntitle: Kitchen Remodel\ntype: project\nactive: true\nsortOrder: 5\ncreated: 2026-11-21\ntags: []\n---\n\n## Goal\nNew cabinets\n\n## Milestones\n\n\n## Notes\n- \n\n## Tasks\n<!--\nAdd a task here as a checkbox line, one per line: a dash, a space, [ ], a space, then the text.\nFor example, the line  - [ ] Call the supplier @dana due:friday  makes a task with a person and a date.\nOr use "+ Task" at the top of this project to make a task as its own note.\n-->\n',
    );
    // The explanation is a comment, so a new project starts with no blank or example task.
    await index.refreshFile(r.path);
    expect(index.tasks()).toEqual([]);
    expect(r.content.indexOf('## Milestones')).toBeGreaterThan(r.content.indexOf('## Goal'));
  });

  it('the first project is number 1', async () => {
    const { index } = await setup();
    expect(templateExtras(index)).toEqual({ sortOrder: '1' });
  });

  it('project tasks and notes are filed inside the project and say which project they belong to', async () => {
    const { store, index } = await setup();
    const vals = { projectDir: 'projects/kitchen-remodel', projectName: 'kitchen-remodel' };
    const task = await createFromTemplate(store, index, byName('Project task'), { ...vals, title: 'Order cabinets', due: '2026-11-28' }, TODAY);
    expect(task.path).toBe('projects/kitchen-remodel/tasks/Order cabinets.md');
    expect(task.content).toContain('project: kitchen-remodel\ntags: []\npeople: []');
    const note = await createFromTemplate(store, index, byName('Project note'), { ...vals, title: 'Quote from Dana' }, TODAY);
    expect(note.path).toBe('projects/kitchen-remodel/Quote from Dana.md');
    expect(note.content).toContain('created: 2026-11-21\nproject: kitchen-remodel');
    // A project at the top level files into tasks/ with no leading slash.
    expect(renderTemplate(byName('Project task'), { projectDir: '', projectName: 'x', title: 'T', due: '' }, TODAY).path).toBe('tasks/T.md');
  });
});

describe('addTaskNote', () => {
  async function setup(files: Record<string, string> = {}) {
    const store = new MemoryStorage(files);
    const index = new VaultIndex(store);
    await index.scan();
    return { store, index };
  }

  it('writes a priority into the frontmatter, and ignores one that is not a letter', async () => {
    const { store, index } = await setup();
    const r = await addTaskNote(store, index, { title: 'Urgent', created: '2026-11-21', priority: 'A' });
    expect(await store.read(r.path)).toBe('---\ntitle: Urgent\nstatus: todo\ntype: task\npriority: A\ncreated: 2026-11-21\ntags: []\npeople: []\n---\n\n');
    expect(index.getTask(r.taskId)?.priority).toBe('A');
    const s = await addTaskNote(store, index, { title: 'Odd', created: '2026-11-21', priority: 'high' });
    expect(await store.read(s.path)).not.toContain('priority');
  });

  it('makes the task its own note with status, dates, people and tags, and indexes it as a task', async () => {
    const { store, index } = await setup();
    const r = await addTaskNote(store, index, { title: 'Call Dana', due: '2026-11-24', created: '2026-11-21', tags: ['#launch'], people: ['@dana', 'sam'] });
    expect(r.path).toBe('tasks/Call Dana.md');
    expect(await store.read(r.path)).toBe(
      '---\ntitle: Call Dana\nstatus: todo\ntype: task\ndue: 2026-11-24\ncreated: 2026-11-21\ntags: [launch]\npeople: [dana, sam]\n---\n\n',
    );
    const t = index.getTask(r.taskId)!;
    expect(t).toMatchObject({ kind: 'file', title: 'Call Dana', due: '2026-11-24', done: false, status: 'todo' });
    expect(t.who).toEqual(expect.arrayContaining(['@dana']));
  });

  it('files a project task in the project folder with project:, leaves out an empty due, and never overwrites', async () => {
    const { store, index } = await setup();
    const input = { title: 'Order: cabinets?', created: '2026-11-21', project: { name: 'kitchen-remodel', dir: 'projects/kitchen-remodel' } };
    const a = await addTaskNote(store, index, input);
    const b = await addTaskNote(store, index, input);
    expect([a.path, b.path]).toEqual(['projects/kitchen-remodel/tasks/Order- cabinets.md', 'projects/kitchen-remodel/tasks/Order- cabinets 2.md']);
    expect(await store.read(a.path)).toBe(
      '---\ntitle: "Order: cabinets?"\nstatus: todo\ntype: task\ncreated: 2026-11-21\nproject: kitchen-remodel\ntags: []\npeople: []\n---\n\n',
    );
    expect(index.getTask(a.taskId)?.title).toBe('Order: cabinets?');
  });

  it('needs a title, and file names are made safe', async () => {
    const { store, index } = await setup();
    await expect(addTaskNote(store, index, { title: '   ', created: '2026-11-21' })).rejects.toThrow('Type something');
    expect(taskFileName('a/b:c*d?')).toBe('a-b-c-d');
    expect(taskFileName('...')).toBe('Task');
    expect(taskFileName('x'.repeat(200))).toHaveLength(80);
  });
});

describe('Quick note', () => {
  it('is titled with the date and time, has a ready header, and puts the cursor in the body', () => {
    const t = BUILT_IN.find((x) => x.name === 'Quick note')!;
    expect(t.prompts).toEqual([]);
    const r = renderTemplate(t, { time: '14:35', timefile: '1435' }, '2026-11-21');
    expect(r.path).toBe('inbox/2026-11-21 1435.md');
    expect(r.content).toBe('---\ntitle: "2026-11-21 14:35"\ntype:\ncreated: 2026-11-21\nproject:\ntags: []\npeople: []\n---\n\n\n');
    expect(r.cursor).toBe(r.content.length - 1);
    expect(clock(new Date(2026, 10, 21, 9, 5))).toBe('09:05');
    expect(clock(new Date(2026, 10, 21, 9, 5), true)).toBe('0905');
  });
  it('uses the real time when none is given, and never overwrites a note made in the same minute', async () => {
    const t = BUILT_IN.find((x) => x.name === 'Quick note')!;
    const store = new MemoryStorage({});
    const index = new VaultIndex(store);
    const a = await createFromTemplate(store, index, t, { time: '10:00', timefile: '1000' }, '2026-11-21');
    const b = await createFromTemplate(store, index, t, { time: '10:00', timefile: '1000' }, '2026-11-21');
    expect([a.path, b.path]).toEqual(['inbox/2026-11-21 1000.md', 'inbox/2026-11-21 1000 2.md']);
    expect(renderTemplate(t, {}, '2026-11-21').content).toMatch(/title: "2026-11-21 \d\d:\d\d"/);
  });
});

describe('the same title twice', () => {
  it('numberTitle adds the number to the title and keeps the cursor on the same spot', () => {
    const c = '---\ntitle: Gift Shopping\ncreated: 2026-11-21\n---\n\nbody\n';
    const r = numberTitle(c, c.indexOf('body'), 2);
    expect(r.content).toBe('---\ntitle: "Gift Shopping 2"\ncreated: 2026-11-21\n---\n\nbody\n');
    expect(r.content.slice(r.cursor)).toBe('body\n');
    expect(numberTitle('no frontmatter', 3, 2)).toEqual({ content: 'no frontmatter', cursor: 3 });
    expect(numberTitle('---\ncreated: x\n---\nb', undefined, 2).content).toBe('---\ncreated: x\n---\nb');
  });

  it('a second note with the same name is saved beside the first with the number in its file name and title', async () => {
    const t = BUILT_IN.find((x) => x.name === 'Note')!;
    const store = new MemoryStorage({});
    const index = new VaultIndex(store);
    const a = await createFromTemplate(store, index, t, { title: 'Gift Shopping' }, '2026-11-21');
    const b = await createFromTemplate(store, index, t, { title: 'Gift Shopping' }, '2026-11-21');
    expect([a.path, b.path]).toEqual(['inbox/Gift Shopping.md', 'inbox/Gift Shopping 2.md']);
    expect(await store.read(a.path)).toContain('title: Gift Shopping\n');
    expect(await store.read(b.path)).toContain('title: "Gift Shopping 2"\n');
    expect(index.notes.get(b.path)?.title).toBe('Gift Shopping 2');
  });

  it('freePath says what a new note would really be called', () => {
    expect(freePath(new Set(['inbox/a.md', 'inbox/A 2.md']), 'inbox/a.md')).toEqual({ path: 'inbox/a 3.md', taken: true });
    expect(freePath(new Set(), 'inbox/a.md')).toEqual({ path: 'inbox/a.md', taken: false });
  });

  it('a second task note with the same title is numbered in its title as well', async () => {
    const store = new MemoryStorage({});
    const index = new VaultIndex(store);
    const a = await addTaskNote(store, index, { title: 'Call Dana', created: '2026-11-21' });
    const b = await addTaskNote(store, index, { title: 'Call Dana', created: '2026-11-21' });
    expect(index.getTask(a.taskId)?.title).toBe('Call Dana');
    expect(index.getTask(b.taskId)?.title).toBe('Call Dana 2');
  });
});

import { dateParts, peopleList } from '../src/templates';
describe('date variables', () => {
  it('gives the weekday, month, year, day, ISO week and a long date', () => {
    expect(dateParts('2026-11-23')).toEqual({
      weekday: 'Monday',
      weekdayshort: 'Mon',
      month: 'November',
      monthshort: 'Nov',
      year: '2026',
      day: '23',
      week: '48',
      datelong: 'Monday 23 November 2026',
    });
    expect(dateParts('2026-01-01').week).toBe('1');
    expect(dateParts('2027-01-01').week).toBe('53'); // a Friday in the last ISO week of 2026
    expect(dateParts('2024-12-30').week).toBe('1'); // already week 1 of 2025
  });
  it('expands in a rendered template', async () => {
    const { renderTemplate } = await import('../src/templates');
    const t = {
      name: 'Weekly',
      folder: 'weeks',
      filename: '{{year}}-W{{week}}',
      prompts: [],
      fm: 'title: Week {{week}}, {{datelong}}',
      body: '{{weekday}} {{month}}\n{{cursor}}',
    };
    const r = renderTemplate(t as never, {}, '2026-11-23');
    expect(r.path).toBe('weeks/2026-W48.md');
    expect(r.content).toBe('---\ntitle: Week 48, Monday 23 November 2026\n---\nMonday November\n');
  });
});

describe('reuse', () => {
  it('is on for the daily journal, and a template file can ask for it', async () => {
    const { BUILT_IN, parseTemplateFile } = await import('../src/templates');
    expect(BUILT_IN.find((t) => t.name === 'Daily journal')?.reuse).toBe(true);
    expect(BUILT_IN.find((t) => t.name === 'Note')?.reuse).toBeFalsy();
    const t = parseTemplateFile(
      '.tendfile/templates/Daily.md',
      '---\ntendfile:\n  name: Daily\n  folder: days\n  filename: "{{date}}"\n  reuse: true\n---\nbody\n',
    );
    expect(t?.reuse).toBe(true);
  });
});

describe('names of people written by templates', () => {
  it('files a person as a lower-case, hyphenated name and keeps the name as the title', () => {
    const r = renderTemplate(byName('Person'), { title: 'Eric Zinn', company: '' }, '2026-11-25');
    expect(r.path).toBe('people/eric-zinn.md');
    expect(r.content).toContain('title: Eric Zinn\ntype: person');
  });
  it('writes the people of a meeting as lower-case hyphenated names, however they were typed', () => {
    const r = renderTemplate(byName('Meeting'), { title: 'Sync', attendees: 'Eric Zinn, @Ken Moore,  dana ', project: '' }, '2026-11-25');
    expect(r.content).toContain('people: [eric-zinn, ken-moore, dana]');
  });
  it('peopleList drops empty names and strips marks', () => {
    expect(peopleList(' ,@Jo-Lee  Dawson,, Ünï Name ')).toBe('jo-lee-dawson, ünï-name');
  });
  it('keeps a slash (or any character a file name cannot hold) out of the file name, so the folder will accept it', () => {
    expect(renderTemplate(byName('Meeting'), { title: 'Ken / Adam 1x1', attendees: '', project: '' }, '2026-11-25').path).toBe('meetings/Ken - Adam 1x1.md');
    expect(renderTemplate(byName('Note'), { title: 'A\\B: C?*"<>|' }, '2026-11-25').path).not.toMatch(/[\\:?*"<>|]/);
    expect(renderTemplate(byName('Project'), { title: 'Ops / Support' }, '2026-11-25').path).toBe('projects/ops-support/ops-support.md');
  });
});

describe('Meeting file names', () => {
  it('uses the title you typed as the file name and never adds a date of its own', () => {
    expect(renderTemplate(byName('Meeting'), { title: '2026.12.04 - Koffee with Ken', attendees: '', project: '' }, '2026-12-04').path).toBe(
      'meetings/2026.12.04 - Koffee with Ken.md',
    );
    expect(renderTemplate(byName('Meeting'), { title: 'Koffee with Ken', attendees: '', project: '' }, '2026-12-04').path).toBe('meetings/Koffee with Ken.md');
  });
  it('a taken name still gets a number, so nothing is overwritten', () => {
    const r = renderTemplate(byName('Meeting'), { title: 'Sync', attendees: '', project: '' }, '2026-12-04');
    expect(freePath(new Set(['meetings/Sync.md']), r.path).path).toBe('meetings/Sync 2.md');
  });
});

describe('more date variables', () => {
  const t = (body: string) => parseTemplateFile('t.md', `---\ntendfile:\n  name: T\n  folder: x\n  filename: f\n---\n${body}`)!;
  const out = (body: string, today = '2026-11-25') => renderTemplate(t(body), {}, today).content; // a Wednesday

  it('moves a date backwards as well as forwards', () => {
    expect(out('{{date-1d}} {{date+1d}} {{date-30d}}')).toBe('2026-11-24 2026-11-26 2026-10-26');
  });
  it('gives the Monday and the Sunday of the week, which also move by days', () => {
    expect(out('{{weekstart}} {{weekend}} {{weekstart+7d}} {{weekend-7d}}')).toBe('2026-11-23 2026-11-29 2026-11-30 2026-11-22');
    expect(out('{{weekstart}} {{weekend}}', '2026-11-23')).toBe('2026-11-23 2026-11-29'); // on a Monday
    expect(out('{{weekstart}} {{weekend}}', '2026-11-29')).toBe('2026-11-23 2026-11-29'); // on a Sunday
  });
  it('gives short names and the date with the time', () => {
    expect(out('{{weekdayshort}} {{monthshort}}')).toBe('Wed Nov');
    expect(out('{{datetime}}')).toMatch(/^2026-11-25 \d\d:\d\d$/);
  });
  it('none of them is asked for as a prompt (a date part used to be)', () => {
    const made = t('{{weekday}} {{weekdayshort}} {{month}} {{year}} {{week}} {{weekstart}} {{datetime}} {{datelong}} {{who}}');
    expect(made.prompts.map((p) => p.id)).toEqual(['who']);
  });
});

describe('templateFromNote and saveTemplateFile', () => {
  const note =
    '---\ntitle: Kickoff with Acme\ntype: meeting\ndate: 2026-11-20\ncreated: 2026-11-01\naliases:\n  - kick\n  - ko\npinned: true\ntags: [client]\n---\n## Agenda\n- [ ] Intro\n';

  it('keeps the body and the fields, and makes the title and date new each time', () => {
    const text = templateFromNote(note, { name: 'Client kickoff', description: 'From a real one', folder: 'meetings' });
    const t = parseTemplateFile('.tendfile/templates/client-kickoff.md', text)!;
    expect(t).toMatchObject({ name: 'Client kickoff', description: 'From a real one', folder: 'meetings', filename: '{{title}}' });
    expect(t.fm).toBe('title: {{title}}\ntype: meeting\ndate: {{date}}\ntags: [client]');
    expect(t.body).toBe('## Agenda\n- [ ] Intro\n');
    expect(t.prompts.map((p) => p.id)).toEqual(['title']);
    const r = renderTemplate(t, { title: 'Kickoff with Beta' }, TODAY);
    expect(r.path).toBe('meetings/Kickoff with Beta.md');
    expect(r.content).toBe('---\ntitle: Kickoff with Beta\ntype: meeting\ndate: 2026-11-21\ntags: [client]\n---\n## Agenda\n- [ ] Intro\n');
  });

  it('a note with no front matter becomes a template with a title to fill in', () => {
    const t = parseTemplateFile('t.md', templateFromNote('Just text\n', { name: 'Plain', folder: '' }))!;
    expect(t.folder).toBe('inbox');
    expect(t.fm).toBe('title: {{title}}');
    expect(t.body).toBe('Just text\n');
  });

  it('writes the file into the hidden templates folder, never over another, and loadTemplates finds it', async () => {
    const { store } = await setup();
    const text = templateFromNote(note, { name: 'Client kickoff', folder: 'meetings' });
    const a = await saveTemplateFile(store, 'Client kickoff', text);
    const b = await saveTemplateFile(store, 'Client kickoff', text);
    expect([a, b]).toEqual(['.tendfile/templates/client-kickoff.md', '.tendfile/templates/client-kickoff-2.md']);
    expect(await store.read(a)).toBe(text);
    expect((await loadTemplates(store)).filter((x) => x.name === 'Client kickoff')).toHaveLength(2);
  });
});

describe('templateToFile and templateFiles', () => {
  it('every built-in template written out and read back is the same template', () => {
    for (const t of BUILT_IN) {
      const back = parseTemplateFile('x.md', templateToFile(t))!;
      expect(back, t.name).toMatchObject({
        name: t.name,
        description: t.description,
        folder: t.folder,
        filename: t.filename,
        prompts: t.prompts,
        fm: t.fm,
        body: t.body,
        reuse: t.reuse === true,
        ...(t.hidden ? { hidden: true } : {}),
      });
    }
  });

  it('the starter template is a template, with a title to ask for', () => {
    const t = parseTemplateFile('x.md', STARTER_TEMPLATE)!;
    expect(t.name).toBe('My template');
    expect(t.prompts.map((p) => p.id)).toEqual(['title']);
  });

  it('lists every file in the templates folder and says which are not templates', async () => {
    const { store } = await setup({
      '.tendfile/templates/b.md': STARTER_TEMPLATE,
      '.tendfile/templates/a.md': '---\ntitle: plain\n---\nnot a template\n',
      '.tendfile/templates/notes.txt': 'ignored',
    });
    const list = await templateFiles(store);
    expect(list.map((f) => [f.path, f.template?.name ?? null])).toEqual([
      ['.tendfile/templates/a.md', null],
      ['.tendfile/templates/b.md', 'My template'],
    ]);
  });
});
