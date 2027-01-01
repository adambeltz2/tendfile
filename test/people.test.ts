import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { addPersonAlias, undoPersonAlias } from '../src/people-rename';
import {
  aliasSuggestions,
  buildPeople,
  filterPeople,
  groupPeople,
  humanName,
  mentionLine,
  personPage,
  previewTasks,
  slugName,
  taskSpellings,
} from '../src/people';

const TODAY = '2026-11-21';
const FILES: Record<string, string> = {
  'people/dana.md': '---\ntitle: Dana Ortiz\ntype: person\naliases: [Dana O, dana-ortiz]\ncompany: Northfield\n---\nBrand lead.\n',
  'a.md': '- [ ] Send logos @dana due:2026-11-19\n- [x] Old thing @Dana\n- [ ] Review copy @dana-ortiz #waiting\n- [ ] Call @sam due:2026-11-25\n',
  'tasks/T.md': '---\ntitle: Task note\nstatus: waiting\ntype: task\npeople: [Dana O]\ncreated: 2026-11-10\n---\n',
  'meetings/Kickoff.md': '---\ntitle: Kickoff\ndate: 2026-11-17\nattendees: [dana, pat]\n---\nSam joined? @sam\n',
  'notes/Idea.md': 'Ask @dana about the launch. Email me@example.com',
  'people/lonely.md': '---\ntitle: Lonely Person\ntype: person\n---\n',
};
async function setup() {
  const index = new VaultIndex(new MemoryStorage(FILES));
  await index.scan();
  return buildPeople(index, TODAY);
}

describe('people', () => {
  it('slugs names the way @mentions are written', () => {
    expect(slugName('@Dana Ortiz')).toBe('dana-ortiz');
    expect(slugName(' Ünï  Name ')).toBe('ünï-name');
  });

  it('joins spellings of a name through the person note, and lists everyone with counts', async () => {
    const p = await setup();
    const by = (k: string) => p.people.find((x) => x.key === k)!;
    expect(p.people.map((x) => x.key).sort()).toEqual(['dana', 'lonely', 'pat', 'sam']);
    expect(by('dana')).toMatchObject({ name: 'Dana Ortiz', open: 3, waiting: 2, overdue: 1 });
    expect(by('dana').note?.path).toBe('people/dana.md');
    expect(by('sam')).toMatchObject({ name: 'Sam', open: 1, overdue: 0, waiting: 0 });
    expect(by('pat')).toMatchObject({ open: 0, notes: 1 });
    expect(by('lonely')).toMatchObject({ open: 0, notes: 0 });
    expect(by('dana').notes).toBe(3); // the meeting, the idea and the note with her tasks; not her own note, not email addresses
    expect(p.people.map((x) => x.key)).not.toContain('example-com');
  });

  it('a person page has open tasks, what you wait on, meetings, notes and how long since they appeared', async () => {
    const p = await setup();
    const page = personPage(p, 'dana', TODAY)!;
    expect(page.open.map((t) => t.item.title)).toEqual(['Send logos']);
    expect(page.waiting.map((t) => t.item.title).sort()).toEqual(['Review copy', 'Task note']);
    expect(page.done).toBe(1);
    expect(page.meetings.map((n) => n.title)).toEqual(['Kickoff']);
    expect(page.notes.map((n) => n.title)).toEqual(['Idea', 'a']);
    expect(page.quietDays).toBeGreaterThanOrEqual(0);
    expect(personPage(p, 'nobody', TODAY)).toBeUndefined();
  });
});

describe('person notes without a type', () => {
  it('does not count a note in a people/ folder as a person: only type: person does', async () => {
    const { VaultIndex } = await import('../src/index');
    const { MemoryStorage } = await import('../src/memory-storage');
    const index = new VaultIndex(
      new MemoryStorage({
        'people/Ken Moore.md': '---\ntitle: Ken Moore\ntags: [people]\n---\nRuns data.\n',
        'journal/1x1.md': '---\ntitle: 1x1\npeople: [ken-moore]\n---\nTalked.\n',
        'crm/Dana.md': '---\ntitle: Dana\ntype: person\n---\n',
        'ideas/Topic.md': '---\ntitle: Topic\ntags: [people]\n---\nA note about people in general.\n',
      }),
    );
    await index.scan();
    const people = buildPeople(index, '2026-11-23');
    // Dana says she is a person. Ken sits in people/ but his file does not say so; he is still listed because a note names him.
    expect(people.people.map((p) => p.name).sort()).toEqual(['Dana', 'Ken Moore']);
    const ken = people.people.find((p) => p.key === 'ken-moore')!;
    expect(ken.note).toBeUndefined(); // no person page: his file in people/ is an untended note
    expect(ken.notes).toBe(1); // the 1x1 that names them
  });
});

describe('one person however the name was written', () => {
  it('joins a person note, a people: value with spaces and capitals, and an @mention with hyphens', async () => {
    const index = new VaultIndex(
      new MemoryStorage({
        'people/eric-zinn.md': '---\ntitle: Eric Zinn\ntype: person\n---\n',
        'notes/a.md': '---\ntitle: A\npeople: [Eric Zinn]\n---\n',
        'b.md': '- [ ] Call @eric-zinn due:2026-11-25\n- [ ] Send notes @Eric-Zinn\n',
      }),
    );
    await index.scan();
    const p = buildPeople(index, TODAY);
    expect(p.people.map((x) => [x.key, x.name, x.open])).toEqual([['eric-zinn', 'Eric Zinn', 2]]);
    expect(p.resolve('Eric Zinn')).toBe('eric-zinn');
  });
});

describe('journal entries are not meetings', () => {
  it('lists a journal that names someone under Journal, and keeps meetings to meetings', async () => {
    const index = new VaultIndex(
      new MemoryStorage({
        'people/dana.md': '---\ntitle: Dana Ortiz\ntype: person\n---\n',
        'journal/2026-11-25.md': '---\ntitle: 2026-11-25\ntype: journal\ndate: 2026-11-25\n---\nTalked to @dana.\n',
        'journal/2026-11-24.md': '---\ntype: journal\n---\nNotes: @dana was away.\n',
        'meetings/Kickoff.md': '---\ntitle: Kickoff\ntype: meeting\ndate: 2026-11-17\nattendees: [dana]\n---\n',
      }),
    );
    await index.scan();
    const p = buildPeople(index, TODAY);
    const page = personPage(p, 'dana', TODAY)!;
    expect(page.meetings.map((n) => n.title)).toEqual(['Kickoff']);
    expect(page.journals.map((n) => n.path)).toEqual(['journal/2026-11-25.md', 'journal/2026-11-24.md']);
    expect(page.notes).toEqual([]);
  });
});

describe('mentionLine: the line that names a person', () => {
  it('finds the field line in frontmatter, then the first @name in the text, and skips code', async () => {
    const index = new VaultIndex(new MemoryStorage(FILES));
    await index.scan();
    const people = buildPeople(index, TODAY);
    const is = (name: string): boolean => people.resolve(name) === 'dana';
    // a people/attendees field names her on its own line
    const kick = index.notes.get('meetings/Kickoff.md')!;
    expect(mentionLine(kick, (n) => people.resolve(n) === 'pat')).toEqual({ line: 4, context: 'attendees: [dana, pat]' });
    // an @name in the text, with that line as context, one-based
    expect(mentionLine(index.notes.get('a.md')!, is)).toEqual({ line: 1, context: '- [ ] Send logos @dana due:2026-11-19' });
    expect(mentionLine(index.notes.get('notes/Idea.md')!, is).line).toBe(1);
    // the first line only; an alias counts
    expect(mentionLine(index.notes.get('tasks/T.md')!, is)).toEqual({ line: 5, context: 'people: [Dana O]' });
  });

  it('does not take an @handle inside a code block', () => {
    const index = new VaultIndex(new MemoryStorage({ 'c.md': 'Intro\n```\n@dana in code\n```\nReal @dana here\n' }));
    return index.scan().then(() => {
      const n = index.notes.get('c.md')!;
      expect(mentionLine(n, (name) => slugName(name) === 'dana')).toEqual({ line: 5, context: 'Real @dana here' });
    });
  });

  it('gives line 1 and no context for a note that does not name them', async () => {
    const index = new VaultIndex(new MemoryStorage({ 'c.md': 'Nothing here\n' }));
    await index.scan();
    expect(mentionLine(index.notes.get('c.md')!, () => true)).toEqual({ line: 1, context: '' });
  });
});

describe('the People layout: names, groups, filters and card tasks', () => {
  const G: Record<string, string> = {
    'people/dana.md': '---\ntitle: Dana Ortiz\ntype: person\naliases: [dana-o]\n---\n',
    'a.md': [
      '- [ ] Late one @adam-beltz due:2026-11-01',
      '- [ ] Later late @adam-beltz due:2026-11-10',
      '- [ ] Nothing late @busy due:2026-12-01',
      '- [ ] Waiting for @pat #waiting',
      '- [ ] Dana task @dana-o due:2026-11-20',
      '- [ ] Dana soon @dana due:2026-11-30',
      '- [ ] Dana no date @dana',
      '- [x] Done @idle',
      'Met @idle and @newbie',
    ].join('\n'),
  };
  async function build() {
    // Notes were last touched on the day itself, so nobody counts as quiet unless a test makes it so.
    const index = new VaultIndex(new MemoryStorage(G, { clockStart: Date.parse('2026-11-21T12:00:00Z') }));
    await index.scan();
    return buildPeople(index, TODAY);
  }

  it('shows a name written in a note as a name, and leaves real names alone', async () => {
    expect(humanName('adam-beltz')).toBe('Adam Beltz');
    expect(humanName('@sam')).toBe('Sam');
    expect(humanName('ken_moore')).toBe('Ken Moore');
    expect(humanName('Dana O')).toBe('Dana O');
    expect(humanName('McDonald')).toBe('McDonald');
    const p = await build();
    expect(p.people.find((x) => x.key === 'adam-beltz')?.name).toBe('Adam Beltz');
    expect(p.people.find((x) => x.key === 'dana')?.name).toBe('Dana Ortiz'); // a person note keeps its title
  });

  it('groups by what needs doing, most overdue first, and leaves out the one you set aside', async () => {
    const g = groupPeople((await build()).people, TODAY);
    expect(g.attention.map((x) => x.key)).toEqual(['adam-beltz', 'dana', 'pat']); // 2 overdue, 1 overdue, then waiting only
    expect(g.active.map((x) => x.key)).toEqual(['busy']); // open, nothing late or waiting
    expect(g.rest.map((x) => x.key).sort()).toEqual(['idle', 'newbie']);
    expect(groupPeople((await build()).people, TODAY, 'adam-beltz').attention.map((x) => x.key)).toEqual(['dana', 'pat']);
  });

  it('puts someone with open work into attention once nobody has mentioned them for three weeks', async () => {
    const g = groupPeople((await build()).people, '2028-01-01');
    expect(g.active).toEqual([]);
    expect(g.attention.map((x) => x.key)).toContain('busy');
    expect(g.rest.map((x) => x.key).sort()).toEqual(['idle', 'newbie']); // nothing open: never urgent however quiet
  });

  it('filters by chip and by any part of a name', async () => {
    const { people } = await build();
    expect(
      filterPeople(people, 'open', '')
        .map((x) => x.key)
        .sort(),
    ).toEqual(['adam-beltz', 'busy', 'dana', 'pat']);
    expect(filterPeople(people, 'waiting', '').map((x) => x.key)).toEqual(['pat']);
    expect(filterPeople(people, 'noprofile', '').every((x) => !x.note)).toBe(true);
    expect(filterPeople(people, 'noprofile', '').map((x) => x.key)).not.toContain('dana');
    expect(filterPeople(people, 'all', 'ORTI').map((x) => x.key)).toEqual(['dana']);
    expect(filterPeople(people, 'all', 'beltz').map((x) => x.key)).toEqual(['adam-beltz']);
    expect(filterPeople(people, 'open', 'zzz')).toEqual([]);
  });

  it('lists the late tasks first, then by due date with no date last, and says how many are left', async () => {
    const p = await build();
    const r = previewTasks(p, 'dana', TODAY, 2);
    expect(r.tasks.map((t) => t.item.title)).toEqual(['Dana task', 'Dana soon']);
    expect(r.more).toBe(1);
    expect(previewTasks(p, 'dana', TODAY, 5).more).toBe(0);
    expect(previewTasks(p, 'nobody', TODAY).tasks).toEqual([]);
  });

  it('finds every spelling their tasks use, so a Tasks filter finds them all', async () => {
    expect((await build()).people.length).toBeGreaterThan(0);
    expect(taskSpellings(await build(), 'dana').sort()).toEqual(['dana', 'dana-o']);
    expect(taskSpellings(await build(), 'adam-beltz')).toEqual(['adam-beltz']);
  });
});

describe('aliasSuggestions and addPersonAlias', () => {
  const files = {
    'people/ken-moore.md': '---\ntitle: Ken Moore\ntype: person\n---\nBio\n',
    'people/ada-lee.md': '---\ntitle: Ada Lee\ntype: person\naliases: [al]\n---\n',
    'people/sam-lee.md': '---\ntitle: Sam Lee\ntype: person\n---\n',
    'a.md': '- [ ] Call @ken\n- [ ] Ping @lee\n- [ ] Ask @moore\n- [ ] Hi @ada-l and @zed and @al\n',
  };
  const build = async () => {
    const storage = new MemoryStorage({ ...files });
    const index = new VaultIndex(storage);
    await index.scan();
    return { storage, index, p: buildPeople(index, TODAY) };
  };

  it('suggests the one person note a short name is the first or last word of, and nothing when it could be two', async () => {
    const { p } = await build();
    const s = aliasSuggestions(p);
    expect(s.get('ken')?.into.path).toBe('people/ken-moore.md');
    expect(s.get('moore')?.into.path).toBe('people/ken-moore.md');
    expect(s.has('lee')).toBe(false); // Ada Lee and Sam Lee: not guessed at
    expect(s.has('zed')).toBe(false);
    expect(s.has('ada-l')).toBe(false); // longer names are not suggested
    expect(s.has('al')).toBe(false); // already an alias, so already joined
  });

  it('adds the alias to the person note only, with the one line before and after, and Undo restores every byte', async () => {
    const { storage, index, p } = await build();
    const s = aliasSuggestions(p).get('ken')!;
    const other = await storage.read('a.md');
    const w = await addPersonAlias(storage, index, s.into.path, s.alias);
    expect(await storage.read('people/ken-moore.md')).toBe('---\ntitle: Ken Moore\ntype: person\naliases: [ken]\n---\nBio\n');
    expect(w.result).toMatchObject({ path: 'people/ken-moore.md', written: true, after: 'aliases: [ken]' });
    expect(await storage.read('a.md')).toBe(other);
    // The two are one person now.
    const after = buildPeople(index, TODAY);
    expect(after.people.some((x) => x.key === 'ken')).toBe(false);
    expect(after.people.find((x) => x.key === 'ken-moore')!.open).toBe(1);
    await undoPersonAlias(storage, index, s.into.path, w);
    expect(await storage.read('people/ken-moore.md')).toBe(files['people/ken-moore.md']);
  });

  it('does not undo over a note that changed since', async () => {
    const { storage, index, p } = await build();
    const s = aliasSuggestions(p).get('ken')!;
    const w = await addPersonAlias(storage, index, s.into.path, s.alias);
    await storage.write('people/ken-moore.md', `${w.after}more\n`, (await storage.stat('people/ken-moore.md')).mtime);
    await expect(undoPersonAlias(storage, index, s.into.path, w)).rejects.toThrow();
    expect(await storage.read('people/ken-moore.md')).toBe(`${w.after}more\n`);
  });
});
