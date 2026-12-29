import type { Note } from './parse';
import { frontmatterLength } from './task-line';

/**
 * Snippets: ordinary notes with `type: snippet`, in any folder. The text under the front matter is what typing `/name` in the editor puts at the
 * cursor. A `{{word}}` in it is a blank to fill in: the word is shown selected, type over it, and Tab moves to the next blank.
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

/** The blanks in a snippet, in the order they first appear, once each. */
export function blanks(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(/\{\{\s*([\p{L}\p{N}_ -]+?)\s*\}\}/gu)) if (m[1] && !out.includes(m[1])) out.push(m[1]);
  return out;
}

/**
 * The snippet as a CodeMirror snippet template: each blank becomes a numbered field `${1:name}`, in the order they stand, and any `${` or `#{` that
 * the snippet really contains is escaped so it is inserted as typed.
 */
export function toTemplate(body: string): string {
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
