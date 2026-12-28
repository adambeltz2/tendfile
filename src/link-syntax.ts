/**
 * The address of a markdown link, `[text](address)`. It has no spaces, and parentheses are allowed in balanced pairs one
 * deep, as in `https://en.wikipedia.org/wiki/Foo_(bar)` or a SharePoint file name ending `(TOP PRIORITY).docx`, so the
 * first `)` is not always the end of the link. These are regular expression sources, to be put inside a longer one.
 */
export const ADDRESS_UNIT = String.raw`(?:[^()\s]|\([^()\s]*\))`;
/** One or more characters of an address. */
export const ADDRESS = `${ADDRESS_UNIT}+`;
/** Everything between a link's parentheses, a title and spaces included, with balanced pairs inside. */
export const INSIDE = String.raw`(?:[^()]|\([^()]*\))*`;

/** A web address typed in the text, without the punctuation that ends the sentence around it. */
export function trimUrl(u: string): string {
  let out = u;
  for (;;) {
    const trimmed = out.replace(/[.,;:!?'"]+$/, '');
    if (trimmed !== out) {
      out = trimmed;
      continue;
    }
    // A closing bracket belongs to the address when it closes one opened inside it (`/wiki/Foo_(bar)`), and to the sentence otherwise.
    if (out.endsWith(')') && out.split(')').length > out.split('(').length) {
      out = out.slice(0, -1);
      continue;
    }
    return out;
  }
}
