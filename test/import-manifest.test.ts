import { describe, expect, it } from 'vitest';
import { HideFolder, applyEntries, checkEntries, manifestTemplate, notesIn, parseManifest, taxonomyReport } from '../src/import-manifest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';

const VAULT: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Website\ntype: project\nactive: true\n---\n# Website\n',
  'people/dana.md': '---\ntitle: Dana\ntype: person\n---\n# Dana\n',
  'ref/pricing.md': '---\ntitle: Pricing\ntype: note\ntags: [pricing]\nproject: site\n---\nSee [the plan](../projects/site/index.md).\n',
  '_import/Logo ideas.md': '# Logo ideas\nSome thoughts #brand\n',
  '_import/Call Dana.md': '---\ntitle: Call Dana\n---\nCall her about the launch.\n',
  '_import/Old meeting.md': '---\ntype: meeting\n---\nNotes.\n',
  '_import/Linked.md': 'Linked from elsewhere.\n',
  'journal/today.md': '---\ntype: journal\n---\nSee [[Logo ideas]] and [Linked](../_import/Linked.md).\n',
};

async function setup(files: Record<string, string> = VAULT) {
  const store = new MemoryStorage(files);
  const index = new VaultIndex(store);
  await index.scan();
  const vocab = new VaultIndex(new HideFolder(store, '_import'));
  await vocab.scan();
  return { store, index, vocab };
}

describe('parseManifest', () => {
  it('reads rows, treats empty values as no decision and cleans tags, people and folders', () => {
    const rows = parseManifest(
      JSON.stringify([
        {
          path: 'a.md',
          type: 'Note',
          project: '',
          tags: ['#Brand', 'two words'],
          people: ['@dana', ''],
          folder: ' ref//deep/ ',
          confidence: 'high',
          reason: 'x',
          title: 'ignored',
        },
        { path: 'b.md', type: '', tags: [], people: [], folder: '', confidence: '' },
      ]),
    );
    expect(rows).toEqual([
      { path: 'a.md', type: 'note', tags: ['Brand', 'two-words'], people: ['dana'], folder: 'ref/deep', confidence: 'high', reason: 'x' },
      { path: 'b.md' },
    ]);
  });

  it('reports every problem at once', () => {
    let message = '';
    try {
      parseManifest(
        JSON.stringify([
          { path: '../x.md' },
          { path: 'a.md', type: 'Two Words' },
          { path: 'a.md' },
          { path: 'c.md', tags: 'brand', confidence: 'maybe' },
          { path: 'd.md', folder: '.hidden' },
        ]),
      );
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('has no usable path');
    expect(message).toContain('type "two words" must be one lower-case word');
    expect(message).toContain('a.md appears twice');
    expect(message).toContain('tags must be a list of text');
    expect(message).toContain('confidence must be high, medium or low');
    expect(message).toContain('hidden');
    expect(() => parseManifest('nope')).toThrow('not valid JSON');
    expect(() => parseManifest('{"a":1}')).toThrow('must be a list of rows');
  });
});

describe('what the vault used before the import', () => {
  it('leaves the staged notes out of the vocabulary, and lists the staged notes by folder', async () => {
    const { index, vocab } = await setup();
    expect(notesIn(index, '_import')).toEqual(['_import/Call Dana.md', '_import/Linked.md', '_import/Logo ideas.md', '_import/Old meeting.md']);
    const report = taxonomyReport(vocab);
    expect(report).toContain('- pricing (1)');
    expect(report).not.toContain('brand');
    expect(report).not.toContain('_import');
    expect(report).toContain('- dana');
    expect(manifestTemplate(index, ['_import/Logo ideas.md'])).toEqual([
      { path: '_import/Logo ideas.md', title: 'Logo ideas', type: '', project: '', tags: [], people: [], folder: '', confidence: '', reason: '' },
    ]);
  });
});

describe('checkEntries', () => {
  it('writes nothing, and says what would change, what is new and what is in the way', async () => {
    const { store, index, vocab } = await setup();
    const before = await store.read('_import/Logo ideas.md');
    const rows = await checkEntries(store, index, vocab, [
      { path: '_import/Logo ideas.md', type: 'note', project: 'site', tags: ['brand', 'pricing'], people: ['dana', 'ken'], folder: 'ref' },
      { path: '_import/Old meeting.md', type: 'topic', confidence: 'low', folder: 'ref' },
      { path: '_import/Missing.md', type: 'note' },
      { path: '_import/Call Dana.md', folder: 'ref/pricing-folder' },
    ]);
    expect(await store.read('_import/Logo ideas.md')).toBe(before);
    const [logo, meeting, missing] = rows;
    expect(logo?.problems).toEqual([]);
    expect(logo?.newTerms).toEqual([
      { kind: 'tag', name: 'brand' },
      { kind: 'person', name: 'ken' },
    ]);
    expect(logo?.edit?.lines).toBeGreaterThan(1);
    expect(logo?.move).toEqual({ to: 'ref/Logo ideas.md', links: 0 }); // a link by name keeps working
    expect(meeting?.warnings).toEqual(expect.arrayContaining(['already says type: meeting, which is kept', expect.stringContaining('low confidence')]));
    expect(missing?.problems[0]).toContain('not found');
  });

  it('refuses two rows moving to one place, and a name that is already taken', async () => {
    const { store, index, vocab } = await setup({ ...VAULT, 'ref/Linked.md': 'taken\n', '_import/sub/Linked.md': 'another\n' });
    const rows = await checkEntries(store, index, vocab, [
      { path: '_import/Linked.md', folder: 'ref' },
      { path: '_import/sub/Linked.md', folder: 'elsewhere' },
      { path: '_import/Call Dana.md', folder: 'elsewhere' },
    ]);
    expect(rows[0]?.problems).toEqual(['ref/Linked.md already exists.']);
    expect(rows[1]?.problems).toEqual([]);
    expect(rows[2]?.problems).toEqual([]);
  });
});

describe('applyEntries', () => {
  it('tends and moves a note: only the front matter changes, links to it are rewritten and nothing else is touched', async () => {
    const { store, index } = await setup();
    const untouched = await store.read('_import/Old meeting.md');
    const report = await applyEntries(store, index, [
      { path: '_import/Logo ideas.md', type: 'note', project: 'site', tags: ['brand'], people: ['dana'], folder: 'ref' },
      { path: '_import/Linked.md', folder: 'ref' },
    ]);
    expect(report.skipped).toEqual([]);
    expect(report.applied.map((a) => a.to)).toEqual(['ref/Logo ideas.md', 'ref/Linked.md']);
    expect(await store.read('ref/Logo ideas.md')).toBe(
      '---\ntype: note\nproject: site\ntags: [brand]\npeople: [dana]\n---\n# Logo ideas\nSome thoughts #brand\n',
    );
    expect((await store.list()).map((f) => f.path)).not.toContain('_import/Logo ideas.md');
    // A link by path follows the note; a link by name needs no change.
    expect(await store.read('journal/today.md')).toBe('---\ntype: journal\n---\nSee [[Logo ideas]] and [Linked](../ref/Linked.md).\n');
    expect(await store.read('_import/Old meeting.md')).toBe(untouched);
  });

  it('keeps a type the note already has, adds a status to a task, and keeps front matter order and line endings', async () => {
    const { store, index } = await setup({ ...VAULT, '_import/Crlf.md': '---\r\ntitle: Crlf\r\n---\r\nbody\r\n' });
    await applyEntries(store, index, [
      { path: '_import/Old meeting.md', type: 'topic', tags: ['x'] },
      { path: '_import/Call Dana.md', type: 'task' },
      { path: '_import/Crlf.md', tags: ['x'] },
    ]);
    expect(await store.read('_import/Old meeting.md')).toBe('---\ntype: meeting\ntags: [x]\n---\nNotes.\n');
    expect(await store.read('_import/Call Dana.md')).toBe('---\ntitle: Call Dana\ntype: task\nstatus: todo\n---\nCall her about the launch.\n');
    expect(await store.read('_import/Crlf.md')).toBe('---\r\ntitle: Crlf\r\ntags: [x]\r\n---\r\nbody\r\n');
    expect(index.tasks().map((t) => t.path)).toContain('_import/Call Dana.md');
  });

  it('skips low confidence unless asked, reports a taken name and a missing note, and does the rest', async () => {
    const { store, index } = await setup({ ...VAULT, 'ref/Linked.md': 'taken\n' });
    const rows = [
      { path: '_import/Logo ideas.md', type: 'note', confidence: 'low' as const },
      { path: '_import/Linked.md', folder: 'ref' },
      { path: '_import/Gone.md', type: 'note' },
      { path: '_import/Call Dana.md', type: 'note', folder: 'ref' },
    ];
    const report = await applyEntries(store, index, rows);
    expect(report.applied.map((a) => a.path)).toEqual(['_import/Call Dana.md']);
    expect(report.skipped).toEqual([
      { path: '_import/Logo ideas.md', reason: 'low confidence' },
      { path: '_import/Linked.md', reason: 'ref/Linked.md already exists.' },
      { path: '_import/Gone.md', reason: 'not found in the vault (already moved, or the path is wrong)' },
    ]);
    expect(await store.read('_import/Logo ideas.md')).toBe(VAULT['_import/Logo ideas.md']);
    const again = await applyEntries(store, index, rows, { includeLow: true });
    expect(again.applied.map((a) => a.path)).toEqual(['_import/Logo ideas.md']);
  });

  it('stops after the limit, and running the same rows again changes nothing more', async () => {
    const { store, index } = await setup();
    const rows = [
      { path: '_import/Logo ideas.md', type: 'note', folder: 'ref' },
      { path: '_import/Call Dana.md', type: 'note', folder: 'ref' },
    ];
    expect((await applyEntries(store, index, rows, { limit: 1 })).applied).toHaveLength(1);
    const rest = await applyEntries(store, index, rows);
    expect(rest.applied.map((a) => a.path)).toEqual(['_import/Call Dana.md']);
    expect(rest.skipped.map((s) => s.path)).toEqual(['_import/Logo ideas.md']);
  });
});
