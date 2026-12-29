import { describe, expect, it } from 'vitest';
import { parseNote } from '../src/parse';
import { fillDateVariables } from '../src/templates';
import { isSnippetWord, blanks, isSnippet, listSnippets, snippetBody, snippetCommand, toTemplate } from '../src/snippets';

const note = (path: string, text: string) => parseNote(path, text, { mtime: 0, size: text.length });

describe('snippetCommand', () => {
  it('is the title in lower case with hyphens, as typed after the slash', () => {
    expect(snippetCommand('Stand-up notes')).toBe('stand-up-notes');
    expect(snippetCommand("Dana's  SQL header!")).toBe('danas-sql-header');
    expect(snippetCommand('   ')).toBe('');
  });
});

describe('snippetBody', () => {
  it('is what is under the front matter, without blank lines around it, with plain line endings', () => {
    expect(snippetBody('---\ntitle: S\ntype: snippet\n---\n\nHello\nthere\n\n')).toBe('Hello\nthere');
    expect(snippetBody('---\r\ntitle: S\r\n---\r\nA\r\nB\r\n')).toBe('A\nB');
    expect(snippetBody('No front matter\n')).toBe('No front matter');
  });
});

describe('listSnippets', () => {
  const notes = [
    note('snippets/standup.md', '---\ntitle: Standup\ntype: snippet\n---\n- Yesterday: {{what}}\n- Today:\n'),
    note('anywhere/else/header.md', '---\ntitle: SQL header\ntype: snippet\n---\n-- Owner: {{owner}}\n-- Date: {{owner}}\n'),
    note('snippets/not-one.md', '---\ntitle: Not one\ntype: note\n---\nbody\n'),
    note('snippets/empty.md', '---\ntitle: Empty\ntype: snippet\n---\n\n'),
    note('b/standup2.md', '---\ntitle: Stand-up\ntype: snippet\n---\nsecond, a different command\n'),
    note('c/dup.md', '---\ntitle: SQL  header\ntype: snippet\n---\nsame command as SQL header\n'),
  ];
  it('lists only notes with type: snippet, wherever they are, skipping empty ones and repeated commands', () => {
    expect(notes.filter(isSnippet).map((n) => n.path)).toHaveLength(5);
    const list = listSnippets(notes);
    expect(list.map((s) => s.command).sort()).toEqual(['sql-header', 'stand-up', 'standup']);
    expect(list.filter((s) => s.command === 'sql-header')).toHaveLength(1);
  });
});

describe('date and time names in a snippet', () => {
  const NOW = new Date(2026, 11, 29, 9, 5);
  it('are filled with the day and time of the insert, and every other name stays a blank', () => {
    expect(fillDateVariables('## {{date}} {{weekday}} at {{time}} {{what}}', '2026-12-29', NOW)).toBe('## 2026-12-29 Tuesday at 09:05 {{what}}');
    expect(fillDateVariables('due {{date+7d}} wk {{week}} {{datelong}} {{month}} {{year}} {{day}}', '2026-12-29', NOW)).toBe(
      'due 2027-01-05 wk 53 Tuesday 29 December 2026 December 2026 29',
    );
    expect(fillDateVariables('{{constructor}} {{ who }}', '2026-12-29', NOW)).toBe('{{constructor}} {{ who }}');
  });
  it('are not blanks, and toTemplate fills them when given the day', () => {
    const body = '{{date}} {{what}} {{time}}';
    expect(blanks(body)).toEqual(['what']);
    expect(toTemplate(body, '2026-12-29', NOW)).toBe('2026-12-29 ${1:what} 09:05');
    expect(toTemplate(body)).toBe('${1:date} ${2:what} ${3:time}'); // without a day, nothing is filled
  });
});

describe('blanks and toTemplate', () => {
  it('finds each blank name once, in order, and makes every blank its own numbered stop', () => {
    const body = 'A {{what}} B {{who}} C {{what}}';
    expect(blanks(body)).toEqual(['what', 'who']);
    expect(toTemplate(body)).toBe('A ${1:what} B ${2:who} C ${3:what}');
  });
  it('keeps a literal ${ or #{ as typed', () => {
    expect(toTemplate('echo ${HOME} and #{x} and {{a}}')).toBe('echo $\\{HOME} and #\\{x} and ${1:a}');
  });
  it('a snippet with no blanks is its own text', () => {
    expect(toTemplate('plain\ntext')).toBe('plain\ntext');
  });
});

describe('isSnippetWord', () => {
  it('is true from three letters of the word snippet on, and for anything that goes on from it', () => {
    for (const t of ['/sni', '/snip', '/snippet', '/Snippet', '/snippet-', '/snippet-standup']) expect(isSnippetWord(t), t).toBe(true);
    for (const t of ['/', '/s', '/sn', '/sniff', '/standup', '/table', '']) expect(isSnippetWord(t), t).toBe(false);
  });
});
