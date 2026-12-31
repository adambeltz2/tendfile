import { describe, expect, it } from 'vitest';
import { mapFrontmatterListItems } from '../src/frontmatter';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { parseNote } from '../src/parse';
import { StaleError } from '../src/writeback';
import { applyTagChange, checkTagChange, likeness, lookAlikes, nestedTags, normTag, planTagChange, retagText, tagRows } from '../src/tag-manager';

const set = (...t: string[]): ReadonlySet<string> => new Set(t);

describe('mapFrontmatterListItems', () => {
  const up = (x: string): string | null => (x === 'a' ? 'b' : x);
  it('changes items in an inline list, a block list and a plain value, keeping everything around them', () => {
    expect(mapFrontmatterListItems('---\ntitle: T\ntags: [a, c] # keep\nz: 1\n---\nbody\n', 'tags', up)).toBe(
      '---\ntitle: T\ntags: [b, c] # keep\nz: 1\n---\nbody\n',
    );
    expect(mapFrontmatterListItems('---\ntags:\n  - a\n  - c\nz: 1\n---\n', 'tags', up)).toBe('---\ntags:\n  - b\n  - c\nz: 1\n---\n');
    expect(mapFrontmatterListItems('---\ntags: a, c\n---\n', 'tags', up)).toBe('---\ntags: b, c\n---\n');
    expect(mapFrontmatterListItems('---\ntags: a\n---\n', 'tags', up)).toBe('---\ntags: b\n---\n');
  });
  it('keeps quotes and a # in front of an item, and Windows line endings', () => {
    expect(mapFrontmatterListItems('---\r\ntags: ["#a", \'c\']\r\n---\r\n', 'tags', up)).toBe('---\r\ntags: ["#b", \'c\']\r\n---\r\n');
  });
  it('drops an item that becomes the same as one already there, and writes an emptied list as []', () => {
    expect(mapFrontmatterListItems('---\ntags: [b, a, B]\n---\n', 'tags', up)).toBe('---\ntags: [b]\n---\n');
    expect(mapFrontmatterListItems('---\ntags:\n  - b\n  - a\n---\n', 'tags', up)).toBe('---\ntags:\n  - b\n---\n');
    expect(mapFrontmatterListItems('---\ntags: [a]\n---\n', 'tags', () => null)).toBe('---\ntags: []\n---\n');
    expect(mapFrontmatterListItems('---\ntags:\n  - a\n---\nx\n', 'tags', () => null)).toBe('---\ntags: []\n---\nx\n');
  });
  it('does nothing when nothing changes, there is no front matter or no such key', () => {
    const t = '---\ntags: [x, y]\n---\n';
    expect(mapFrontmatterListItems(t, 'tags', up)).toBe(t);
    expect(mapFrontmatterListItems('no front matter #a', 'tags', up)).toBe('no front matter #a');
    expect(mapFrontmatterListItems('---\ntitle: T\n---\n', 'tags', up)).toBe('---\ntitle: T\n---\n');
  });
});

describe('retagText', () => {
  it('renames the tag in the front matter and in the text, any spelling, and leaves the rest byte for byte', () => {
    const t = '---\ntitle: T\ntags: [Launch, other]\n---\n# Head\nSee #LAUNCH and #launch-plan.\n- [ ] Do it #launch due:2026-12-30\n';
    expect(retagText(t, set('launch'), 'go-live')).toBe(
      '---\ntitle: T\ntags: [go-live, other]\n---\n# Head\nSee #go-live and #launch-plan.\n- [ ] Do it #go-live due:2026-12-30\n',
    );
  });
  it('does not touch code blocks, code spans, front matter keys other than tags, headings or addresses', () => {
    const t = '---\nkind: #launch\n---\n# launch\n```\n#launch\n```\nA `#launch` span and http://x.com/#launch and C#launch.\n';
    expect(retagText(t, set('launch'), 'x')).toBe(t);
  });
  it('merges several tags into one', () => {
    expect(retagText('---\ntags: [a, b, c]\n---\n#a #b #c\n', set('a', 'b'), 'm')).toBe('---\ntags: [m, c]\n---\n#m #m #c\n');
  });
  it('deletes a tag: from the list, and the word with one space in the text', () => {
    expect(retagText('---\ntags: [a, c]\n---\nx #a y\n#a start\nend #a\n- [ ] t #a #c\n', set('a'), null)).toBe(
      '---\ntags: [c]\n---\nx y\nstart\nend\n- [ ] t #c\n',
    );
  });
  it('keeps Windows line endings', () => {
    expect(retagText('---\r\ntags: [a]\r\n---\r\nx #a\r\n', set('a'), 'b')).toBe('---\r\ntags: [b]\r\n---\r\nx #b\r\n');
    expect(retagText('x #a\r\ny\r\n', set('a'), null)).toBe('x\r\ny\r\n');
  });
  it('a tag with a slash is its own tag, not a part of another', () => {
    expect(retagText('#a #a/b\n', set('a'), 'z')).toBe('#z #a/b\n');
  });
  it('a note that does not use the tag comes back unchanged', () => {
    const t = '---\ntags: [x]\n---\n#y\n';
    expect(retagText(t, set('a'), 'b')).toBe(t);
  });
});

describe('checkTagChange and normTag', () => {
  it('writes a tag the way the app keeps it', () => {
    expect(normTag('  #Launch Plan ')).toBe('launch-plan');
  });
  it('says what is wrong', () => {
    expect(checkTagChange({ kind: 'rename', from: ['a'], to: '' })).toMatch(/new tag/);
    expect(checkTagChange({ kind: 'rename', from: ['a'], to: '123' })).toMatch(/letter/);
    expect(checkTagChange({ kind: 'rename', from: ['a'], to: 'a.b' })).toMatch(/letters/);
    expect(checkTagChange({ kind: 'rename', from: [], to: 'b' })).toMatch(/Pick/);
    expect(checkTagChange({ kind: 'delete', tags: [] })).toMatch(/Pick/);
    expect(checkTagChange({ kind: 'rename', from: ['a'], to: 'b' })).toBeNull();
  });
});

describe('plan, apply and undo', () => {
  const files = {
    'one.md': '---\ntitle: One\ntags: [Launch]\n---\nbody #launch\n',
    'two.md': 'plain #launch note\r\n',
    'three.md': '---\ntitle: Three\ntags: [other]\n---\n#other\n',
    'task.md': '---\ntitle: T\ntype: task\nstatus: todo\ntags:\n  - launch\n  - x\n---\n',
  };
  const setup = async () => {
    const storage = new MemoryStorage({ ...files });
    const index = new VaultIndex(storage);
    await index.scan();
    return { storage, index };
  };

  it('plans only the notes that use the tag, with the first changed line before and after, and writes nothing', async () => {
    const { storage, index } = await setup();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['launch'], to: 'go-live' });
    expect(edits.map((e) => e.path)).toEqual(['one.md', 'task.md', 'two.md']);
    expect(edits[0]).toMatchObject({ path: 'one.md', line: 3, was: 'tags: [Launch]', now: 'tags: [go-live]' });
    expect(await storage.read('one.md')).toBe(files['one.md']);
  });

  it('applies it so the index agrees, leaves other notes byte-identical, and Undo restores every byte', async () => {
    const { storage, index } = await setup();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['launch'], to: 'go-live' });
    await applyTagChange(storage, index, edits);
    expect(await storage.read('one.md')).toBe('---\ntitle: One\ntags: [go-live]\n---\nbody #go-live\n');
    expect(await storage.read('two.md')).toBe('plain #go-live note\r\n');
    expect(await storage.read('task.md')).toBe('---\ntitle: T\ntype: task\nstatus: todo\ntags:\n  - go-live\n  - x\n---\n');
    expect(await storage.read('three.md')).toBe(files['three.md']);
    expect(tagRows(index).map((r) => r.tag)).not.toContain('launch');
    expect(tagRows(index).find((r) => r.tag === 'go-live')?.count).toBe(3);
    for (const e of edits) expect(parseNote(e.path, e.after, { mtime: 0, size: 0 }).tags).not.toContain('launch');
    await applyTagChange(storage, index, edits, 'back');
    for (const [p, t] of Object.entries(files)) expect(await storage.read(p), p).toBe(t);
  });

  it('merge puts two tags into one, and the count is the notes that carry either', async () => {
    const { storage, index } = await setup();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['launch', 'other'], to: 'x' });
    await applyTagChange(storage, index, edits);
    expect(tagRows(index).find((r) => r.tag === 'x')?.count).toBe(4);
  });

  it('delete takes the tag out of every note', async () => {
    const { storage, index } = await setup();
    await applyTagChange(storage, index, await planTagChange(storage, index, { kind: 'delete', tags: ['launch'] }));
    expect(await storage.read('one.md')).toBe('---\ntitle: One\ntags: []\n---\nbody\n');
    expect(tagRows(index).map((r) => r.tag)).not.toContain('launch');
  });

  it('a note changed after the plan stops the apply and is not overwritten', async () => {
    const { storage, index } = await setup();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['launch'], to: 'go-live' });
    await storage.write('task.md', files['task.md'] + 'later\n', (await storage.stat('task.md')).mtime);
    await expect(applyTagChange(storage, index, edits)).rejects.toBeInstanceOf(StaleError);
    expect(await storage.read('task.md')).toBe(files['task.md'] + 'later\n');
  });

  it('renaming to a tag that is already on a note does not write it twice', async () => {
    const storage = new MemoryStorage({ 'a.md': '---\ntags: [x, y]\n---\n' });
    const index = new VaultIndex(storage);
    await index.scan();
    const [e] = await planTagChange(storage, index, { kind: 'rename', from: ['x'], to: 'y' });
    expect(e?.after).toBe('---\ntags: [y]\n---\n');
  });

  it('turning a spelling into the kept one (the tag is the same) is a change where the text differs and none where it does not', async () => {
    const { storage, index } = await setup();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['launch'], to: 'launch' });
    expect(edits.map((e) => e.path)).toEqual(['one.md']); // only the note that wrote it as Launch
    expect(edits[0]?.after).toBe('---\ntitle: One\ntags: [launch]\n---\nbody #launch\n');
  });
});

describe('lookAlikes', () => {
  it('groups tags that differ only in separators or a plural s, the most used first', () => {
    const rows = [
      { tag: 'launch-plan', count: 5 },
      { tag: 'launch_plan', count: 2 },
      { tag: 'launchplans', count: 1 },
      { tag: 'task', count: 3 },
      { tag: 'tasks', count: 4 },
      { tag: 'alone', count: 9 },
      { tag: 'gas', count: 1 },
      { tag: 'ga', count: 1 },
    ];
    expect(lookAlikes(rows).map((g) => g.map((r) => r.tag))).toEqual([
      ['launch-plan', 'launch_plan', 'launchplans'],
      ['tasks', 'task'],
    ]);
    expect(likeness('Launch-Plan'.toLowerCase())).toBe('launchplan');
  });
});

describe('renaming the tags under a tag', () => {
  const files = {
    'a.md': '---\ntitle: A\ntags: [work, work/q1, Work/Q1/plan]\n---\nbody #work/q1 and #worker and #work\n',
    'b.md': 'text #work/q2 #other/work\n',
    'c.md': '#unrelated\n',
  };
  const setup = async () => {
    const storage = new MemoryStorage({ ...files });
    const index = new VaultIndex(storage);
    await index.scan();
    return { storage, index };
  };

  it('nestedTags lists the tags under the ones named, not the ones named, and not look-alike prefixes', async () => {
    const { index } = await setup();
    expect(nestedTags(index, ['work'])).toEqual(['work/q1', 'work/q1/plan', 'work/q2']);
    expect(nestedTags(index, ['#Work/'.replace('/', '')])).toEqual(['work/q1', 'work/q1/plan', 'work/q2']);
    expect(nestedTags(index, ['work/q1'])).toEqual(['work/q1/plan']);
    expect(nestedTags(index, ['nothing'])).toEqual([]);
  });

  it('without the option only the named tag changes', async () => {
    const { storage, index } = await setup();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['work'], to: 'job' });
    expect(edits.find((e) => e.path === 'a.md')!.after).toBe('---\ntitle: A\ntags: [job, work/q1, Work/Q1/plan]\n---\nbody #work/q1 and #worker and #job\n');
    expect(edits.some((e) => e.path === 'b.md')).toBe(false);
  });

  it('with the option every tag under it keeps the rest of its name, in the front matter and the text', async () => {
    const { storage, index } = await setup();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['work'], to: 'job', nested: true });
    expect(edits.find((e) => e.path === 'a.md')!.after).toBe('---\ntitle: A\ntags: [job, job/q1, job/q1/plan]\n---\nbody #job/q1 and #worker and #job\n');
    expect(edits.find((e) => e.path === 'b.md')!.after).toBe('text #job/q2 #other/work\n');
    expect(edits.some((e) => e.path === 'c.md')).toBe(false);
  });

  it('applies, leaves other notes byte-identical, and Undo restores every byte', async () => {
    const { storage, index } = await setup();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['work'], to: 'job', nested: true });
    await applyTagChange(storage, index, edits);
    expect(await storage.read('b.md')).toBe('text #job/q2 #other/work\n');
    expect(await storage.read('c.md')).toBe(files['c.md']);
    expect(
      tagRows(index)
        .map((r) => r.tag)
        .sort(),
    ).toEqual(['job', 'job/q1', 'job/q1/plan', 'job/q2', 'other/work', 'unrelated', 'worker']);
    await applyTagChange(storage, index, edits, 'back');
    expect(await storage.read('a.md')).toBe(files['a.md']);
    expect(await storage.read('b.md')).toBe(files['b.md']);
  });

  it('merging two tags with nesting maps each one’s children onto the new name', async () => {
    const storage = new MemoryStorage({ 'x.md': '#a/one #b/two #a\n' });
    const index = new VaultIndex(storage);
    await index.scan();
    const edits = await planTagChange(storage, index, { kind: 'rename', from: ['a', 'b'], to: 'c', nested: true });
    expect(edits[0]!.after).toBe('#c/one #c/two #c\n');
  });
});
