import { describe, expect, it } from 'vitest';
import { linkAt } from '../src/linknote';
import { outline } from '../src/outline';
import { parseNote } from '../src/parse';
import { cleanTitle, plainInline } from '../src/parse';
import { readingStats, toHtml, toPlain } from '../src/render';

// A SharePoint link to a Word file: the file name ends with (TOP PRIORITY), so there is a ")" before the end of the address.
const URL_ =
  'https://herffjones-my.sharepoint.com/:w:/r/personal/arbeltz_herffjones_com/Documents/2026.06.01%20-%20Product%20Breakout%20-%20Notes%20From%20Derek%20(TOP%20PRIORITY).docx?d=wa37fe3cf08e44f72bae45616230d115f&csf=1&web=1&e=PsDxG1';
const LINE = `- 2026.06.01 - Product Breakout - Notes From Derek (TOP PRIORITY) - [LINK](${URL_})`;

describe('a link address with parentheses in it', () => {
  it('is read to its real end, in the index and under the cursor', () => {
    // Web addresses are not kept as links to notes; a path with a parenthesis in it is, in full.
    const n = parseNote('a.md', `# A\n${LINE}\n- [r](notes/b(1).md) and [s](c.md#top)\n`, { mtime: 1, size: 1 });
    expect(n.links.filter((l) => l.kind === 'md').map((l) => l.target)).toEqual(['notes/b(1).md', 'c.md']);
    expect(linkAt(LINE, LINE.length - 10)).toEqual({ kind: 'url', target: URL_ });
    expect(linkAt('[a](b(c).md) and [d](e.md)', 4)).toEqual({ kind: 'md', target: 'b(c).md' });
    expect(linkAt('[a](b(c).md) and [d](e.md)', 20)).toEqual({ kind: 'md', target: 'e.md' });
  });

  it('is taken out of a title and a plain-text version whole, leaving only its label', () => {
    expect(plainInline(`See [LINK](${URL_}) now`)).toBe('See LINK now');
    expect(cleanTitle(`Read [the notes](${URL_}) today`)).toBe('Read the notes today');
    expect(plainInline('A ![pic](x(1).png) and [b](c(d).md) end')).toBe('A  and b end');
  });

  it('renders as one link in a hand-over, and leaves no part of the address in the text', () => {
    const html = toHtml(`[LINK](${URL_})`);
    expect(html).toContain(`href="${URL_.replaceAll('&', '&amp;')}"`);
    expect(html).not.toContain('.docx?d=wa37fe3cf08e44f72bae45616230d115f&csf=1&web=1&e=PsDxG1</');
    expect(toPlain(`Notes: [LINK](${URL_}) done`)).toContain(`Notes: LINK (${URL_}) done`); // the whole address, then the text after it
    expect(readingStats(`one [two](${URL_}) three`).words).toBe(3);
  });

  it('does not change how ordinary links, titles and images read', () => {
    expect(linkAt('[a](b.md#top)', 3)).toEqual({ kind: 'md', target: 'b.md', heading: 'top' });
    expect(plainInline('[a](b.md) and (c) and [d](e.md "title")')).toBe('a and (c) and d');
    expect(outline('# Read [here](https://x.org/a(b)) now\n').map((h) => h.title)).toEqual(['Read here now']);
  });
});
