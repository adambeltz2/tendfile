import { describe, expect, it } from 'vitest';
import { applyFix, fieldIssues, normalizeDate, normalizeStatus, applyFieldFix } from '../src/fields';
import {
  ageSince,
  staleDays,
  applyFilters,
  currentView,
  dueMatches,
  filtersForView,
  groupTasks,
  hubTasks,
  newFilters,
  NO_FILTERS,
  summarize,
  taskContext,
  viewAfterNowClick,
  viewCounts,
  viewLit,
} from '../src/hub';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { ALL_PROJECTS } from '../src/projects';

const TODAY = '2026-11-21';
const FILES: Record<string, string> = {
  'projects/site/index.md':
    '---\ntitle: Website\ntype: project\nactive: true\n---\n# Website\n## Goal\nLaunch\n## Phase 1\n- [ ] Pick a host @sam due:2026-11-20\n- [x] Buy domain @dana\n## Phase 2\n- [ ] Write copy @dana #launch due:2026-11-23\n- [ ] Waiting for legal #waiting\n## Tasks\n- [ ] Loose task\n',
  'projects/site/tasks/Logo.md':
    '---\ntitle: Logo\nstatus: doing\ntype: task\ndue: 2026-11-25\nphase: Phase 1\npeople: [Dana]\ntags: [brand]\nproject: site\n---\n',
  'projects/site/tasks/Old.md': '---\ntitle: Old one\nstatus: Done\ntype: task\nproject: site\n---\n',
  'meetings/Kickoff.md': '---\ntitle: Kickoff\nproject: site\n---\n- [ ] Send notes @pat due:2026-12-30\n',
  'other.md': '- [ ] Not ours',
};
async function setup(files = FILES) {
  const index = new VaultIndex(new MemoryStorage(files));
  await index.scan();
  return index;
}

describe('field normalisation', () => {
  it('reads many spellings of a status and a date, and says no to the rest', () => {
    expect(normalizeStatus('In Progress')).toBe('doing');
    expect(normalizeStatus(' DONE ')).toBe('done');
    expect(normalizeStatus('blocked')).toBe('waiting');
    expect(normalizeStatus('banana')).toBeUndefined();
    expect(normalizeStatus(undefined)).toBeUndefined();
    expect(normalizeDate('2026-11-23')).toBe('2026-11-23');
    expect(normalizeDate('2026-11-23T10:00:00Z')).toBe('2026-11-23');
    expect(normalizeDate('Nov 23 2026')).toBe('2026-11-23');
    expect(normalizeDate('soon')).toBeUndefined();
    expect(normalizeDate('')).toBeUndefined();
  });
});

describe('hubTasks', () => {
  it("collects the project's tasks from its folder and from notes naming it, ", async () => {
    const tasks = await hubTasks(await setup(), 'projects/site/index.md');
    const t = (title: string) => tasks.find((x) => x.item.title === title)!;
    expect(tasks.map((x) => x.item.title).sort()).toEqual([
      'Buy domain',
      'Logo',
      'Loose task',
      'Old one',
      'Pick a host',
      'Send notes',
      'Waiting for legal',
      'Write copy',
    ]);
    expect(t('Pick a host')).toMatchObject({ status: 'todo', people: ['sam'], due: '2026-11-20' });
    expect(t('Write copy')).toMatchObject({ tags: ['launch'] });
    expect(t('Waiting for legal').status).toBe('waiting');
    expect(t('Logo')).toMatchObject({ status: 'doing', people: ['dana'] });
    expect(t('Old one').status).toBe('done'); // "Done" is read as done
    expect(t('Logo')).not.toHaveProperty('phase'); // headings are not read as phases any more
  });

  it('filters by person, tag, status, date and text, and hides done by default', async () => {
    const all = await hubTasks(await setup(), 'projects/site/index.md');
    const f = (p: object) =>
      applyFilters(all, { ...NO_FILTERS, ...p }, undefined, TODAY)
        .map((t) => t.item.title)
        .sort();
    expect(f({})).not.toContain('Buy domain');
    expect(f({ hideDone: false })).toContain('Buy domain');
    expect(f({ people: ['dana'] })).toEqual(['Logo', 'Write copy']);
    expect(f({ tags: ['launch'] })).toEqual(['Write copy']);
    expect(f({ statuses: ['doing', 'waiting'] })).toEqual(['Logo', 'Waiting for legal']);
    expect(f({ due: 'overdue' })).toEqual(['Pick a host']);
    expect(f({ due: 'today' })).toEqual([]); // nothing in this project is due on the day itself
    expect(f({ due: 'later' })).toEqual(['Logo', 'Send notes', 'Write copy']); // anything after today
    expect(f({ due: 'none' })).toEqual(['Loose task', 'Waiting for legal']);
    expect(f({ text: 'LOGO' })).toEqual(['Logo']);
    expect(f({ text: 'sam' })).toEqual(['Pick a host']);
  });

  it('groups by due, status, person and note, with counts', async () => {
    const all = await hubTasks(await setup(), 'projects/site/index.md');
    const g = (by: Parameters<typeof groupTasks>[1]) => groupTasks(all, by, TODAY).map((x) => `${x.title}:${x.items.length}`);
    expect(g('due')).toEqual(['Overdue:1', 'This week:2', 'Later:1', 'No date:2', 'Done:2']);
    expect(g('status')).toEqual(['To do:4', 'Doing:1', 'Waiting:1', 'Done:2']);
    expect(g('person')).toEqual(['@dana:3', '@pat:1', '@sam:1', 'Unassigned:3']);
    expect(groupTasks(all, 'due', TODAY).find((x) => x.key === 'overdue')?.late).toBe(true);
  });

  it('summarises progress, who has what and what is next', async () => {
    const all = await hubTasks(await setup(), 'projects/site/index.md');
    const s = summarize(all, TODAY, Date.now());
    expect(s).toMatchObject({ total: 8, done: 2, open: 6, overdue: 1 });
    expect(s.people[0]).toEqual({ name: '', open: 2 });
    expect(s.next.map((t) => t.item.title)).toEqual(['Pick a host', 'Write copy', 'Logo']);
    expect(s.weekly).toHaveLength(6);
  });

  it('copes with a project that has no tasks and notes with none of the fields', async () => {
    const index = await setup({ 'p/index.md': '---\ntype: project\n---\nJust text', 'p/plain.md': 'no frontmatter at all' });
    const all = hubTasks(index, 'p/index.md');
    expect(all).toEqual([]);
    expect(groupTasks(all, 'due', TODAY)).toEqual([]);
    expect(summarize(all, TODAY, Date.now())).toMatchObject({ total: 0, open: 0 });
  });
});

describe('tidying frontmatter', () => {
  const MESSY: Record<string, string> = {
    'projects/site/index.md': FILES['projects/site/index.md']!,
    'projects/site/tasks/a.md': '---\ntitle: A\nstatus: In Progress\ntype: task\nproject: site\n---\n',
    'projects/site/tasks/b.md': '---\ntitle: B\nstatus: banana\ntype: task\nproject: site\n---\n',
    'projects/site/tasks/c.md': '---\ntitle: C\nstatus: todo\ntype: task\ndeadline: Nov 23 2026\nmilestone: Beta\nowner: Dana\nproject: site\n---\n',
    'projects/site/tasks/d.md': '---\ntitle: D\ntype: task\nproject: site\n---\nno status yet\n',
    'projects/site/tasks/e.md': '---\ntitle: E\nstatus: todo\ntype: task\ndue: whenever\nproject: sitee\n---\n',
  };

  it('finds what differs from the standard and offers a fix only where it is safe', async () => {
    const index = await setup(MESSY);
    const issues = fieldIssues(index, [...index.notes.values()]);
    const by = (path: string) =>
      issues
        .filter((i) => i.path === `projects/site/tasks/${path}.md`)
        .map((i) => `${i.kind}${i.fix ? '+fix' : ''}`)
        .sort();
    expect(by('a')).toEqual(['status-value+fix']);
    expect(by('b')).toEqual(['unknown-status+fix']);
    expect(by('c')).toEqual(['alias-key+fix', 'alias-key+fix']); // deadline and owner; milestone is no longer read as a phase
    expect(by('d')).toEqual(['missing-status+fix']);
    expect(by('e')).toEqual(['project-name', 'unreadable-due']);
  });

  it('fixes change only the one key, byte for byte, and remove the alias', async () => {
    const store = new MemoryStorage(MESSY);
    const index = new VaultIndex(store);
    await index.scan();
    const issues = fieldIssues(index, [...index.notes.values()]);
    for (const i of issues.filter((x) => x.fix && x.path.endsWith('/a.md'))) await applyFieldFix(store, index, i);
    expect(await store.read('projects/site/tasks/a.md')).toBe('---\ntitle: A\nstatus: doing\ntype: task\nproject: site\n---\n');
    for (const i of issues.filter((x) => x.fix && x.path.endsWith('/c.md'))) await applyFieldFix(store, index, i);
    const c = await store.read('projects/site/tasks/c.md');
    expect(c).toContain('due: 2026-11-23');
    expect(c).toContain('milestone: Beta'); // left exactly as written
    expect(c).toContain('people: Dana');
    expect(c).not.toContain('deadline');
    expect(c).not.toContain('owner');
    expect(applyFix('---\ntitle: X\n---\nB', { key: 'status', value: 'todo', before: '', after: '' })).toBe('---\ntitle: X\nstatus: todo\n---\nB');
  });

  it('a clean vault has nothing to tidy', async () => {
    const index = await setup();
    expect(fieldIssues(index, [...index.notes.values()]).filter((i) => i.path.includes('/tasks/Logo'))).toEqual([]);
  });
});

describe('portfolio', () => {
  it('has one row per project with progress, open, overdue, next due and last change', async () => {
    const { portfolio } = await import('../src/hub');
    const index = await setup({
      ...FILES,
      'projects/kitchen/index.md': '---\ntitle: Kitchen\ntype: project\nactive: true\nsortOrder: 2\n---\n- [x] Order sink\n- [ ] Pick tiles due:2026-12-01\n',
    });
    const rows = portfolio(index, TODAY);
    const site = rows.find((r) => r.project.title === 'Website')!;
    const kitchen = rows.find((r) => r.project.title === 'Kitchen')!;
    expect(site).toMatchObject({ total: 8, done: 2, open: 6, overdue: 1, nextDue: '2026-11-20' });
    expect(kitchen).toMatchObject({ total: 2, done: 1, open: 1, overdue: 0, nextDue: '2026-12-01' });
    expect(site.lastChange).toBeGreaterThan(0);
  });
});

describe('all tasks across projects', () => {
  it('covers every note and can group by project, with several projects and none', async () => {
    const { VaultIndex } = await import('../src/index');
    const { MemoryStorage } = await import('../src/memory-storage');
    const { ALL_PROJECTS } = await import('../src/projects');
    const store = new MemoryStorage({
      'projects/a/index.md': '---\ntitle: A\ntype: project\n---\n- [ ] In A\n',
      'projects/b/index.md': '---\ntitle: B\ntype: project\n---\n',
      'tasks/Shared.md': '---\ntitle: Shared\nstatus: todo\ntype: task\nproject: [a, b]\n---\n',
      'loose.md': '- [ ] Nowhere\n',
    });
    const index = new VaultIndex(store);
    await index.scan();
    const all = hubTasks(index, ALL_PROJECTS);
    expect(all.map((t) => t.item.title).sort()).toEqual(['In A', 'Nowhere', 'Shared']);
    const groups = groupTasks(all, 'project', '2026-11-23');
    const by = Object.fromEntries(groups.map((g) => [g.title, g.items.map((t) => t.item.title).sort()]));
    expect(by['B']).toEqual(['Shared']);
    expect(by['A']).toEqual(['In A', 'Shared']); // by folder or by project:
    expect(by['No project']).toEqual(['Nowhere']);
  });

  it('shows an open task from an archived project, and hides only its finished ones', async () => {
    const { VaultIndex } = await import('../src/index');
    const { MemoryStorage } = await import('../src/memory-storage');
    const { ALL_PROJECTS } = await import('../src/projects');
    const store = new MemoryStorage({
      'projects/old/index.md': '---\ntitle: Old\ntype: project\nactive: false\n---\n- [x] Finished long ago\n- [ ] Still to do\n',
      'projects/old/tasks/Call someone.md': '---\ntitle: Call someone\nstatus: waiting\ntype: task\nproject: old\n---\n',
    });
    const index = new VaultIndex(store);
    await index.scan();
    expect(
      hubTasks(index, ALL_PROJECTS)
        .map((t) => t.item.title)
        .sort(),
    ).toEqual(['Call someone', 'Still to do']);
  });

  it('never drops an open task for an odd status or a project that is not recognised', async () => {
    const { VaultIndex } = await import('../src/index');
    const { MemoryStorage } = await import('../src/memory-storage');
    const { ALL_PROJECTS } = await import('../src/projects');
    const store = new MemoryStorage({
      'archive/gone/index.md': '---\ntitle: Gone\ntype: project\nactive: false\n---\n',
      'archive/gone/tasks/Odd status.md': '---\ntitle: Odd status\nstatus: on hold\ntype: task\nproject: gone\n---\n',
      'tasks/Ghost project.md': '---\ntitle: Ghost project\nstatus: todo\ntype: task\nproject: does-not-exist\n---\n',
      'random/notes.md': '- [ ] Buried in a random folder\n',
    });
    const index = new VaultIndex(store);
    await index.scan();
    expect(
      hubTasks(index, ALL_PROJECTS)
        .map((t) => t.item.title)
        .sort(),
    ).toEqual(['Buried in a random folder', 'Ghost project', 'Odd status']);
  });
});

describe('quick views', () => {
  const TODAY = '2026-11-23';

  async function tasks() {
    const { VaultIndex } = await import('../src/index');
    const { MemoryStorage } = await import('../src/memory-storage');
    const { ALL_PROJECTS } = await import('../src/projects');
    const index = new VaultIndex(
      new MemoryStorage({
        'a.md': [
          '- [ ] Late one due:2026-11-20',
          '- [ ] Today one due:2026-11-23',
          '- [ ] Soon one due:2026-11-26',
          '- [ ] Far one due:2026-12-30',
          '- [ ] Undated one',
          '- [ ] Waiting one #waiting due:2026-12-30',
          '- [x] Finished one due:2026-11-20',
          '',
        ].join('\n'),
        'projects/p/index.md': '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] Filed one due:2026-11-25\n',
      }),
    );
    await index.scan();
    return hubTasks(index, ALL_PROJECTS);
  }

  it('counts the open tasks in each view', async () => {
    // Late is before today, Today is due today, Upcoming is anything after today: they never overlap. Inbox is tasks in no project.
    expect(viewCounts(await tasks(), TODAY, 2)).toEqual({ all: 7, late: 1, today: 1, upcoming: 4, waiting: 1, inbox: 6, none: 1, followups: 2 });
  });

  it('Today is what is due today, Late is what was due before, and neither includes a finished task', async () => {
    const f = filtersForView(newFilters(), 'today');
    expect(applyFilters(await tasks(), f, undefined, TODAY).map((t) => t.item.title)).toEqual(['Today one']);
    const fl = filtersForView(newFilters(false), 'late');
    expect(applyFilters(await tasks(), fl, undefined, TODAY).map((t) => t.item.title)).toEqual(['Late one']);
  });

  it('Late or due today is exactly what the Home Today card lists: the two views together, finished tasks left out', async () => {
    const all = await tasks();
    const now = applyFilters(all, { ...newFilters(false), due: 'now' }, undefined, TODAY).map((t) => t.item.title);
    const late = applyFilters(all, filtersForView(newFilters(false), 'late'), undefined, TODAY).map((t) => t.item.title);
    const today = applyFilters(all, filtersForView(newFilters(false), 'today'), undefined, TODAY).map((t) => t.item.title);
    expect(now.sort()).toEqual([...late, ...today].sort());
    expect(now).toEqual(expect.arrayContaining(['Late one', 'Today one']));
    expect(applyFilters(all, { ...newFilters(false), due: 'now' }, undefined, TODAY)).toHaveLength(
      viewCounts(all, TODAY, 2).late + viewCounts(all, TODAY, 2).today,
    );
  });

  it('the Due section: late or due today, the next 7 and 30 days, and an exact range, counted forward from today', async () => {
    const all = await tasks();
    const titles = (p: object) => applyFilters(all, { ...newFilters(false), ...p }, undefined, TODAY).map((t) => t.item.title);
    expect(dueMatches('2026-11-30', 'now', '2026-12-01')).toBe(true); // late
    expect(dueMatches('2026-12-01', 'now', '2026-12-01')).toBe(true); // today
    expect(dueMatches('2026-12-02', 'now', '2026-12-01')).toBe(false);
    expect(dueMatches('2026-11-30', 'week', '2026-12-01')).toBe(false); // late is not "next 7 days"
    expect(dueMatches('2026-12-08', 'week', '2026-12-01')).toBe(true); // the 7th day, included
    expect(dueMatches('2026-12-09', 'week', '2026-12-01')).toBe(false);
    expect(dueMatches('2026-12-31', 'month', '2026-12-01')).toBe(true);
    expect(dueMatches('2027-01-01', 'month', '2026-12-01')).toBe(false);
    expect(dueMatches(undefined, 'now', '2026-12-01')).toBe(false);
    // A range includes both ends, leaves out tasks with no date, and either end can be open.
    expect(titles({ dueFrom: TODAY, dueTo: TODAY })).toEqual(titles({ due: 'today' }));
    expect(titles({ dueTo: TODAY })).toEqual(titles({ due: 'now' }));
    for (const x of titles({ dueFrom: '2000-01-01' })) expect(titles({ due: 'none' })).not.toContain(x);
    // A finished task is never due.
    expect(applyFilters(all, { ...newFilters(false), dueTo: TODAY, hideDone: false }, undefined, TODAY).every((t) => t.status !== 'done')).toBe(true);
    // Choosing a date view clears a range, so a hidden range cannot keep emptying the list.
    expect(filtersForView({ ...newFilters(), dueFrom: TODAY }, 'late').dueFrom).toBeUndefined();
  });

  it('Late and Today are both lit while "late or due today" is on, and clicking one drops it', () => {
    const f = { ...newFilters(), due: 'now' as const };
    expect(viewLit(f, 'late')).toBe(true);
    expect(viewLit(f, 'today')).toBe(true);
    expect(viewLit(f, 'upcoming')).toBe(false);
    expect(viewAfterNowClick(f, 'late')).toBe('today'); // Overdue off leaves Today
    expect(viewAfterNowClick(f, 'today')).toBe('late');
    expect(viewAfterNowClick(f, 'upcoming')).toBeUndefined();
    expect(viewLit(filtersForView(newFilters(), 'late'), 'today')).toBe(false); // one view alone lights only itself
    expect(viewAfterNowClick(newFilters(), 'late')).toBeUndefined();
  });

  it('Upcoming is after today, Inbox is tasks in no project', async () => {
    expect(applyFilters(await tasks(), filtersForView(newFilters(), 'upcoming'), undefined, TODAY).map((t) => t.item.title)).toEqual([
      'Soon one',
      'Far one',
      'Waiting one',
      'Filed one',
    ]);
    expect(applyFilters(await tasks(), filtersForView(newFilters(), 'inbox'), undefined, TODAY).map((t) => t.item.title)).not.toContain('Filed one');
  });

  it('switches view without losing the people, tags and text that were chosen, and knows which view it is on', async () => {
    const f = { ...newFilters(), people: ['dana'], text: 'x' };
    const w = filtersForView(f, 'waiting');
    expect(w).toMatchObject({ people: ['dana'], text: 'x', statuses: ['waiting'] });
    expect(currentView(w)).toBe('waiting');
    const up = filtersForView(w, 'upcoming');
    expect(up.statuses).toEqual([]);
    expect(currentView(up)).toBe('upcoming');
    expect(currentView(filtersForView(up, 'all'))).toBe('all');
    expect(currentView(filtersForView(up, 'inbox'))).toBe('inbox');
    expect(currentView(filtersForView(up, 'followups'))).toBe('followups');
    expect(currentView({ ...newFilters(), statuses: ['doing'] })).toBeUndefined(); // some other status filter: no quick view is on
  });
});

describe('the created-date filter and searching', () => {
  const T = '2026-11-30';
  const files = {
    'a.md':
      '- [ ] Made today created:2026-11-30\n- [ ] Made last week created:2026-11-25\n- [ ] Made last month created:2026-11-10\n- [ ] Made long ago created:2026-01-05\n- [ ] Made unknown\n- [ ] Fix TMD-971 before anyone uses the data\n- [ ] Overdue one due:2026-11-20 created:2026-11-01\n',
  };
  const titles = (xs: { item: { title: string } }[]) => xs.map((t) => t.item.title).sort();

  it("counts a task with no date of its own by its note's created date", async () => {
    const index = await setup({ 'n.md': '---\ncreated: 2026-11-28\n---\n- [ ] From the note\n- [ ] Own date created:2026-01-05\n', 'm.md': '- [ ] Nothing\n' });
    const all = hubTasks(index, '*');
    const by = (c: 'today' | 'week' | 'older' | 'none') => titles(applyFilters(all, { ...newFilters(), created: c }, undefined, T));
    expect(by('week')).toEqual(['From the note']);
    expect(by('older')).toEqual(['Own date']);
    expect(by('none')).toEqual(['Nothing']);
  });

  it('groups tasks by when they were created, counting back from today', async () => {
    const index = await setup(files);
    const all = hubTasks(index, '*');
    const by = (c: 'today' | 'week' | 'month' | 'older' | 'none') => titles(applyFilters(all, { ...newFilters(), created: c }, undefined, T));
    expect(by('today')).toEqual(['Made today']);
    expect(by('week')).toEqual(['Made last week', 'Made today']);
    expect(by('month')).toEqual(['Made last month', 'Made last week', 'Made today', 'Overdue one']);
    expect(by('older')).toEqual(['Made long ago']);
    expect(by('none')).toEqual(['Fix TMD-971 before anyone uses the data', 'Made unknown']);
  });

  it('typing in the search box looks through every date, so a task with no date is found from the Today view', async () => {
    const index = await setup(files);
    const all = hubTasks(index, '*');
    const todayView = filtersForView(newFilters(), 'today');
    expect(titles(applyFilters(all, todayView, undefined, T))).toEqual([]); // nothing is due on the 30th
    expect(titles(applyFilters(all, { ...todayView, text: 'TMD-971' }, undefined, T))).toEqual(['Fix TMD-971 before anyone uses the data']);
    const lateView = filtersForView(newFilters(), 'late');
    expect(titles(applyFilters(all, { ...lateView, text: 'made' }, undefined, T))).toHaveLength(5);
  });

  it('still honours the other filters while searching, and shows nothing when nothing matches', async () => {
    const index = await setup(files);
    const all = hubTasks(index, '*');
    expect(titles(applyFilters(all, { ...newFilters(), text: 'made', created: 'today' }, undefined, T))).toEqual(['Made today']);
    expect(applyFilters(all, { ...newFilters(), text: 'nothing like this' }, undefined, T)).toEqual([]);
  });
});

describe('ageSince', () => {
  it('says how long ago a task was added, in the shortest useful unit', () => {
    expect(ageSince('2026-11-21', TODAY)).toBe('today');
    expect(ageSince('2026-11-20', TODAY)).toBe('1d');
    expect(ageSince('2026-11-15', TODAY)).toBe('6d');
    expect(ageSince('2026-11-14', TODAY)).toBe('1w');
    expect(ageSince('2026-11-06', TODAY)).toBe('2w');
    expect(ageSince('2026-09-23', TODAY)).toBe('8w'); // 59 days
    expect(ageSince('2026-09-22', TODAY)).toBe('2mo'); // 60 days
    expect(ageSince('2026-01-01', TODAY)).toBe('10mo');
    expect(ageSince('2025-11-21', TODAY)).toBe('1y');
  });
  it('says nothing without a real created date, or for one in the future', () => {
    expect(ageSince(undefined, TODAY)).toBeUndefined();
    expect(ageSince('soon', TODAY)).toBeUndefined();
    expect(ageSince('2026-11-22', TODAY)).toBeUndefined();
  });
});

describe('staleDays', () => {
  it('is the number of days once a task has been open for a month, and nothing before', () => {
    expect(staleDays('2026-10-23', TODAY)).toBeUndefined(); // 29 days
    expect(staleDays('2026-10-22', TODAY)).toBe(30);
    expect(staleDays('2026-01-01', TODAY)).toBe(324);
    expect(staleDays('2026-11-21', TODAY)).toBeUndefined();
  });
  it('says nothing without a real created date, or for one in the future', () => {
    expect(staleDays(undefined, TODAY)).toBeUndefined();
    expect(staleDays('soon', TODAY)).toBeUndefined();
    expect(staleDays('2026-12-25', TODAY)).toBeUndefined();
  });
});

describe('priority letters D to Z in the Tasks list', () => {
  it('sort inside a group with A to C: A, C, D, M, Z, then no priority, whatever the date', async () => {
    const index = await setup({
      'a.md': `- [ ] None due:2026-11-21\n- [ ] (Z) Zed due:2026-11-21\n- [ ] (D) Dee due:2026-11-22\n- [ ] (M) Em due:2026-11-21\n- [ ] (C) Cee due:2026-11-23\n- [ ] (A) Ay due:2026-11-24\n`,
    });
    const all = hubTasks(index, ALL_PROJECTS);
    const week = groupTasks(all, 'due', TODAY).find((g) => g.key === 'today');
    expect(week?.items.map((t) => t.item.title)).toEqual(['Em', 'Zed', 'None']);
    const later = groupTasks(all, 'due', TODAY).find((g) => g.key === 'week');
    expect(later?.items.map((t) => t.item.title)).toEqual(['Ay', 'Cee', 'Dee']);
  });
});

describe('taskContext', () => {
  it('says which note and heading a checkbox line sits under, and nothing for a task that is its own note', async () => {
    const all = await hubTasks(await setup(), ALL_PROJECTS);
    const by = (title: string) => all.find((t) => t.item.title === title)!;
    expect(taskContext(by('Pick a host'))).toBe('Website › Phase 1');
    expect(taskContext(by('Write copy'))).toBe('Website › Phase 2');
    expect(taskContext(by('Loose task'))).toBe('Website › Tasks');
    expect(taskContext(by('Send notes'))).toBe('Kickoff'); // no heading above it: just the note
    expect(taskContext(by('Logo'))).toBeUndefined(); // a task note is its own note
  });
  it('leaves out a heading that only repeats the note title', async () => {
    const index = await setup({ 'a.md': '# Plan\n- [ ] Do it\n' });
    const [t] = await hubTasks(index, ALL_PROJECTS);
    expect(taskContext(t!)).toBe('Plan');
  });
});
