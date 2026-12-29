import { describe, expect, it } from 'vitest';
import { applyBulk } from '../src/bulk';
import { VaultIndex } from '../src/index';
import { findMentions, mentionNames, planMentionLink } from '../src/mentions';
import { MemoryStorage } from '../src/memory-storage';

const FILES: Record<string, string> = {
  'template-review.md': '---\ntitle: Template Review\naliases: [TR doc]\n---\n# Template Review\nField templates for the migration.\n',
  'weekly.md':
    '---\ntitle: Weekly sync\n---\n- Walk through the template review before Friday\n- Already linked: [[Template Review]] here\n- A [markdown link to the Template Review](x.md) too\n',
  'cutover.md': 'Needs the Template Review signed off.\r\nAnd the TR doc is attached.\r\n',
  'code.md':
    '---\ntitle: Code\n---\n```\nTemplate Review in code\n```\nUse `Template Review` inline. See https://x.io/Template Review/a\n<!--\nTemplate Review in a comment\n-->\n',
  'boundary.md': 'Template Reviews and Template Reviewed and MyTemplate Review are not it.\nBut "Template Review" is, and so is Template Review\'s date.\n',
  'frontmatter.md': '---\ntitle: Template Review notes\nsummary: Template Review\n---\nnothing here\n',
  'many.md': 'Template Review one\nTemplate Review two\nTemplate Review three\nTemplate Review four\n',
  'other.md': 'No mention.\n',
};

async function setup(files = FILES) {
  const storage = new MemoryStorage({ ...files });
  const index = new VaultIndex(storage);
  await index.scan();
  return { storage, index, target: index.notes.get('template-review.md')! };
}

describe('mentionNames', () => {
  it('uses the title and aliases, once each, skipping very short or date-like ones', async () => {
    const { target } = await setup();
    expect(mentionNames(target)).toEqual(['Template Review', 'TR doc']);
    const n = { ...target, title: '2026-12-28', aliases: ['ab', 'template review', ' Real  name '] };
    expect(mentionNames(n)).toEqual(['template review', 'Real name']);
  });
});

describe('findMentions', () => {
  it('finds plain-word mentions with their line, column and the words as written, in other notes only', async () => {
    const { index, target } = await setup();
    const { list } = findMentions(index, target);
    const at = (p: string) => list.filter((m) => m.path === p).map((m) => [m.line, m.col, m.matched]);
    expect(at('weekly.md')).toEqual([[4, 19, 'template review']]);
    expect(at('cutover.md')).toEqual([
      [1, 10, 'Template Review'],
      [2, 8, 'TR doc'],
    ]);
    expect(list.some((m) => m.path === 'template-review.md')).toBe(false);
  });
  it('ignores words already in a link, in code, in a web address, in a comment, in front matter, and inside longer words', async () => {
    const { index, target } = await setup();
    const paths = new Set(findMentions(index, target).list.map((m) => m.path));
    expect(paths.has('code.md')).toBe(false);
    expect(paths.has('frontmatter.md')).toBe(false);
    expect(paths.has('other.md')).toBe(false);
    const weekly = findMentions(index, target).list.filter((m) => m.path === 'weekly.md');
    expect(weekly).toHaveLength(1); // the [[link]] and the markdown link are not mentions
    const b = findMentions(index, target).list.filter((m) => m.path === 'boundary.md');
    expect(b.map((m) => m.line)).toEqual([2]); // "Template Reviews", "Reviewed" and "MyTemplate Review" do not count
  });
  it('lists at most three lines of one note, and says there were more', async () => {
    const { index, target } = await setup();
    const r = findMentions(index, target);
    expect(r.list.filter((m) => m.path === 'many.md')).toHaveLength(3);
    expect(r.more).toBe(true);
  });
});

describe('planMentionLink', () => {
  it('turns the words into [[their own spelling]] when that name finds the note, changing nothing else', async () => {
    const { index, target } = await setup();
    const m = findMentions(index, target).list.find((x) => x.path === 'weekly.md')!;
    const e = planMentionLink(index, m, target)!;
    expect(e.after).toBe(FILES['weekly.md']!.replace('template review before', '[[template review]] before'));
    expect(e.before).toBe(FILES['weekly.md']);
    expect(e.was).toBe('- Walk through the template review before Friday');
    expect(e.now).toBe('- Walk through the [[template review]] before Friday');
  });
  it('an alias that finds the note is written as it stands, and Windows line endings stay', async () => {
    const { index, target } = await setup();
    const m = findMentions(index, target).list.find((x) => x.path === 'cutover.md' && x.line === 2)!;
    const e = planMentionLink(index, m, target)!;
    expect(e.after).toBe('Needs the Template Review signed off.\r\nAnd the [[TR doc]] is attached.\r\n');
  });
  it('when the words would find a different note (two share the name), it links by file name and keeps the words', async () => {
    const { index } = await setup({ ...FILES, 'archive/tr-old.md': '---\ntitle: Template Review\n---\nOld.\n' });
    const old = index.notes.get('archive/tr-old.md')!;
    const m = findMentions(index, old).list.find((x) => x.path === 'weekly.md')!;
    const e = planMentionLink(index, m, old)!;
    expect(e.now).toBe('- Walk through the [[tr-old|template review]] before Friday');
  });

  it('gives up when the line has changed since', async () => {
    const { index, target } = await setup();
    const m = findMentions(index, target).list.find((x) => x.path === 'weekly.md')!;
    expect(planMentionLink(index, { ...m, col: m.col + 1 }, target)).toBeUndefined();
    expect(planMentionLink(index, { ...m, line: 99 }, target)).toBeUndefined();
  });
  it('applies through the guarded write path, becomes a back-link, and Undo restores the bytes', async () => {
    const { storage, index, target } = await setup();
    const m = findMentions(index, target).list.find((x) => x.path === 'weekly.md')!;
    const e = planMentionLink(index, m, target)!;
    await applyBulk(storage, index, [e], 'forward');
    expect(await storage.read('weekly.md')).toBe(e.after);
    expect(index.backlinks('template-review.md').some((b) => b.from === 'weekly.md')).toBe(true);
    expect(findMentions(index, target).list.some((x) => x.path === 'weekly.md')).toBe(false);
    await applyBulk(storage, index, [e], 'back');
    expect(await storage.read('weekly.md')).toBe(FILES['weekly.md']);
  });
});
