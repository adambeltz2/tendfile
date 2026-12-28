import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Words for screens that were removed, or for how a screen opens, have contradicted the app before: the README named the Weekly
 * review after 2.54.0 removed it, and said Tasks opens on a Today view when it opens on All, grouped by date. These pages
 * describe the app to a reader, so they must not bring those words back. (The change log and the planning documents keep history.)
 */
const PAGES = ['README.md', 'docs/FEATURES.md', 'docs/GETTING-STARTED.md', 'docs/INFORMATION-ARCHITECTURE.md', 'web/guide.ts'];

const STALE: { re: RegExp; why: string }[] = [
  { re: /weekly review (screen|tab|step|page)|(open|use|start) the weekly review|\ba weekly review\b/i, why: 'the Weekly review screen was removed in 2.54.0' },
  { re: /\bToday view\b/i, why: 'there is no Today view: Tasks opens on All, grouped by date' },
  { re: /\bopen(s|ing)? on (its )?Today\b/i, why: 'Tasks opens on All, grouped by date' },
];

describe('the pages that describe the app', () => {
  for (const page of PAGES) {
    it(`${page} does not describe a removed screen or the wrong default view`, () => {
      const hits: string[] = [];
      readFileSync(page, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          for (const s of STALE) if (s.re.test(line)) hits.push(`${page}:${i + 1}: ${s.why}: ${line.trim().slice(0, 120)}`);
        });
      expect(hits).toEqual([]);
    });
  }

  it('the README and the Features list agree on what Tasks opens on', () => {
    for (const page of ['README.md', 'docs/FEATURES.md']) {
      const text = readFileSync(page, 'utf8');
      expect(text, page).toMatch(/opens on \*{0,2}All\b|opening on All\b/);
    }
  });
});
