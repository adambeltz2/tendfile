import { describe, expect, it } from 'vitest';
import { parseNote } from '../src/parse';

const meta = { mtime: 1, size: 0 };
const parse = (path: string, text: string) => parseNote(path, text, meta);

describe('parseNote', () => {
  it('reads any markdown file with no frontmatter', () => {
    const n = parse('notes/plain.md', '# Hello\n\nJust text.');
    expect(n.title).toBe('Hello');
    expect(n.frontmatter).toEqual({});
    expect(n.tasks).toEqual([]);
  });

  it('falls back to the file name for the title', () => {
    expect(parse('notes/my-note.md', 'no heading').title).toBe('my-note');
  });

  it('prefers frontmatter title over the first heading', () => {
    expect(parse('a.md', '---\ntitle: From YAML\n---\n# From heading').title).toBe('From YAML');
  });

  it('survives broken YAML and reports it', () => {
    const n = parse('a.md', '---\ntitle: [unclosed\n---\n# Body');
    expect(n.frontmatterError).toBeTruthy();
    expect(n.title).toBe('Body');
  });

  it('only treats --- on the first line as frontmatter', () => {
    const n = parse('a.md', 'intro\n---\ntitle: x\n---\n');
    expect(n.frontmatter).toEqual({});
  });

  it('collects frontmatter and inline tags, lowercased and de-duplicated', () => {
    const n = parse('a.md', '---\ntags: [Launch, "#pricing"]\n---\nSee #launch and #Reading. Not #123 or http://x.com/#frag');
    expect(n.tags.sort()).toEqual(['launch', 'pricing', 'reading']);
  });

  it('parses inline tasks with due dates, people and tags', () => {
    const n = parse('a.md', '- [ ] Send logo files @Dana due:2026-11-23 #launch\n* [x] Done thing\n  - [ ] Nested');
    expect(n.tasks).toHaveLength(3);
    const [a, b, c] = n.tasks;
    expect(a).toMatchObject({ line: 1, title: 'Send logo files', due: '2026-11-23', who: ['@dana'], tags: ['launch'], state: ' ', col: 3 });
    expect(b).toMatchObject({ line: 2, state: 'x', marker: '*' });
    expect(c).toMatchObject({ line: 3, col: 5 });
  });

  it('understands Obsidian Tasks and Dataview dates', () => {
    const n = parse('a.md', '- [ ] One 📅 2026-12-01\n- [ ] Two [due:: 2026-12-02]');
    expect(n.tasks.map((t) => t.due)).toEqual(['2026-12-01', '2026-12-02']);
    expect(n.tasks[0]!.title).toBe('One');
  });

  it('reads the first Notebook app format: #due:date and #followup', () => {
    const n = parse('a.md', '- [ ] Order walnut sample panel #due:2026-09-20\n- Confirm finish with Dana #followup');
    expect(n.tasks[0]).toMatchObject({ title: 'Order walnut sample panel', due: '2026-09-20', tags: [] });
    expect(n.tags).toEqual(['followup']);
  });

  it('reads when a task was created, in three styles, and keeps it out of the title', () => {
    const n = parse('a.md', '- [ ] One created:2026-11-21 due:2026-11-24\n- [ ] Two ➕ 2026-11-20\n- [ ] Three [created:: 2026-11-19]');
    expect(n.tasks.map((t) => [t.title, t.created])).toEqual([
      ['One', '2026-11-21'],
      ['Two', '2026-11-20'],
      ['Three', '2026-11-19'],
    ]);
  });

  it('gives a task with no date of its own the created date of its note, and lets the task keep its own', () => {
    const n = parse('a.md', '---\ncreated: 2026-12-01\n---\n- [ ] Plain\n- [ ] Own created:2026-12-07\n- [ ] Obsidian ➕ 2026-12-08');
    expect(n.tasks.map((t) => [t.title, t.created])).toEqual([
      ['Plain', '2026-12-01'],
      ['Own', '2026-12-07'],
      ['Obsidian', '2026-12-08'],
    ]);
    expect(parse('b.md', '- [ ] No frontmatter').tasks[0]?.created).toBeUndefined();
    expect(parse('c.md', '---\ncreated: last week\n---\n- [ ] Not a date').tasks[0]?.created).toBeUndefined();
  });

  it('ignores checkboxes, links and tags inside code fences and code spans', () => {
    const n = parse('a.md', '```\n- [ ] fenced [[nope]] #nope\n```\nInline `[[also-nope]] #nope` and [[real]].');
    expect(n.tasks).toEqual([]);
    expect(n.links.map((l) => l.target)).toEqual(['real']);
    expect(n.tags).toEqual([]);
  });

  it('extracts wiki links, markdown links and embeds', () => {
    const n = parse('a.md', '[[one|shown]] [[two#section]] [x](../b/c.md#top) [web](https://x.com) ![pic](img/p.png) ![[scan.pdf]]');
    expect(n.links.map((l) => [l.kind, l.target])).toEqual([
      ['wiki', 'one'],
      ['wiki', 'two'],
      ['md', '../b/c.md'],
    ]);
    expect(n.embeds.map((e) => e.target)).toEqual(['scan.pdf', 'img/p.png']);
  });

  it('detects a file task from status and type: task', () => {
    const n = parse('p/tasks/x.md', '---\ntitle: X\nstatus: Doing\ntype: task\ndue: 2026-11-24\n---\n');
    expect(n.fileTask).toMatchObject({ status: 'doing', done: false, due: '2026-11-24', statusLine: 3 });
  });

  it('does not treat status as a task without type: task, in a tasks/ folder or anywhere else', () => {
    expect(parse('notes/x.md', '---\nstatus: draft\n---\n').fileTask).toBeUndefined();
    expect(parse('tasks/x.md', '---\ntitle: X\nstatus: todo\n---\n').fileTask).toBeUndefined();
    expect(parse('notes/x.md', '---\ntype: task\nstatus: done\n---\n').fileTask?.done).toBe(true);
  });

  it('handles CRLF files and a byte order mark', () => {
    const n = parse('a.md', '﻿---\r\ntitle: Win\r\n---\r\n- [ ] Task one\r\n');
    expect(n.title).toBe('Win');
    expect(n.tasks[0]).toMatchObject({ line: 4, title: 'Task one' });
  });
});

describe('subtask progress', () => {
  const sub = (md: string) => parseNote('n.md', md, { mtime: 0, size: 0 }).tasks.map((t) => [t.title, t.sub?.done ?? null, t.sub?.total ?? null]);
  it('counts nested checkboxes at any depth under their parent only', () => {
    expect(sub('- [ ] Parent\n  - [x] one\n  - [ ] two\n    - [x] deep\n- [ ] Sibling\n  - [ ] mine\n')).toEqual([
      ['Parent', 2, 3],
      ['one', null, null],
      ['two', 1, 1],
      ['deep', null, null],
      ['Sibling', 0, 1],
      ['mine', null, null],
    ]);
  });
  it('stops at a line that is not indented further, and ignores plain bullets and blank lines', () => {
    expect(sub('- [ ] A\n  - plain note\n    - [x] under plain\n\n  - [ ] after blank\ntext\n  - [x] not a child\n')).toEqual([
      ['A', 1, 2],
      ['under plain', null, null],
      ['after blank', null, null],
      ['not a child', null, null],
    ]);
  });
  it('reads a title made only of digits (YAML calls it a number) as the title', () => {
    expect(parse('1.md', '---\ntitle: 1234567\n---\nbody').title).toBe('1234567');
  });
  it('a checkbox line with nothing after it is not a task, until it has text', () => {
    const n = parse('a.md', '- [ ]\n- [ ]   \n- [x]\n- [ ] Real one\n  - [ ]\n');
    expect(n.tasks.map((t) => t.title)).toEqual(['Real one']);
    expect(n.tasks[0]!.sub).toBeUndefined(); // the empty nested box does not count toward progress
  });
});

describe('markdown in a task title', () => {
  const title = (line: string): string | undefined => parse('n.md', `- [ ] ${line}\n`).tasks[0]?.title;
  it('shows words, not the marks around them', () => {
    expect(title('**Licensing (~8 hours)** due:2026-12-01')).toBe('Licensing (~8 hours)');
    expect(title('Prep [[Zaelab Ticket Level UAT Prep]] now')).toBe('Prep Zaelab Ticket Level UAT Prep now');
    expect(title('Read [[Some note|the notes]] and [the docs](https://x.test/a#b)')).toBe('Read the notes and the docs');
    expect(title('Do *this* and _that_ and ~~not this~~ with `code`')).toBe('Do this and that and not this with code');
    expect(title('![pic](a.png) Look')).toBe('Look');
  });
  it('keeps what only looks like a mark', () => {
    expect(title('Fix snake_case_name and 2 * 3 and a*b')).toBe('Fix snake_case_name and 2 * 3 and a*b');
  });
  it('still reads dates, people and tags from marked-up lines, and leaves the file text alone', () => {
    const t = parse('n.md', '- [ ] **Call** [[Dana]] @dana #ops due:2026-12-01\n').tasks[0];
    expect(t?.title).toBe('Call Dana');
    expect(t?.due).toBe('2026-12-01');
    expect(t?.who).toContain('@dana');
    expect(t?.tags).toContain('ops');
    expect(t?.raw ?? '').toContain('**Call**');
  });
});

describe('a project note called index.md', () => {
  it('goes by its folder name when it has no title or heading, and keeps a title or heading it has', () => {
    const meta = { mtime: 0, size: 0 };
    expect(parseNote('projects/site/index.md', '---\ntype: project\n---\nBody\n', meta).title).toBe('site');
    expect(parseNote('projects/site/index.md', '# Website relaunch\n', meta).title).toBe('Website relaunch');
    expect(parseNote('projects/site/index.md', '---\ntitle: The site\n---\n', meta).title).toBe('The site');
    expect(parseNote('index.md', 'Body\n', meta).title).toBe('index'); // at the top of the folder there is no folder name to use
    expect(parseNote('projects/site/index.md', 'Body\n', meta).name).toBe('index'); // the file name itself is unchanged
  });
});

describe('a link to a file that is not a note', () => {
  it('counts as a file reference, like a picture does', () => {
    const n = parse('a.md', 'Ticket [t](docs/ticket.pdf#page=2) and ![p](pic.png) and [e](../x/sheet.xlsx "title")\n');
    expect(n.embeds.map((e) => e.target)).toEqual(['docs/ticket.pdf', 'pic.png', '../x/sheet.xlsx']);
    expect(n.links).toEqual([]);
  });

  it('leaves out notes, web addresses, page links, folders, numbers and code', () => {
    const text = [
      '[n](other.md) [w](https://x.com/a.pdf) [m](mailto:a@b.co) [h](about.html) [d](example.com) [d2](www.example.org) [f](docs/) [v](1.2) [a](#top)',
      '`[c](code.pdf)`',
      '```',
      '[g](fenced.pdf)',
      '```',
    ].join('\n');
    const n = parse('a.md', text);
    expect(n.embeds).toEqual([]);
    expect(n.links.map((l) => l.target)).toEqual(['other.md']);
  });
});
