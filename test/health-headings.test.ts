import { describe, expect, it } from 'vitest';
import { retargetWikiLink } from '../src/fixes';
import { checkHealth, suggestHeading } from '../src/health';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

const PLAN = '---\ntitle: Plan\ntype: note\n---\n# Plan\n## Risk log\nx\n## Budget\ny\n';

describe('Vault health: a heading link whose heading is gone', () => {
  it('lists [[Plan#Risks]] when Plan has no such heading, with the closest heading, and leaves good links alone', async () => {
    const { index } = await setup({
      'Plan.md': PLAN,
      'a.md': 'See [[Plan#Risks]].\nSee [[Plan#budget]].\nSee [[Plan#Risk log]].\nSee [[Plan]].\nBlock [[Plan#^abc123]].\n',
    });
    const r = checkHealth(index);
    expect(r.missingHeadings).toEqual([{ from: 'a.md', line: 1, target: 'Plan#Risks', note: 'Plan.md', heading: 'Risks', suggestion: 'Risk log' }]);
    expect(r.unresolved).toEqual([]);
  });
  it('says no close heading when nothing resembles it, and skips the suggestion on a quick count', async () => {
    const { index } = await setup({ 'Plan.md': PLAN, 'a.md': 'See [[Plan#Completely different]].\n' });
    expect(checkHealth(index).missingHeadings[0]?.suggestion).toBeUndefined();
    const { index: i2 } = await setup({ 'Plan.md': PLAN, 'a.md': 'See [[Plan#Risks]].\n' });
    const quick = checkHealth(i2, { suggestions: false });
    expect(quick.missingHeadings).toHaveLength(1);
    expect(quick.missingHeadings[0]?.suggestion).toBeUndefined();
  });
  it('a note with no headings at all is reported too, and a link to a missing note is still only an unresolved link', async () => {
    const { index } = await setup({ 'Plain.md': 'no headings here\n', 'a.md': '[[Plain#Intro]] and [[Nowhere#Intro]]\n' });
    const r = checkHealth(index);
    expect(r.missingHeadings.map((m) => m.target)).toEqual(['Plain#Intro']);
    expect(r.unresolved.map((u) => u.target)).toEqual(['Nowhere']);
  });
  it('a note marked health: ignore is not checked', async () => {
    const { index } = await setup({ 'Plan.md': PLAN, 'a.md': '---\nhealth: ignore\n---\nSee [[Plan#Risks]].\n' });
    expect(checkHealth(index).missingHeadings).toEqual([]);
  });
  it('the fix changes only the heading in the link, keeps the alias and the line ending, and nothing else', async () => {
    const text = 'Top\r\nSee [[Plan#Risks|the risks]] and [[Plan#Budget]].  \r\nend';
    const { store, index } = await setup({ 'Plan.md': PLAN, 'a.md': text });
    const r = await retargetWikiLink(store, index, 'a.md', 2, 'Plan#Risks', 'Plan#Risk log');
    expect(r.after).toBe('See [[Plan#Risk log|the risks]] and [[Plan#Budget]].  ');
    expect(await store.read('a.md')).toBe(text.replace('Plan#Risks', 'Plan#Risk log'));
    expect(checkHealth(index).missingHeadings).toEqual([]);
  });
});

describe('suggestHeading', () => {
  const hs = [{ text: 'Risk log' }, { text: 'Budget and cost' }, { text: 'Next steps' }];
  it('finds a heading that contains the words, or differs by a typo, and nothing else', () => {
    expect(suggestHeading(hs, 'Budget')).toBe('Budget and cost');
    expect(suggestHeading(hs, 'Next stps')).toBe('Next steps');
    expect(suggestHeading(hs, 'Risks')).toBe('Risk log');
    expect(suggestHeading(hs, 'Zebra')).toBeUndefined();
    expect(suggestHeading(hs, '')).toBeUndefined();
  });
});

describe('reading a heading link', () => {
  it('keeps the note as the target and the heading as written, for links with and without an alias', async () => {
    const { index } = await setup({ 'Plan.md': PLAN, 'a.md': '[[Plan#Risk log]] [[Plan#Budget|b]] [[Plan]] [[Plan|p]]\n' });
    expect(index.notes.get('a.md')?.links.map((l) => [l.target, l.heading])).toEqual([
      ['Plan', 'Risk log'],
      ['Plan', 'Budget'],
      ['Plan', undefined],
      ['Plan', undefined],
    ]);
  });
});
