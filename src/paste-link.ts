import { inCodeOrFrontmatter } from './paste-table';

/**
 * What to put in place of the selection when a web address is pasted over selected words: the words as a link, `[words](https://…)`.
 * Spaces at either end of the selection stay outside the link. undefined means paste as usual: the clipboard is not just one address,
 * nothing (or more than one line, or only spaces) is selected, the selection already holds brackets, the address has a bracket that does
 * not close (it would break the link), or the paste is in front matter or a code block, where text stays text.
 */
export function pasteLink(doc: string, from: number, to: number, pasted: string): string | undefined {
  const url = pasted.trim();
  if (from >= to || !/^https?:\/\/\S+$/i.test(url)) return undefined;
  const picked = doc.slice(from, to);
  if (/[\r\n[\]]/.test(picked) || picked.trim() === '' || inCodeOrFrontmatter(doc, from)) return undefined;
  const open = (url.match(/\(/g) ?? []).length;
  const close = (url.match(/\)/g) ?? []).length;
  if (open !== close || /[[\]<>]/.test(url)) return undefined;
  const lead = /^\s*/.exec(picked)?.[0] ?? '';
  const trail = /\s*$/.exec(picked)?.[0] ?? '';
  return `${lead}[${picked.trim()}](${url})${trail}`;
}
