import { describe, expect, it } from 'vitest';
import { cycleHeading, frontmatterLength, isTaskLine, minimalChange, setDue, toggleTask } from '../src/task-line';

describe('toggleTask', () => {
  it('an empty line becomes an empty task with the cursor after the box', () => {
    expect(toggleTask('', 0)).toEqual({ text: '- [ ] ', cursor: 6 });
    expect(toggleTask('  ', 2)).toEqual({ text: '  - [ ] ', cursor: 8 });
  });

  it('a plain line gets a box in front of its text and keeps the cursor on the same letter', () => {
    expect(toggleTask('lego build bonsai', 5)).toEqual({ text: '- [ ] lego build bonsai', cursor: 11 });
  });

  it('a bullet or numbered item gets a box after its marker', () => {
    expect(toggleTask('- call Dana', 4)).toEqual({ text: '- [ ] call Dana', cursor: 8 });
    expect(toggleTask('  1. call Dana', 0)).toEqual({ text: '  1. [ ] call Dana', cursor: 0 });
  });

  it('a task loses its box and marker, keeping its text, indent and the cursor on the same letter', () => {
    expect(toggleTask('- [ ] call Dana', 9)).toEqual({ text: 'call Dana', cursor: 3 });
    expect(toggleTask('  - [x] done thing', 10)).toEqual({ text: '  done thing', cursor: 4 });
    expect(toggleTask('- [ ] ', 6)).toEqual({ text: '', cursor: 0 });
  });

  it('turning a task on and off again gives back the line', () => {
    for (const line of ['plain words', '- item', '3) item', '    indented']) {
      const on = toggleTask(line, 0).text;
      expect(isTaskLine(on)).toBe(true);
      // An item keeps its marker (it only loses the box); a plain line loses everything it gained.
      expect(toggleTask(on, 0).text.endsWith(line.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, ''))).toBe(true);
    }
    expect(toggleTask(toggleTask('plain words', 0).text, 0).text).toBe('plain words');
  });
});

describe('setDue', () => {
  it('adds a due day at the end of a task and puts the cursor there', () => {
    expect(setDue('- [ ] call Dana', 3, '2026-12-20')).toEqual({ text: '- [ ] call Dana due:2026-12-20', cursor: 30 });
  });

  it('replaces the day it already has and leaves the rest and the cursor alone', () => {
    expect(setDue('- [ ] call due:2026-12-01 @dana', 4, '2026-12-20')).toEqual({ text: '- [ ] call due:2026-12-20 @dana', cursor: 4 });
  });

  it('makes a plain line or an empty one a task first', () => {
    expect(setDue('call Dana', 0, '2026-12-20').text).toBe('- [ ] call Dana due:2026-12-20');
    expect(setDue('', 0, '2026-12-20').text).toBe('- [ ] due:2026-12-20');
  });
});

describe('frontmatterLength', () => {
  it('covers the front matter block and nothing when there is none', () => {
    const doc = '---\ntitle: A\n---\nbody\n';
    expect(frontmatterLength(doc)).toBe('---\ntitle: A\n---\n'.length);
    expect(frontmatterLength('body\n---\nnot front matter\n---\n')).toBe(0);
    expect(frontmatterLength('---\r\ntype:\r\n---\r\nx')).toBe('---\r\ntype:\r\n---\r\n'.length);
  });
});

describe('minimalChange', () => {
  it('finds the one span that differs', () => {
    expect(minimalChange('call Dana', '- [ ] call Dana')).toEqual({ at: 0, remove: 0, insert: '- [ ] ' });
    expect(minimalChange('- [ ] call', 'call')).toEqual({ at: 0, remove: 6, insert: '' });
    expect(minimalChange('a due:1 b', 'a due:2 b')).toEqual({ at: 6, remove: 1, insert: '2' });
    expect(minimalChange('same', 'same')).toEqual({ at: 4, remove: 0, insert: '' });
  });
});

describe('cycleHeading', () => {
  it('steps plain text to #, ##, ### and back to plain text, keeping the cursor on the same letter', () => {
    const a = cycleHeading('Plan the week', 5);
    expect(a).toEqual({ text: '# Plan the week', cursor: 7 });
    const b = cycleHeading(a.text, a.cursor);
    expect(b).toEqual({ text: '## Plan the week', cursor: 8 });
    const c = cycleHeading(b.text, b.cursor);
    expect(c).toEqual({ text: '### Plan the week', cursor: 9 });
    expect(cycleHeading(c.text, c.cursor)).toEqual({ text: 'Plan the week', cursor: 5 });
  });

  it('an empty line becomes an empty heading with the cursor after it', () => {
    expect(cycleHeading('', 0)).toEqual({ text: '# ', cursor: 2 });
  });

  it('a deeper heading loses its marks; a cursor inside the marks lands at the start of the text', () => {
    expect(cycleHeading('#### Deep', 9)).toEqual({ text: 'Deep', cursor: 4 });
    expect(cycleHeading('## Two', 1)).toEqual({ text: '### Two', cursor: 4 });
    expect(cycleHeading('### Three', 1)).toEqual({ text: 'Three', cursor: 0 });
  });

  it('keeps the indent, and leaves a tag, a list item and a task alone in their own way', () => {
    expect(cycleHeading('  indented', 2)).toEqual({ text: '  # indented', cursor: 4 });
    expect(cycleHeading('#tag word', 0)).toEqual({ text: '# #tag word', cursor: 2 });
    expect(cycleHeading('- item', 3)).toEqual({ text: '- item', cursor: 3 });
    expect(cycleHeading('- [ ] task', 8)).toEqual({ text: '- [ ] task', cursor: 8 });
  });
});
