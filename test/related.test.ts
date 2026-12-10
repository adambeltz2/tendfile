import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { seriesMeetings } from '../src/meetings';
import { notesNaming } from '../src/people';
import { graphAround, hubs, layoutRadial, linksOf, relatedByPlace, relatedByTags, relatedByText, relatedNotLinked, unlinkedMentions } from '../src/related';

async function setup(files: Record<string, string>) {
  const index = new VaultIndex(new MemoryStorage(files));
  await index.scan();
  return index;
}

const VAULT = {
  'projects/site/index.md': '---\ntitle: Website relaunch\ntype: project\ntags: [launch]\n---\nSee [[kickoff]] and [[pricing-research]].\n',
  'projects/site/kickoff.md':
    '---\ntitle: Kickoff call\ntags: [launch, meeting]\nproject: site\n---\nDana agreed the pricing page copy and the launch date.\nBack to [[Website relaunch]].\n',
  'projects/site/pricing-research.md':
    '---\ntitle: Pricing research\ntags: [launch, pricing]\nproject: site\n---\nCompetitor pricing tiers and per seat pricing for the pricing page.\n',
  'reference/pricing-psychology.md':
    '---\ntags: [pricing, reading]\n---\n# Pricing psychology\nAnchoring and decoy pricing make tiers look sensible on a pricing page.\n',
  'people/dana.md': '---\ntitle: Dana Ortiz\naliases: [Dana]\n---\nBrand lead at Northfield.\n',
  'journal/day.md': 'Spoke with Dana Ortiz about the Website relaunch today.\n```\nDana Ortiz in code is ignored\n```\n',
  'misc/cooking.md': '---\ntags: [food]\n---\nA recipe for tomato soup with basil.\n',
};

describe('linksOf', () => {
  it('gives links out and in with the line they are on, plus broken links', async () => {
    const index = await setup({ ...VAULT, 'projects/site/broken.md': 'See [[nope]] and [[kickoff]].' });
    const l = linksOf(index, 'projects/site/kickoff.md');
    expect(l.out).toEqual([{ path: 'projects/site/index.md', title: 'Website relaunch', line: 7, context: 'Back to [[Website relaunch]].' }]);
    expect(l.in.map((r) => r.path).sort()).toEqual(['projects/site/broken.md', 'projects/site/index.md']);
    expect(linksOf(index, 'projects/site/broken.md').broken).toEqual([{ target: 'nope', line: 1, context: 'See [[nope]] and [[kickoff]].' }]);
  });
});

describe('relatedByTags', () => {
  it('ranks notes sharing rarer tags higher and explains why', async () => {
    const index = await setup(VAULT);
    const r = relatedByTags(index, 'projects/site/pricing-research.md');
    // The rarer shared tag ranks first; notes tied on score are ordered by title.
    expect(r.map((x) => x.path)).toEqual(['reference/pricing-psychology.md', 'projects/site/kickoff.md', 'projects/site/index.md']);
    expect(r[0]!.why).toEqual(['#pricing']);
    expect(r.some((x) => x.path === 'misc/cooking.md')).toBe(false);
  });
});

describe('relatedByPlace', () => {
  it('finds notes of the same project, and never goes by the folder', async () => {
    const index = await setup({ ...VAULT, 'projects/site/loose.md': 'Sits in the folder but names no project.\n' });
    const r = relatedByPlace(index, 'projects/site/kickoff.md');
    expect(r.find((x) => x.path === 'projects/site/pricing-research.md')!.why).toEqual(['project: site']);
    expect(r.find((x) => x.path === 'projects/site/loose.md')).toBeUndefined();
  });
});

describe('relatedByText', () => {
  it('finds notes with similar words, shows which, and leaves unrelated notes out', async () => {
    const index = await setup(VAULT);
    const r = relatedByText(index, 'projects/site/pricing-research.md');
    // The project index mentions "pricing-research" itself, so it is the closest. The screen hides notes already linked.
    expect(r.map((x) => x.path)).toEqual(['projects/site/index.md', 'reference/pricing-psychology.md', 'projects/site/kickoff.md']);
    expect(r[1]!.why).toContain('pricing');
    expect(r.some((x) => x.path === 'misc/cooking.md')).toBe(false);
  });

  it('follows edits: the cache is rebuilt when the index changes', async () => {
    const store = new MemoryStorage(VAULT);
    const index = new VaultIndex(store);
    await index.scan();
    expect(relatedByText(index, 'misc/cooking.md')).toEqual([]);
    store.external('projects/site/kickoff.md', 'Tomato soup with basil and a recipe for stock.');
    await index.scan();
    expect(relatedByText(index, 'misc/cooking.md')[0]?.path).toBe('projects/site/kickoff.md');
  });
});

describe('unlinkedMentions', () => {
  it('finds notes that mention this one by name without linking, ignoring code and existing links', async () => {
    const index = await setup(VAULT);
    const m = unlinkedMentions(index, 'people/dana.md');
    expect(m.inbound.map((x) => [x.path, x.line, x.term])).toEqual([
      ['journal/day.md', 1, 'Dana Ortiz'],
      ['projects/site/kickoff.md', 6, 'Dana'],
    ]);
  });

  it('finds notes this one mentions without linking to them', async () => {
    const index = await setup(VAULT);
    const m = unlinkedMentions(index, 'journal/day.md');
    expect(m.outbound.map((x) => [x.path, x.term])).toEqual([
      ['people/dana.md', 'Dana Ortiz'],
      ['projects/site/index.md', 'Website relaunch'],
    ]);
    expect(m.outbound[0]!.line).toBe(1);
  });

  it('does not offer a note that is already linked, and ignores short names', async () => {
    const index = await setup({ 'a.md': 'Talk to Bob about [[carol-notes]] and carol notes.', 'bob.md': '', 'carol-notes.md': 'x', 'abc.md': '' });
    expect(unlinkedMentions(index, 'a.md').outbound.map((x) => x.path)).toEqual([]);
  });
});

describe('hubs and graph', () => {
  it('orders notes by how connected they are', async () => {
    const index = await setup(VAULT);
    expect(hubs(index)[0]).toMatchObject({ path: 'projects/site/index.md', degree: 2 });
  });

  it('builds a neighbourhood with solid link edges and dashed related ones, within limits', async () => {
    const index = await setup(VAULT);
    const g = graphAround(index, 'projects/site/kickoff.md', { depth: 2, related: 2 });
    expect(g.nodes[0]).toMatchObject({ path: 'projects/site/kickoff.md', kind: 'focus', depth: 0 });
    const linked = g.nodes
      .filter((n) => n.kind === 'link')
      .map((n) => n.path)
      .sort();
    expect(linked).toEqual(['projects/site/index.md', 'projects/site/pricing-research.md']);
    expect(g.edges.filter((e) => e.kind === 'link').length).toBeGreaterThanOrEqual(3);
    const related = g.nodes.filter((n) => n.kind === 'related');
    expect(related.length).toBeLessThanOrEqual(2);
    expect(g.edges.filter((e) => e.kind === 'related').every((e) => e.from === 'projects/site/kickoff.md')).toBe(true);
    expect(graphAround(index, 'projects/site/kickoff.md', { maxNodes: 1, related: 0 }).nodes).toHaveLength(2);
  });

  it('lays nodes out deterministically with no two on the same spot', async () => {
    const index = await setup(VAULT);
    const g = graphAround(index, 'projects/site/index.md', { depth: 2, related: 3 });
    const a = layoutRadial(g);
    const b = layoutRadial(g);
    expect(a).toEqual(b);
    expect(a.find((n) => n.kind === 'focus')).toMatchObject({ x: 0, y: 0 });
    const spots = new Set(a.map((n) => `${Math.round(n.x)},${Math.round(n.y)}`));
    expect(spots.size).toBe(a.length);
  });

  it('handles a note with nothing around it', async () => {
    const index = await setup({ 'lonely.md': 'Nothing here.' });
    expect(graphAround(index, 'lonely.md').nodes).toHaveLength(1);
    expect(layoutRadial(graphAround(index, 'lonely.md'))).toHaveLength(1);
    expect(graphAround(index, 'missing.md')).toEqual({ nodes: [], edges: [] });
  });
});

describe('relatedNotLinked', () => {
  it('merges the signals, explains each, and leaves out notes already linked either way', async () => {
    const index = await setup(VAULT);
    const r = relatedNotLinked(index, 'projects/site/pricing-research.md');
    const paths = r.map((x) => x.path);
    expect(paths).toContain('reference/pricing-psychology.md');
    // index.md links to it and kickoff.md is linked from index, but only index is directly connected here.
    expect(paths).not.toContain('projects/site/index.md');
    expect(paths).not.toContain('misc/cooking.md');
    const psych = r.find((x) => x.path === 'reference/pricing-psychology.md')!;
    expect(psych.why).toContain('#pricing');
    expect(psych.why.some((w) => w === 'pricing')).toBe(true); // a shared word, too
    const kick = r.find((x) => x.path === 'projects/site/kickoff.md')!;
    expect(kick.why).toEqual(expect.arrayContaining(['#launch', 'project: site']));
  });
});

describe('notes that name a person', () => {
  const PEOPLE = {
    'people/Ken Moore.md': '---\ntitle: Ken Moore\ntype: person\naliases: [Ken, KM]\n---\nVP of sales.\n',
    'meetings/2026-12-03 sync.md': '---\ntitle: Sync\ntype: meeting\ndate: 2026-12-03\nattendees: [Ken, Adam]\n---\nNotes.\n',
    'meetings/2026-11-23 1x1.md': '---\ntitle: One to one\ndate: 2026-11-23\npeople: [Ken Moore]\n---\nTalked.\n',
    'projects/site/plan.md': '# Plan\nIntro line.\n- [ ] Send the deck @ken due:2026-12-20\n```\n@ken in code is not a person\n```\n',
    'tasks/Call KM.md': '---\ntitle: Call KM\nstatus: todo\ntype: task\npeople: [KM]\n---\n',
    'misc/other.md': '---\ntitle: Other\npeople: [Alex]\n---\nNothing about him. Kenneth is a different word.\n',
  };

  it('lists every note that names them, whatever the spelling, newest first, with the line that does', async () => {
    const index = await setup(PEOPLE);
    const named = notesNaming(index, 'people/Ken Moore.md');
    expect(named.map((n) => n.path).sort()).toEqual(['meetings/2026-11-23 1x1.md', 'meetings/2026-12-03 sync.md', 'projects/site/plan.md', 'tasks/Call KM.md']);
    const byPath = new Map(named.map((n) => [n.path, n]));
    expect(byPath.get('meetings/2026-12-03 sync.md')).toMatchObject({ line: 5, context: 'attendees: [Ken, Adam]', when: '2026-12-03' });
    expect(byPath.get('projects/site/plan.md')).toMatchObject({ line: 3, context: '- [ ] Send the deck @ken due:2026-12-20' });
    expect(named.findIndex((n) => n.path === 'meetings/2026-12-03 sync.md')).toBeLessThan(named.findIndex((n) => n.path === 'meetings/2026-11-23 1x1.md'));
  });

  it('is empty for a note that is not a person', async () => {
    const index = await setup(PEOPLE);
    expect(notesNaming(index, 'projects/site/plan.md')).toEqual([]);
    expect(notesNaming(index, 'missing.md')).toEqual([]);
  });

  it('draws the newest of them in the graph as their own kind of neighbour, up to a limit, and not again as related', async () => {
    const index = await setup(PEOPLE);
    const g = graphAround(index, 'people/Ken Moore.md', { related: 0, tagged: 2 });
    const tagged = g.nodes.filter((n) => n.kind === 'tagged');
    expect(tagged).toHaveLength(2);
    expect(g.edges.filter((e) => e.kind === 'tagged').every((e) => e.from === 'people/Ken Moore.md')).toBe(true);
    const all = graphAround(index, 'people/Ken Moore.md', { related: 0 });
    expect(all.nodes.filter((n) => n.kind === 'tagged')).toHaveLength(4);
    const rel = relatedNotLinked(index, 'people/Ken Moore.md', 20).map((r) => r.path);
    for (const n of notesNaming(index, 'people/Ken Moore.md')) expect(rel).not.toContain(n.path);
  });

  it('keeps a note that links to them as a link, not twice', async () => {
    const index = await setup({ ...PEOPLE, 'meetings/linked.md': '---\npeople: [Ken]\n---\nSee [[Ken Moore]].\n' });
    const g = graphAround(index, 'people/Ken Moore.md', { related: 0 });
    expect(g.nodes.filter((n) => n.path === 'meetings/linked.md')).toHaveLength(1);
    expect(g.nodes.find((n) => n.path === 'meetings/linked.md')?.kind).toBe('link');
  });
});

describe('meetings in a series', () => {
  const day = (i: number): string => `2026-11-${String(i).padStart(2, '0')}`;
  const weekly = (i: number): [string, string] => [
    `meetings/${day(i)} Weekly.md`,
    `---\ntitle: Weekly ${i}\ntype: meeting\ndate: ${day(i)}\nseries: HJ weekly\n---\nAgenda ${i}.\n`,
  ];
  const FILES: Record<string, string> = {
    ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(weekly)),
    'meetings/2026-11-20 Staff.md': '---\ntitle: Staff\ntype: meeting\ndate: 2026-11-20\nseries: Staff\n---\nx\n',
    'notes/plain.md': '---\ntitle: Plain\n---\nx\n',
  };
  const ME = `meetings/${day(6)} Weekly.md`;

  it('lists the other meetings in the series, newest first, with the day and the first line written', async () => {
    const index = await setup(FILES);
    const s = seriesMeetings(index, ME)!;
    expect(s).toMatchObject({ series: 'HJ weekly', date: day(6) });
    expect(s.others).toHaveLength(11);
    expect(s.others.map((m) => m.title).slice(0, 3)).toEqual(['Weekly 12', 'Weekly 11', 'Weekly 10']);
    expect(s.others.find((m) => m.title === 'Weekly 3')).toMatchObject({ date: day(3), context: 'Agenda 3.' });
    expect(s.others.some((m) => m.title === 'Staff')).toBe(false);
  });

  it('treats meetings with the same title and no series: as one series, and is undefined for other notes', async () => {
    const index = await setup({
      'm/a.md': '---\ntitle: Standup\ntype: meeting\ndate: 2026-11-01\n---\nx\n',
      'm/b.md': '---\ntitle: standup\ntype: meeting\ndate: 2026-11-02\n---\nx\n',
      'm/c.md': '---\ntitle: Retro\ntype: meeting\ndate: 2026-11-03\n---\nx\n',
    });
    expect(seriesMeetings(index, 'm/a.md')?.others.map((m) => m.path)).toEqual(['m/b.md']);
    expect(seriesMeetings(index, 'm/zzz.md')).toBeUndefined();
    const plain = await setup(FILES);
    expect(seriesMeetings(plain, 'notes/plain.md')).toBeUndefined();
  });

  it('draws the meetings nearest in time as neighbours, up to a limit', async () => {
    const index = await setup(FILES);
    const g = graphAround(index, ME, { related: 0, series: 4 });
    const near = g.nodes
      .filter((n) => n.kind === 'series')
      .map((n) => n.title)
      .sort();
    expect(near).toEqual(['Weekly 4', 'Weekly 5', 'Weekly 7', 'Weekly 8']);
    expect(g.edges.filter((e) => e.kind === 'series').every((e) => e.from === ME)).toBe(true);
  });

  it('does not offer the series again as related, or other series that only share the folder', async () => {
    const index = await setup(FILES);
    const rel = relatedNotLinked(index, ME, 30).map((r) => r.title);
    expect(rel.some((t) => t.startsWith('Weekly'))).toBe(false);
    expect(rel).not.toContain('Staff');
  });
});
