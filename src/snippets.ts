import type { Note } from './parse';
import { fillDateVariables } from './templates';
import { frontmatterLength } from './task-line';

/**
 * Snippets: ordinary notes with `type: snippet`, in any folder. The text under the front matter is what typing `/name` in the editor puts at the
 * cursor. A `{{word}}` in it is a blank to fill in: the word is shown selected, type over it, and Tab moves to the next blank. The date and
 * time names (`{{date}}`, `{{time}}`, `{{weekday}}`, `{{date+7d}}`…) are not blanks: they are filled with the day and time of the insert.
 */

export interface Snippet {
  path: string;
  title: string;
  /** What typing `/` offers: the title in lower case with hyphens. */
  command: string;
  body: string;
}

export const isSnippet = (n: Note): boolean => n.type === 'snippet';

/** `Stand-up notes` becomes `standup-notes`: letters, digits and hyphens, as typed after the `/`. */
export function snippetCommand(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Whether what has been typed after the slash is the start of the word "snippet" (three letters or more) or goes on from it. Then the menu
 * lists every snippet, labelled `/snippet-name`, instead of mixing them in with the commands. `typed` includes the slash.
 */
export function isSnippetWord(typed: string): boolean {
  const w = typed.replace(/^\//, '').toLowerCase();
  return w.length >= 3 && ('snippet'.startsWith(w) || w.startsWith('snippet'));
}

/** The text a snippet inserts: everything under the front matter, without the blank lines around it. */
export function snippetBody(text: string): string {
  return text
    .slice(frontmatterLength(text))
    .replace(/\r\n?/g, '\n')
    .replace(/^\n+|\s+$/g, '');
}

/** The snippets of a vault, by command, each command once (the first title wins when two make the same command). */
export function listSnippets(notes: Iterable<Note>): Snippet[] {
  const out: Snippet[] = [];
  const seen = new Set<string>();
  const sorted = [...notes].filter(isSnippet).sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path));
  for (const n of sorted) {
    const command = snippetCommand(n.title);
    const body = snippetBody(n.text);
    if (!command || !body || seen.has(command)) continue;
    seen.add(command);
    out.push({ path: n.path, title: n.title, command, body });
  }
  return out;
}

/** The blanks in a snippet, in the order they first appear, once each. The date and time names are filled in, so they are not blanks. */
export function blanks(body: string): string[] {
  const out: string[] = [];
  for (const m of fillDateVariables(body, '2000-01-01').matchAll(/\{\{\s*([\p{L}\p{N}_ -]+?)\s*\}\}/gu)) if (m[1] && !out.includes(m[1])) out.push(m[1]);
  return out;
}

/**
 * The snippet as a CodeMirror snippet template: each blank becomes a numbered field `${1:name}`, in the order they stand, and any `${` or `#{` that
 * the snippet really contains is escaped so it is inserted as typed.
 */
export function toTemplate(body: string, today?: string, now?: Date): string {
  if (today) body = fillDateVariables(body, today, now);
  let out = '';
  let last = 0;
  const esc = (s: string): string => s.replace(/([$#])\{/g, '$1\\{');
  let n = 0;
  for (const m of body.matchAll(/\{\{\s*([\p{L}\p{N}_ -]+?)\s*\}\}/gu)) {
    out += esc(body.slice(last, m.index)) + '${' + ++n + ':' + m[1] + '}';
    last = (m.index ?? 0) + m[0].length;
  }
  return out + esc(body.slice(last));
}
