import { cleanTitle } from './parse';

const BOX = /^(\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+)(.*)$/;

/**
 * A checkbox line with a new title and everything else exactly as it was. A line reads as the title followed by the dates, people, tags
 * and so on that belong to it, so the new title replaces the leading words and the rest stays untouched, including the order and the
 * spacing of those marks. When a mark sits in the middle of the title (`Call @dana about the plan`) there is no clean place to cut, so
 * the answer is null and the line is left for the note to edit. Also null for an empty title, or one that is already the title.
 */
export function retitleLine(line: string, title: string): string | null {
  const m = BOX.exec(line);
  const next = title.replace(/\s+/g, ' ').trim();
  if (!m || !next) return null;
  const head = m[1] as string;
  const rest = m[2] as string;
  const current = cleanTitle(rest);
  if (next === current) return null;
  const squash = (x: string): string => x.replace(/\s+/g, ' ').trim();
  const boundary = (at: number): boolean => at === 0 || at === rest.length || /\s/.test(rest[at] as string) || /\s/.test(rest[at - 1] as string);
  // The title is a run of words with no mark inside it (markdown marks are fine, they are part of the words), after any leading marks
  // such as a priority and before the trailing ones. Take the widest such run that reads as the current title.
  for (let cut = rest.length; cut >= 0; cut--) {
    if (!boundary(cut) || cleanTitle(rest.slice(cut)) !== '') continue;
    for (let start = cut; start >= 0; start--) {
      if (!boundary(start) || cleanTitle(rest.slice(0, start)) !== '') continue;
      const span = rest.slice(start, cut);
      if (cleanTitle(span) !== current || cleanTitle(span, false) !== squash(span)) continue;
      const lead = rest.slice(0, start);
      const tail = rest.slice(cut).replace(/^\s*/, '');
      return `${head}${lead}${next}${tail ? ` ${tail}` : ''}`;
    }
  }
  return null;
}
