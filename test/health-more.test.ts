import { describe, expect, it } from 'vitest';
import { applyLinkFixes } from '../src/fixes';
import { checkHealth } from '../src/health';
import { bodyOf, brokenFrontmatter, emptyNotes, fixFrontmatterSpaces, mixedLineEndings, oldOpenTasks, planEmbedFixes, sameContent } from '../src/health-more';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

async function setup(files: Record<string, string>) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  return { store, index };
}

describe('emptyNotes', () => {
  it('lists a note with no body or only headings, and leaves out ones with anything in them', async () => {
    const { index } = await setup({
      'blank.md': '',
      'only-fm.md': '---\ntitle: T\n---\n',
      'heading.md': '---\ntitle: H\n---\n# H\n\n## Later\n',
      'text.md': '# T\nsome words\n',
      'link.md': '[[text]]\n',
      'task.md': '- [ ] one\n',
      'pic.md': '![](a.png)\n',
      'index.md': '',
      'tasknote.md': '---\ntype: task\nstatus: open\n---\n',
      'skip.md': '---\nhealth: ignore\n---\n',
    });
    expect(emptyNotes(index)).toEqual(['blank.md', 'heading.md', 'only-fm.md']);
  });
  it('bodyOf is the text after the frontmatter, and all of it when there is none', () => {
    expect(bodyOf('---\na: 1\n---\nbody\n')).toBe('body\n');
    expect(bodyOf('no fm\n')).toBe('no fm\n');
    expect(bodyOf('---\nunclosed\n')).toBe('---\nunclosed\n');
  });
});

describe('sameContent', () => {
  it('groups notes whose whole text is identical, and ignores empty ones and near matches', async () => {
    const { index } = await setup({
      'a.md': '# Same\nbody\n',
      'copy/a.md': '# Same\nbody\n',
      'b.md': '# Same\nbody!\n',
      'e1.md': '',
      'e2.md': '',
    });
    expect(sameContent(index)).toEqual([['a.md', 'copy/a.md']]);
  });
});

describe('brokenFrontmatter and fixFrontmatterSpaces', () => {
  const bad = '---\ntitle: T\nseries:Weekly sync\n---\nbody\r\n';
  it('lists notes whose frontmatter cannot be read, and says which can be fixed in a click', async () => {
    const { index } = await setup({ 'bad.md': bad, 'ok.md': '---\ntitle: T\n---\n', 'worse.md': '---\ntitle: [unclosed\n---\n' });
    const list = brokenFrontmatter(index);
    expect(list.map((b) => b.path)).toEqual(['bad.md', 'worse.md']);
    expect(list[0]?.fixLines.length).toBe(1);
    expect(list[1]?.fixLines).toEqual([]);
  });
  it('the fix adds one space and leaves every other byte alone, and a second run does nothing', async () => {
    const { store, index } = await setup({ 'bad.md': bad });
    const r = await fixFrontmatterSpaces(store, index, 'bad.md');
    expect(r).toMatchObject({ line: 3, before: 'series:Weekly sync', after: 'series: Weekly sync', written: true });
    expect(await store.read('bad.md')).toBe(bad.replace('series:Weekly', 'series: Weekly'));
    expect(brokenFrontmatter(index)).toEqual([]);
    expect((await fixFrontmatterSpaces(store, index, 'bad.md')).written).toBe(false);
  });
});

describe('mixedLineEndings', () => {
  it('lists only notes that use both kinds', async () => {
    const { index } = await setup({ 'mixed.md': 'a\r\nb\nc\r\n', 'crlf.md': 'a\r\nb\r\n', 'lf.md': 'a\nb\n' });
    expect(mixedLineEndings(index)).toEqual(['mixed.md']);
  });
});

describe('oldOpenTasks', () => {
  it('lists open tasks created more than 90 days ago, oldest first; not done ones, new ones or ones with no date', async () => {
    const { index } = await setup({
      'a.md':
        '- [ ] oldest created:2026-01-01\n- [ ] old created:2026-06-01\n- [x] finished created:2026-01-01\n- [ ] recent created:2026-11-01\n- [ ] undated\n- [ ] exactly ninety created:2026-09-02\n',
    });
    const list = oldOpenTasks(index, '2026-12-01');
    expect(list.map((t) => [t.title, t.days])).toEqual([
      ['oldest', 334],
      ['old', 183],
    ]);
    expect(oldOpenTasks(index, '2026-12-01', 29).map((t) => t.title)).toContain('recent');
  });
});

describe('planEmbedFixes', () => {
  it('fixes every missing picture that has one unused file of the same name, as exact lines, and changes nothing else', async () => {
    const files = {
      'notes/a.md': 'before\n![shot](old/shot.png)\nafter\n',
      'notes/b.md': '![other](gone.png)\n',
      'assets/shot.png': 'x',
    };
    const { store, index } = await setup(files);
    const r = checkHealth(index);
    expect(r.missingEmbeds.map((m) => m.suggestionPath ?? null)).toEqual(['assets/shot.png', null]);
    const fixes = planEmbedFixes(index, r.missingEmbeds);
    expect(fixes.map((f) => [f.from, f.line, f.before, f.after])).toEqual([['notes/a.md', 2, '![shot](old/shot.png)', '![shot](../assets/shot.png)']]);
    const done = await applyLinkFixes(store, index, fixes);
    expect(done.skipped).toBe(0);
    expect(await store.read('notes/a.md')).toBe('before\n![shot](../assets/shot.png)\nafter\n');
    expect(await store.read('notes/b.md')).toBe(files['notes/b.md']);
  });
});
