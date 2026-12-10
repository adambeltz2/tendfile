import { describe, expect, it } from 'vitest';
import { addTaskNote } from '../src/capture';
import { applyFilters, groupTasks, NO_FILTERS, portfolio, summarize, viewCounts } from '../src/hub';
import { allTasks, slipped } from '../src/home';
import { buildPeople } from '../src/people';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { parseNote } from '../src/parse';
import { notStarted, todayView } from '../src/query';
import { parseQuickLine } from '../src/quickline';
import { setTaskDone } from '../src/writeback';

const TODAY = '2026-11-21';
const meta = { mtime: 1, size: 1 };

describe('reading a start date', () => {
  const read = (rest: string) => parseNote('a.md', `- [ ] ${rest}\n`, meta).tasks[0];

  it('reads start:, todo.txt t:, Obsidian Tasks 🛫 and Dataview [start:: ] and keeps it out of the title', () => {
    for (const s of ['Plan trip start:2026-12-01', 'Plan trip t:2026-12-01', 'Plan trip 🛫 2026-12-01', 'Plan trip [start:: 2026-12-01]']) {
      const t = read(s);
      expect(t?.start, s).toBe('2026-12-01');
      expect(t?.title, s).toBe('Plan trip');
    }
  });

  it('does not take a word that merely ends in t: (meet:2026-12-01) or a due date for a start', () => {
    expect(read('Plan meet:2026-12-01')?.start).toBeUndefined();
    expect(read('Plan due:2026-12-01')?.start).toBeUndefined();
  });

  it('reads start from a task note frontmatter', () => {
    const n = parseNote('tasks/x.md', '---\ntitle: X\nstatus: todo\ntype: task\nstart: 2026-12-01\n---\n', meta);
    expect(n.fileTask?.start).toBe('2026-12-01');
  });
});

describe('a task that has not started yet', () => {
  const FILES = {
    'a.md':
      '- [ ] Late but waiting due:2026-11-10 start:2026-12-01\n- [ ] Late due:2026-11-10\n- [ ] Soon but waiting due:2026-11-22 start:2026-11-30\n- [ ] Started due:2026-11-10 start:2026-11-15\n',
  };
  it('is a pure date comparison', () => {
    expect(notStarted({ start: '2026-11-22' }, TODAY)).toBe(true);
    expect(notStarted({ start: TODAY }, TODAY)).toBe(false);
    expect(notStarted({}, TODAY)).toBe(false);
  });

  it('is left out of Overdue, Today and the week, and shown in its own group', async () => {
    const index = new VaultIndex(new MemoryStorage(FILES));
    await index.scan();
    const all = allTasks(index);
    const titles = (xs: { item: { title: string } }[]) => xs.map((t) => t.item.title).sort();

    expect(titles(slipped(index, TODAY))).toEqual(['Late', 'Started']);
    expect(titles(applyFilters(all, { ...NO_FILTERS, due: 'overdue' }, undefined, TODAY))).toEqual(['Late', 'Started']);
    expect(titles(applyFilters(all, { ...NO_FILTERS, due: 'today' }, undefined, TODAY))).toEqual([]);
    expect(viewCounts(all, TODAY)).toMatchObject({ late: 2, today: 0, all: 4 });
    expect(
      todayView(index.tasks(), TODAY)
        .overdue.map((t) => t.title)
        .sort(),
    ).toEqual(['Late', 'Started']);

    const g = groupTasks(all, 'due', TODAY);
    const by = (k: string) => titles(g.find((x) => x.key === k)?.items ?? []);
    expect(by('overdue')).toEqual(['Late', 'Started']);
    expect(by('notstarted')).toEqual(['Late but waiting', 'Soon but waiting']);
    expect(by('week')).toEqual([]);
  });

  it('comes back into Overdue once its start day arrives', async () => {
    const index = new VaultIndex(new MemoryStorage(FILES));
    await index.scan();
    expect(slipped(index, '2026-12-01').map((t) => t.item.title)).toContain('Late but waiting');
  });

  it('is still listed by All tasks, so it is never lost', async () => {
    const index = new VaultIndex(new MemoryStorage(FILES));
    await index.scan();
    const all = allTasks(index);
    expect(viewCounts(all, TODAY).all).toBe(4);
  });
});

describe('the overdue counts leave a task that has not started out', () => {
  const FILES = {
    'proj/index.md': '---\ntitle: Proj\ntype: project\n---\n',
    'proj/n.md': '---\nproject: Proj\n---\n- [ ] Late but waiting @dana due:2026-11-10 start:2026-12-01\n- [ ] Really late @dana due:2026-11-10\n',
  };
  const load = async () => {
    const index = new VaultIndex(new MemoryStorage(FILES));
    await index.scan();
    return index;
  };

  it('People counts only the really late one against a person', async () => {
    const index = await load();
    const dana = buildPeople(index, TODAY).people.find((p) => p.name.toLowerCase().includes('dana'));
    expect(dana).toMatchObject({ open: 2, overdue: 1 });
  });

  it('the project summary and the portfolio count only the really late one', async () => {
    const index = await load();
    expect(summarize(allTasks(index), TODAY, Date.parse(`${TODAY}T12:00:00Z`)).overdue).toBe(1);
    expect(portfolio(index, TODAY).find((r) => r.project.title === 'Proj')).toMatchObject({ open: 2, overdue: 1 });
  });

  it('they count it again once its start day arrives', async () => {
    const index = await load();
    const dana = buildPeople(index, '2026-12-01').people.find((p) => p.name.toLowerCase().includes('dana'));
    expect(dana).toMatchObject({ open: 2, overdue: 2 });
  });
});

describe('typing a start date', () => {
  it('reads start:word like due:word, keeps it in the text as an ISO date, and out of the title', () => {
    const p = parseQuickLine('Plan trip start:mon due:fri', TODAY);
    expect(p.start).toBe('2026-11-23');
    expect(p.due).toBe('2026-11-27');
    expect(p.title).toBe('Plan trip');
    expect(p.text).toContain('start:2026-11-23');
  });

  it('says so when a start word is not understood', () => {
    expect(parseQuickLine('Plan start:someday', TODAY).badStart).toBe('someday');
  });

  it('writes start: into a new task note, and the task reads it back', async () => {
    const storage = new MemoryStorage({});
    const index = new VaultIndex(storage);
    await index.scan();
    const r = await addTaskNote(storage, index, { title: 'Plan trip', due: '2026-12-05', start: '2026-12-01', created: TODAY });
    const text = await storage.read('tasks/Plan trip.md');
    expect(text).toContain('due: 2026-12-05\nstart: 2026-12-01\n');
    expect(index.getTask(r.taskId)?.start).toBe('2026-12-01');
  });
});

describe('ticking a task with a start date', () => {
  it('changes only the checkbox: the start date and the rest of the line stay byte for byte', async () => {
    const before = '# N\n- [ ] Plan trip start:2026-12-01 due:2026-12-05 @dana #trip\nafter\n';
    const storage = new MemoryStorage({ 'n.md': before });
    const index = new VaultIndex(storage);
    await index.scan();
    await setTaskDone(storage, index, 'n.md:2', true);
    expect(await storage.read('n.md')).toBe(before.replace('- [ ] Plan', '- [x] Plan'));
  });
});
