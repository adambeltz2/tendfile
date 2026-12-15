import { describe, expect, it } from 'vitest';
import type { VaultIndex } from '../src/index';
import { parseNote } from '../src/parse';
import { parseDateTest, recentNotes, search } from '../src/query';

const TODAY = '2026-11-21';
const at = (iso: string, h = 12): number => new Date(`${iso}T${String(h).padStart(2, '0')}:00:00`).getTime();

function fakeIndex(): VaultIndex {
  const mk = (path: string, text: string, mtime: number) => parseNote(path, text, { mtime, size: text.length });
  const notes = [
    mk('a-today.md', '# A today\n- [ ] Task a created:2026-11-21\n', at('2026-11-21', 9)),
    mk('b-today-late.md', '---\ncreated: 2026-11-01\n---\nB', at('2026-11-21', 18)),
    mk('c-yesterday.md', 'C', at('2026-11-20')),
    mk('d-last-month.md', 'D', at('2026-10-05')),
  ];
  const map = new Map(notes.map((n) => [n.path, n]));
  return {
    notes: map,
    tasks: () => [...map.values()].flatMap((n) => n.tasks.map((t) => ({ ...t, path: n.path, id: `${n.path}:${t.line}`, done: t.state === 'x', tags: [] }))),
  } as unknown as VaultIndex;
}

describe('modified: and created:', () => {
  it('modified:today finds notes changed today, newest first, and no tasks', () => {
    const hits = search(fakeIndex(), 'modified:today', TODAY);
    expect(hits.map((h) => h.path)).toEqual(['b-today-late.md', 'a-today.md']);
    expect(hits.every((h) => h.kind === 'note' && h.mtime)).toBe(true);
  });
  it('understands yesterday, week, month, and a date range', () => {
    const idx = fakeIndex();
    expect(search(idx, 'modified:yesterday', TODAY).map((h) => h.path)).toEqual(['c-yesterday.md']);
    expect(search(idx, 'modified:week', TODAY).map((h) => h.path)).toEqual(['b-today-late.md', 'a-today.md', 'c-yesterday.md']);
    expect(search(idx, 'modified:month', TODAY)).toHaveLength(3);
    expect(search(idx, 'modified:<2026-11-01', TODAY).map((h) => h.path)).toEqual(['d-last-month.md']);
  });
  it('combines with words and other operators', () => {
    expect(search(fakeIndex(), 'modified:today task', TODAY).map((h) => h.path)).toEqual(['a-today.md']);
  });
  it('created: reads the frontmatter on notes and the created date on tasks', () => {
    const idx = fakeIndex();
    expect(search(idx, 'created:2026-11-01', TODAY).map((h) => h.path)).toEqual(['b-today-late.md']);
    const t = search(idx, 'created:today is:task', TODAY);
    expect(t.map((h) => h.kind)).toEqual(['task']);
  });
  it('an unreadable day matches nothing instead of everything', () => {
    expect(search(fakeIndex(), 'modified:sometime', TODAY)).toEqual([]);
    expect(parseDateTest('sometime', TODAY)).toBeUndefined();
  });
  it('recentNotes lists the newest first', () => {
    expect(recentNotes(fakeIndex(), 2).map((h) => h.path)).toEqual(['b-today-late.md', 'a-today.md']);
  });
});

describe('a task that is its own note is listed once', () => {
  async function idx(files: Record<string, string>): Promise<VaultIndex> {
    const { VaultIndex: V } = await import('../src/index');
    const { MemoryStorage } = await import('../src/memory-storage');
    const i = new V(new MemoryStorage(files));
    await i.scan();
    return i;
  }
  it('shows the task, not the note as well', async () => {
    const i = await idx({
      'tasks/RFID Validation.md': '---\ntitle: RFID Validation\nstatus: todo\ntype: task\ndue: 2026-11-24\n---\nBody\n',
      'notes/other.md': '# Other\nMentions RFID in passing.\n',
    });
    const hits = search(i, 'RFID', '2026-11-24');
    // The task has it in its title, so it comes before the note that only mentions it; the task's own note is not listed again.
    expect(hits.map((h) => [h.kind, h.path])).toEqual([
      ['task', 'tasks/RFID Validation.md'],
      ['note', 'notes/other.md'],
    ]);
  });
  it('keeps the note when only its body matched, and keeps inline tasks beside their note', async () => {
    const i = await idx({
      'tasks/Pay rent.md': '---\ntitle: Pay rent\nstatus: todo\ntype: task\n---\nThe landlord is called Zed.\n',
      'plan.md': '# Plan\n- [ ] Call Zed\n',
    });
    const hits = search(i, 'zed', '2026-11-24');
    // The inline task has it in its title, so it comes first. The two notes only have it in their text.
    expect(hits[0]).toMatchObject({ kind: 'task', path: 'plan.md' });
    expect(
      hits
        .slice(1)
        .map((h) => [h.kind, h.path])
        .sort(),
    ).toEqual([
      ['note', 'plan.md'],
      ['note', 'tasks/Pay rent.md'],
    ]);
  });
});

describe('search with a limit (the Go to palette shows only the first few)', () => {
  it('stops after that many notes, and returns the same first hits as the full search', () => {
    const idx = fakeIndex();
    const all = search(idx, 'a', TODAY).filter((h) => h.kind === 'note');
    expect(all.length).toBeGreaterThan(1);
    const few = search(idx, 'a', TODAY, 1).filter((h) => h.kind === 'note');
    expect(few).toHaveLength(1);
    expect(few[0]).toEqual(all[0]);
  });

  it('without a limit it returns everything, as Search does', () => {
    const idx = fakeIndex();
    expect(search(idx, 'a', TODAY)).toEqual(search(idx, 'a', TODAY, undefined));
  });
});
