import { describe, expect, it } from 'vitest';
import { addMonths, eventsBetween, monthGrid, monthLabel, taskSpan, weekOf, weekStart } from '../src/calendar';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

describe('calendar dates', () => {
  it('weeks start on Monday and months are whole weeks', () => {
    expect(weekStart('2026-11-21')).toBe('2026-11-16'); // a Saturday
    expect(weekStart('2026-11-23')).toBe('2026-11-23');
    expect(weekStart('2026-11-22')).toBe('2026-11-16'); // a Sunday belongs to the week before
    expect(weekOf('2026-11-21')).toEqual(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']);
    const nov = monthGrid('2026-11-15');
    expect(nov).toHaveLength(6); // November 2026 starts on a Sunday
    expect(nov[0]![0]).toBe('2026-10-26');
    expect(nov.at(-1)![6]).toBe('2026-12-06');
    expect(nov.every((w) => w.length === 7)).toBe(true);
    expect(monthGrid('2026-02-10')).toHaveLength(5);
    expect(monthGrid('2027-02-10')).toHaveLength(4); // February 2027 is exactly four Monday-first weeks
  });
  it('moves by months across years and labels them', () => {
    expect(addMonths('2026-11-21', 1)).toBe('2026-12-01');
    expect(addMonths('2026-12-31', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-01');
    expect(monthLabel('2026-11-21')).toBe('November 2026');
  });
});

describe('eventsBetween', () => {
  it('lists tasks by due date, meetings by their date and journals as journals, and nothing outside the range', async () => {
    const index = new VaultIndex(
      new MemoryStorage({
        'a.md': '- [ ] Pay invoice due:2026-11-21\n- [x] Book flights due:2026-11-21\n- [ ] Later due:2026-12-30',
        'tasks/T.md': '---\ntitle: Task note\nstatus: todo\ntype: task\ndue: 2026-11-22\n---\n',
        'meetings/Kickoff.md': '---\ntitle: Kickoff\ntype: meeting\ndate: 2026-11-21\n---\n',
        'journal/J.md': '---\ntitle: Journal\ntype: journal\ndate: Nov 23 2026\n---\n',
        'nodate.md': '- [ ] Undated',
      }),
    );
    await index.scan();
    const ev = eventsBetween(index, '2026-11-16', '2026-11-29');
    expect(ev.map((e) => `${e.date} ${e.kind} ${e.title}${e.done ? ' (done)' : ''}`)).toEqual([
      '2026-11-21 note Kickoff',
      '2026-11-21 task Book flights (done)',
      '2026-11-21 task Pay invoice',
      '2026-11-22 task Task note',
      '2026-11-23 journal Journal',
    ]);
    expect(ev.find((e) => e.title === 'Kickoff')).toMatchObject({ type: 'meeting' });
    expect(ev.find((e) => e.title === 'Pay invoice')).toMatchObject({ id: 'a.md:1', line: 1 });
  });
});

describe('how a task spans the calendar', () => {
  it('runs from its start to the day it was finished, else to its due date, else on its due date alone', () => {
    expect(taskSpan({ start: '2026-11-10', due: '2026-11-20', completed: '2026-11-15', done: true })).toEqual({ from: '2026-11-10', to: '2026-11-15' });
    expect(taskSpan({ start: '2026-11-10', due: '2026-11-20', done: false })).toEqual({ from: '2026-11-10', to: '2026-11-20' });
    expect(taskSpan({ start: '2026-11-10', due: '2026-11-20', done: true })).toEqual({ from: '2026-11-10', to: '2026-11-20' }); // finished, but no finished day written
    expect(taskSpan({ due: '2026-11-20', done: false })).toEqual({ from: '2026-11-20', to: '2026-11-20' });
  });

  it('is on one day when it has a start and nothing else, and ends no earlier than it starts', () => {
    expect(taskSpan({ start: '2026-11-10', done: false })).toEqual({ from: '2026-11-10', to: '2026-11-10' });
    expect(taskSpan({ start: '2026-11-10', due: '2026-11-05', done: false })).toEqual({ from: '2026-11-10', to: '2026-11-10' });
  });

  it('puts a finished task with no start and no due date on the day it was finished, and leaves a dateless one off', () => {
    expect(taskSpan({ completed: '2026-11-12', done: true })).toEqual({ from: '2026-11-12', to: '2026-11-12' });
    expect(taskSpan({ done: false })).toBeUndefined();
  });

  it('is drawn on every day of its span inside the range, marked as a span, and only the first day is its start', async () => {
    const index = new VaultIndex(new MemoryStorage({ 'a.md': '- [ ] Big job start:2026-11-10 due:2026-11-14\n- [ ] One day due:2026-11-12' }));
    await index.scan();
    const ev = eventsBetween(index, '2026-11-12', '2026-11-20');
    expect(ev.filter((e) => e.title === 'Big job').map((e) => e.date)).toEqual(['2026-11-12', '2026-11-13', '2026-11-14']); // cut to the range asked for
    expect(ev.find((e) => e.title === 'Big job')?.span).toEqual({ from: '2026-11-10', to: '2026-11-14' });
    expect(ev.find((e) => e.title === 'One day')?.span).toBeUndefined();
  });
});

describe('everything on the calendar, and the switches', () => {
  const FILES = {
    'a.md': '- [ ] A task due:2026-11-21',
    'journal/2026-11-21.md': '---\ntitle: Journal 21\ntype: journal\n---\nDay\n',
    'inbox/idea.md': '---\ntitle: An idea\ncreated: 2026-11-21\n---\nText\n',
    'meetings/M.md': '---\ntitle: Meeting\ndate: 2026-11-21\ncreated: 2026-11-01\n---\n',
    'no-day.md': '# No day\n',
  };
  const run = async (kinds?: Set<'task' | 'note' | 'journal'>) => {
    const index = new VaultIndex(new MemoryStorage(FILES));
    await index.scan();
    return eventsBetween(index, '2026-11-01', '2026-11-30', kinds).map((e) => `${e.date} ${e.kind} ${e.title}`);
  };

  it('has journals on their day, a meeting on its date, a plain note on its created day, and leaves out a note with no day', async () => {
    expect(await run()).toEqual(['2026-11-21 journal Journal 21', '2026-11-21 note An idea', '2026-11-21 note Meeting', '2026-11-21 task A task']);
  });

  it('leaves out each kind that is switched off', async () => {
    expect(await run(new Set(['journal']))).toEqual(['2026-11-21 journal Journal 21']);
    expect(await run(new Set(['task', 'note']))).toEqual(['2026-11-21 note An idea', '2026-11-21 note Meeting', '2026-11-21 task A task']);
    expect(await run(new Set())).toEqual([]);
  });
});
