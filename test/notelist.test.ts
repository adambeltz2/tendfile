import { describe, expect, it } from 'vitest';
import { groupNotes } from '../src/notelist';
import { parseNote } from '../src/parse';

const DAY = 86_400_000;
const at = (y: number, m: number, d: number, h = 12): number => new Date(y, m - 1, d, h).getTime();
const note = (path: string, text: string, mtime: number) => parseNote(path, text, { mtime, size: text.length });
const TODAY = '2026-11-28';
const NOTES = [
  note('Inbox/2026-11-14/11-10-20 [conflicted 2].md', 'x', at(2026, 11, 14)),
  note('Personal/AI/people/Adam Beltz.md', '---\ntype: person\ntitle: Adam Beltz\n---\n', at(2026, 11, 27)),
  note('tasks/call Alex.md', '---\ntitle: call Alex\nstatus: todo\ntype: task\n---\n', at(2026, 11, 28, 9)),
  note('CONFIG.md', '# CONFIG\n', at(2026, 11, 25)),
  note('old.md', '# old\n', at(2026, 5, 1)),
  note('Personal/AI/projects/local-ollama-setup/index.md', '---\ntitle: Local Ollama Setup\ntype: project\nactive: true\n---\n', at(2026, 11, 26)),
];
const titles = (g: ReturnType<typeof groupNotes>) => g.flatMap((x) => x.notes.map((n) => n.title));

describe('groupNotes', () => {
  it('keeps every note once in every arrangement', () => {
    for (const sort of ['folders', 'az', 'changed', 'type'] as const)
      expect(titles(groupNotes(NOTES, sort, TODAY)).sort(), sort).toEqual(NOTES.map((n) => n.title).sort());
  });
  it('folders: grouped by folder in path order, with (top level) for the root', () => {
    expect(groupNotes(NOTES, 'folders', TODAY).map((g) => g.label)).toEqual([
      '(top level)',
      'Inbox/2026-11-14/',
      'Personal/AI/people/',
      'Personal/AI/projects/local-ollama-setup/',
      'tasks/',
    ]);
  });
  it('az: one flat list by title, ignoring case', () => {
    const g = groupNotes(NOTES, 'az', TODAY);
    expect(g).toHaveLength(1);
    expect(titles(g)).toEqual(['11-10-20 [conflicted 2]', 'Adam Beltz', 'call Alex', 'CONFIG', 'Local Ollama Setup', 'old']);
  });
  it('changed: newest first, under Today, Yesterday, Earlier this week, Earlier this month and Older', () => {
    const g = groupNotes(NOTES, 'changed', TODAY);
    expect(g.map((x) => x.label)).toEqual(['Today', 'Yesterday', 'Earlier this week', 'Earlier this month', 'Older']);
    expect(titles(g)).toEqual(['call Alex', 'Adam Beltz', 'Local Ollama Setup', 'CONFIG', '11-10-20 [conflicted 2]', 'old']);
  });
  it('type: projects, people, tasks, then plain notes, each by title', () => {
    expect(groupNotes(NOTES, 'type', TODAY).map((g) => g.label)).toEqual(['Projects (1)', 'People (1)', 'Tasks (1)', 'Notes (3)']);
  });
  it('does not change the list it is given', () => {
    const copy = [...NOTES];
    groupNotes(NOTES, 'changed', TODAY);
    expect(NOTES).toEqual(copy);
    expect(DAY).toBe(86_400_000);
  });
});
