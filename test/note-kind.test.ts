import { describe, expect, it } from 'vitest';
import { isUntended, noteKind } from '../src/note-kind';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

describe('noteKind', () => {
  it('tells projects, people, tasks, meetings, journals and plain notes apart by what the file says, never by its folder', async () => {
    const index = new VaultIndex(
      new MemoryStorage({
        'projects/site/index.md': '---\ntitle: Site\ntype: project\nactive: true\n---\n',
        'old/Notebook project.md': '---\ntitle: Old\nactive: true\nsortOrder: 1\n---\n',
        'people/Ken Moore.md': '---\ntitle: Ken Moore\ntype: person\n---\n',
        'crm/Dana.md': '---\ntitle: Dana\ntype: person\n---\n',
        'tasks/Call.md': '---\ntitle: Call\nstatus: todo\ntype: task\n---\n',
        'x/Typed task.md': '---\ntitle: Typed task\ntype: task\nstatus: todo\n---\n',
        'meetings/Kickoff.md': '---\ntitle: Kickoff\ntype: meeting\n---\n',
        'journal/2026-11-23.md': '---\ntitle: 2026-11-23\ntype: journal\n---\n',
        'daily.md': '---\ntitle: Daily\ntype: journal\n---\n',
        'ideas/Brand.md': '---\ntitle: Brand\n---\nText\n',
        'bare.md': 'no frontmatter\n',
      }),
    );
    await index.scan();
    const k = (p: string) => noteKind(index.notes.get(p)!);
    expect(k('projects/site/index.md')).toBe('project');
    expect(k('old/Notebook project.md')).toBe('project');
    expect(k('people/Ken Moore.md')).toBe('person');
    expect(k('crm/Dana.md')).toBe('person');
    expect(k('tasks/Call.md')).toBe('task');
    expect(k('x/Typed task.md')).toBe('task');
    expect(k('meetings/Kickoff.md')).toBe('meeting');
    expect(k('journal/2026-11-23.md')).toBe('journal');
    expect(k('daily.md')).toBe('journal');
    expect(k('ideas/Brand.md')).toBe('note');
    expect(k('bare.md')).toBe('note');
  });

  it('does not read a folder as meaning: an untyped file in people/, meetings/, journal/ or tasks/ is a plain, untended note', async () => {
    const index = new VaultIndex(
      new MemoryStorage({
        'people/Ken.md': '---\ntitle: Ken\n---\n',
        'meetings/Kickoff.md': '# Kickoff\n',
        'journal/2026-11-23.md': 'Today\n',
        'tasks/Call.md': '---\ntitle: Call\nstatus: todo\n---\n',
        'topics/Pricing.md': '# Pricing\n',
      }),
    );
    await index.scan();
    for (const n of index.notes.values()) {
      expect(noteKind(n)).toBe('note');
      expect(n.fileTask).toBeUndefined();
      expect(isUntended(n)).toBe(true);
    }
  });

  it('counts a note as tended when it says what it is: a type (including note), project fields or a task file', async () => {
    const index = new VaultIndex(
      new MemoryStorage({
        'a.md': '---\ntype: note\n---\n',
        'b.md': '---\ntype: recipe\n---\n',
        'c.md': '---\ntitle: P\nactive: true\n---\n',
        'd.md': '---\nstatus: todo\ntype: task\n---\n',
        'e.md': '---\ntitle: no type\ntags: [x]\nproject: p\n---\n',
      }),
    );
    await index.scan();
    const u = (p: string) => isUntended(index.notes.get(p)!);
    expect([u('a.md'), u('b.md'), u('c.md'), u('d.md')]).toEqual([false, false, false, false]);
    expect(u('e.md')).toBe(true); // tags and a project say how it relates, not what it is
  });
});
