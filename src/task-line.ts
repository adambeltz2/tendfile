/**
 * One-tap edits of a single line, for the keyboard bar on a phone: turn a line into a task (or back), and set its due day.
 * They work on the text of one line and say what it becomes and where the cursor goes; the editor applies the smallest change.
 * Nothing here knows about the browser or the editor.
 */

export interface LineEdit {
  /** The whole line after the edit. */
  text: string;
  /** Where the cursor sits in it. */
  cursor: number;
}

const TASK = /^(\s*)((?:[-*+]|\d+[.)]))\s+\[[ xX]\]\s?/;
const BULLET = /^(\s*)((?:[-*+]|\d+[.)]))\s+/;
const DUE = /(#?\bdue:\s?)(\d{4}-\d{2}-\d{2})/i;

/** Whether the line is a checkbox task (`- [ ] x`, `- [x] x`, `1. [ ] x`). */
export function isTaskLine(line: string): boolean {
  return TASK.test(line);
}

/** The front matter block at the top of a note, as the number of characters it covers (0 when there is none). */
export function frontmatterLength(doc: string): number {
  const m = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(doc);
  return m ? m[0].length : 0;
}

/**
 * Make the line a task, or take the box off a task. An empty line becomes `- [ ] ` with the cursor after it, a list item
 * gets a box after its marker, a task loses its marker and box (what is left is plain text), and any other line gets `- [ ] `
 * in front of its text. The indent is kept.
 */
export function toggleTask(line: string, cursor: number): LineEdit {
  const task = TASK.exec(line);
  if (task) {
    const indent = (task[1] ?? '').length;
    const removed = task[0].length - indent;
    return { text: line.slice(0, indent) + line.slice(task[0].length), cursor: cursor <= task[0].length ? indent : cursor - removed };
  }
  const item = BULLET.exec(line);
  if (item) {
    const at = item[0].length;
    return { text: `${line.slice(0, at)}[ ] ${line.slice(at)}`, cursor: cursor >= at ? cursor + 4 : cursor };
  }
  const indent = (/^\s*/.exec(line) ?? [''])[0].length;
  const text = `${line.slice(0, indent)}- [ ] ${line.slice(indent)}`;
  return { text, cursor: cursor >= indent ? cursor + 6 : cursor };
}

const HEADING = /^(\s*)(#{1,6})[ \t]+/;

/**
 * Step a line through the heading levels: plain text becomes `# `, then `## `, then `### `, and one more step takes the
 * heading off. A deeper heading (`####` and beyond) loses its marks. A list item or task keeps its marker (a heading on a
 * list line would stop it being a list), so it is returned as it was. The indent is kept.
 */
export function cycleHeading(line: string, cursor: number): LineEdit {
  const h = HEADING.exec(line);
  if (h) {
    const indent = (h[1] ?? '').length;
    const level = (h[2] ?? '').length;
    const next = level >= 3 ? '' : `${'#'.repeat(level + 1)} `;
    const text = line.slice(0, indent) + next + line.slice(h[0].length);
    return { text, cursor: Math.max(indent + next.length, cursor + (next.length - (h[0].length - indent))) };
  }
  if (BULLET.test(line)) return { text: line, cursor };
  const indent = (/^\s*/.exec(line) ?? [''])[0].length;
  return { text: `${line.slice(0, indent)}# ${line.slice(indent)}`, cursor: cursor >= indent ? cursor + 2 : cursor };
}

/**
 * Put a due day on the line: an existing `due:` day is replaced, otherwise `due:YYYY-MM-DD` is added at the end. A line that
 * is not yet a task becomes one first. The cursor stays where it was, or goes to the end when the day was added there.
 */
export function setDue(line: string, cursor: number, iso: string): LineEdit {
  let cur: LineEdit = { text: line, cursor };
  if (!isTaskLine(line)) cur = toggleTask(line, cursor);
  const m = DUE.exec(cur.text);
  if (m) {
    const from = m.index + (m[1] ?? '').length;
    return { text: cur.text.slice(0, from) + iso + cur.text.slice(from + 10), cursor: cur.cursor };
  }
  const bare = cur.text.replace(/[ \t]+$/, '');
  const text = `${bare} due:${iso}`;
  return { text, cursor: text.length };
}

/** The smallest single change that turns `from` into `to`: where it starts in `from`, how much it replaces and what goes in. */
export function minimalChange(from: string, to: string): { at: number; remove: number; insert: string } {
  let s = 0;
  while (s < from.length && s < to.length && from[s] === to[s]) s++;
  let a = from.length;
  let b = to.length;
  while (a > s && b > s && from[a - 1] === to[b - 1]) {
    a--;
    b--;
  }
  return { at: s, remove: a - s, insert: to.slice(s, b) };
}
