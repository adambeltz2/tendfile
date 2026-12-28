import { describe, expect, it } from 'vitest';
import { foldedLines, foldKeys, sections } from '../src/fold';

const NOTE = ['---', 'title: T', '---', '# One', 'a', '', '## Two', 'b', 'c', '', '## Three', '', '# Four', 'd', '', ''].join('\n');

describe('sections', () => {
  it('gives every heading its body up to the next heading of the same or a higher level, without the blank lines at the end', () => {
    expect(sections(NOTE).map((s) => [s.line, s.level, s.bodyTo])).toEqual([
      [4, 1, 11], // # One: a, ## Two with b and c, ## Three
      [7, 2, 9], // ## Two: b, c
      [11, 2, 0], // ## Three has nothing under it
      [13, 1, 14], // # Four: d
    ]);
  });
  it('skips frontmatter, code blocks, comments and indented lines', () => {
    const t = '---\n# not\n---\n```\n# code\n```\n<!--\n# hidden\n-->\n    # indented\n# Real\nbody\n';
    expect(sections(t).map((s) => s.line)).toEqual([11]);
  });
  it('names equal headings apart', () => {
    const t = '## Notes\nx\n## Notes\ny\n';
    expect(sections(t).map((s) => s.key)).toEqual(['2|Notes|1', '2|Notes|2']);
  });
});

describe('remembering folds', () => {
  it('keys round trip to lines, even after text is added above', () => {
    const keys = foldKeys(NOTE, [7, 13]);
    expect(keys).toEqual(['2|Two|1', '1|Four|1']);
    expect(foldedLines(`# New\nline\n${NOTE}`, keys)).toEqual([9, 15]);
  });
  it('drops a key whose heading is gone or has no body', () => {
    expect(foldedLines(NOTE, ['2|Three|1', '2|Nope|1', '2|Two|1'])).toEqual([7]);
  });
});
