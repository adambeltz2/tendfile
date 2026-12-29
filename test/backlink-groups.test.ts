import { describe, expect, it } from 'vitest';
import { groupBacklinks } from '../src/backlink-groups';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

const FILES: Record<string, string> = {
  'Target.md': '---\ntitle: Target\ntype: note\n---\nx\n',
  'plain.md': '---\ntitle: Plain\ntype: note\n---\n[[Target]]\n',
  'untended.md': '[[Target]]\n',
  'meet/one.md': '---\ntitle: One\ntype: meeting\ndate: 2026-12-01\n---\n[[Target]]\n',
  'meet/two.md': '---\ntitle: Two\ntype: meeting\ndate: 2026-12-02\n---\n[[Target]]\n',
  'tasks/Do it.md': '---\ntitle: Do it\ntype: task\nstatus: todo\n---\nSee [[Target]]\n',
  'j/2026-12-01.md': '---\ntitle: 2026-12-01\ntype: journal\ndate: 2026-12-01\n---\n[[Target]]\n',
  'topics/Big.md': '---\ntitle: Big\ntype: topic\n---\n[[Target]]\n',
  'projects/Alpha/index.md': '---\ntitle: Alpha\ntype: project\nactive: true\n---\n[[Target]]\n',
  'people/Sam.md': '---\ntitle: Sam\ntype: person\n---\n[[Target]]\n',
};

async function setup(files: Record<string, string>) {
  const index = new VaultIndex(new MemoryStorage(files));
  await index.scan();
  return index;
}

describe('backlinks grouped by what the linking note is', () => {
  it('groups by type in a fixed order, untended last, each group keeping its order, whatever folder the notes are in', async () => {
    const index = await setup(FILES);
    const back = index.backlinks('Target.md');
    const g = groupBacklinks(index, back);
    expect(g.map((x) => [x.label, x.items.map((b) => b.from)])).toEqual([
      ['Meetings', ['meet/one.md', 'meet/two.md']],
      ['Journal', ['j/2026-12-01.md']],
      ['Tasks', ['tasks/Do it.md']],
      ['Projects', ['projects/Alpha/index.md']],
      ['Topics', ['topics/Big.md']],
      ['People', ['people/Sam.md']],
      ['Notes', ['plain.md']],
      ['Untended', ['untended.md']],
    ]);
  });
  it('moving a note to another folder does not change its group', async () => {
    const moved = { ...FILES };
    moved['archive/deep/one.md'] = moved['meet/one.md'] as string;
    delete moved['meet/one.md'];
    const index = await setup(moved);
    const g = groupBacklinks(index, index.backlinks('Target.md'));
    expect(
      g
        .find((x) => x.label === 'Meetings')
        ?.items.map((b) => b.from)
        .sort(),
    ).toEqual(['archive/deep/one.md', 'meet/two.md']);
  });
  it('leaves out groups with nothing in them, and gives nothing for no links', async () => {
    const index = await setup({ 'Target.md': 'x\n', 'a.md': '---\ntype: note\n---\n[[Target]]\n' });
    expect(groupBacklinks(index, index.backlinks('Target.md')).map((x) => x.label)).toEqual(['Notes']);
    expect(groupBacklinks(index, [])).toEqual([]);
  });
});
