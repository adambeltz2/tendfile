import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * A long press or a drag on text can name a text node, not an element, as an event's target (seen on Android Chrome as
 * "e.target.closest is not a function"). A text node has no `closest`, so every handler that looks for the element around the
 * target uses `closestEl` from `web/util.ts`, never `.closest` on the raw target.
 */
const RAW = /\.target\s*(?:as\s+[\w<>| ]+?)?\)?\s*\??\.closest\b/;

describe('event targets', () => {
  const files = readdirSync('web').filter((f) => f.endsWith('.ts') && f !== 'util.ts');

  it('no handler calls .closest on a raw event target', () => {
    const hits: string[] = [];
    for (const f of files) {
      readFileSync(`web/${f}`, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (RAW.test(line)) hits.push(`web/${f}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(hits, 'use closestEl(e.target, selector) from ./util instead').toEqual([]);
  });

  it('the pattern catches the forms that caused the bug', () => {
    for (const bad of [
      "const a = (e.target as HTMLElement).closest('a');",
      "const a = (e.target as HTMLElement | null)?.closest('a');",
      "const a = (ev.target as Element).closest<HTMLElement>('a');",
      "const a = e.target.closest('a');",
    ])
      expect(RAW.test(bad), bad).toBe(true);
    for (const ok of ["const a = closestEl(e.target, 'a');", 'const t = e.target as HTMLInputElement;', "const a = el.closest('a');"])
      expect(RAW.test(ok), ok).toBe(false);
  });
});
