import { outline } from './outline';

/** A heading that can be folded: its 1-based line, its level, a key that names it (level, title and which of equal ones it is), and the last 1-based line of its body (0 when there is none). */
export interface Section {
  line: number;
  level: number;
  key: string;
  bodyTo: number;
}

/**
 * The foldable sections of a note: each heading as the editor draws it (`# ` at the start of the line), with the lines up to the next heading of the same
 * or a higher level as its body. The blank lines at the end of a body stay visible, so a folded section keeps its space before the next one.
 * Lines in frontmatter, code blocks and comments are not headings. Reading only.
 */
export function sections(text: string): Section[] {
  const lines = text.split('\n');
  const heads = outline(text).filter((h) => /^#{1,6}[ \t]/.test(lines[h.line - 1] ?? ''));
  const seen = new Map<string, number>();
  return heads.map((h, i) => {
    const next = heads.slice(i + 1).find((x) => x.level <= h.level);
    let to = next ? next.line - 1 : lines.length;
    while (to > h.line && (lines[to - 1] ?? '').trim() === '') to--;
    const base = `${h.level}|${h.title}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { line: h.line, level: h.level, key: `${base}|${n}`, bodyTo: to > h.line ? to : 0 };
  });
}

/** Which headings a remembered list of keys names in this note, as 1-based lines. A key whose heading is gone or has no body any more is dropped. */
export function foldedLines(text: string, keys: string[]): number[] {
  const want = new Set(keys);
  return sections(text)
    .filter((s) => s.bodyTo && want.has(s.key))
    .map((s) => s.line);
}

/** The keys that name these folded headings (1-based lines), to remember them. */
export function foldKeys(text: string, lines: number[]): string[] {
  const at = new Set(lines);
  return sections(text)
    .filter((s) => at.has(s.line))
    .map((s) => s.key);
}
