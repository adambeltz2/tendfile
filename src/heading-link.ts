/** A heading as plain words to compare: marks and links taken off, case and spacing ignored. */
export function normHeading(s: string): string {
  return s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** The address-style form of a heading (`My heading!` becomes `my-heading`), which is what a `#fragment` in a markdown link usually is. */
export function headingSlug(s: string): string {
  return normHeading(s)
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
}

/**
 * The line (1-based) of the heading a link names, among a note's headings: the heading's words, ignoring case and marks, or its
 * address form. The first of equal headings wins. undefined when the note has no such heading.
 */
export function headingLine(headings: { text: string; line: number }[], wanted: string): number | undefined {
  const w = normHeading(wanted);
  if (!w) return undefined;
  const slug = headingSlug(wanted);
  return (headings.find((h) => normHeading(h.text) === w) ?? headings.find((h) => headingSlug(h.text) === slug))?.line;
}
