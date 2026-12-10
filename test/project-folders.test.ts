import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { listProjects, projectDashboard, projectNotes, setProjectActive } from '../src/projects';

const proj = (title: string, extra = '', body = ''): string => `---\ntitle: ${title}\ntype: project\nactive: true\n${extra}---\n${body}`;
const FILES: Record<string, string> = {
  'projects/site/index.md': proj('Site', 'sortOrder: 1\n', '- [ ] Site task\n'),
  'projects/other/index.md': proj('Other', 'sortOrder: 2\n', '- [ ] Other task\n'),
  'meetings/Review.md': '---\ntitle: Review\nproject: site\n---\n- [ ] Review task\n',
};

async function setup(files = FILES) {
  const storage = new MemoryStorage(files);
  const index = new VaultIndex(storage);
  await index.scan();
  return { storage, index };
}

describe('listProjects is worked out once per change, and stays right after one', () => {
  it('hands out copies, so a caller cannot change what the next call sees', async () => {
    const { index } = await setup();
    const first = listProjects(index);
    first[0]!.title = 'Changed';
    first[0]!.openTasks = 99;
    expect(listProjects(index)[0]!.title).toBe('Site');
    expect(listProjects(index)[0]!.openTasks).not.toBe(99);
  });

  it('sees a new note that names a project, and a note that stops naming one', async () => {
    const { storage, index } = await setup();
    const open = (title: string): number => listProjects(index).find((p) => p.title === title)!.openTasks;
    const before = open('Other');
    storage.external('meetings/Sync.md', '---\ntitle: Sync\nproject: other\n---\n- [ ] Sync task\n');
    await index.scan();
    expect(open('Other')).toBe(before + 1);
    storage.external('meetings/Sync.md', '---\ntitle: Sync\nproject: site\n---\n- [ ] Sync task\n');
    await index.scan();
    expect(open('Other')).toBe(before);
  });
});

describe('the project list agrees with what each project page covers', () => {
  it('counts the same open tasks and follow-ups as the notes a project covers', async () => {
    const files: Record<string, string> = {
      ...FILES,
      'projects/site/notes/a.md': '# A\n- [ ] A task\n- [x] done one\n#followup call back\n',
      'meetings/Two.md': '---\ntitle: Two\nproject: [site, other]\n---\n- [ ] Two task\n',
      'projects/old.md': '---\ntitle: Old\nactive: false\n---\n- [ ] Old task\n',
      'meetings/Old Sync.md': '---\nproject: old\n---\n- [ ] Old sync task\n',
    };
    const { index } = await setup(files);
    for (const p of listProjects(index)) {
      const notes = projectNotes(index, p.path);
      const open = notes.reduce((c, x) => c + x.tasks.filter((t) => t.state === ' ').length + (x.fileTask && !x.fileTask.done ? 1 : 0), 0);
      const follow = notes.reduce((c, x) => c + x.followups.length, 0);
      expect({ title: p.title, open: p.openTasks, follow: p.followups }).toEqual({ title: p.title, open, follow });
    }
    expect(listProjects(index).find((p) => p.title === 'Old')?.openTasks).toBe(2); // its own line and the meeting that names it, though it has no folder
  });
});

describe('folders inside a project are just folders for notes', () => {
  const NESTED: Record<string, string> = {
    'projects/home-lab/index.md': proj('Home Lab', '', '- [ ] Rack the server\n'),
    'projects/home-lab/minecraft/index.md': '---\ntitle: Minecraft Server\nproject: Home Lab\n---\n- [ ] Open the port\n',
    'projects/home-lab/jellyfin/index.md': '---\nproject: Home Lab\n---\n# Jellyfin Media Server\n- [ ] Add a library\n',
    'projects/home-lab/jellyfin/notes/setup.md': '---\nproject: Home Lab\n---\n# Setup\n- [ ] Pick a disk\n',
  };

  it('are not projects, even with an index.md, and do not appear in the list', async () => {
    const { index } = await setup(NESTED);
    expect(listProjects(index).map((p) => p.title)).toEqual(['Home Lab']);
  });

  it('belong to the project when they name it, with their tasks counted in it, however deep', async () => {
    const { index } = await setup(NESTED);
    expect(listProjects(index)[0]?.openTasks).toBe(4);
    const d = projectDashboard(index, 'projects/home-lab/index.md', '2026-11-24');
    expect(d?.open.map((t) => t.title).sort()).toEqual(['Add a library', 'Open the port', 'Pick a disk', 'Rack the server']);
  });

  it('every active project is numbered, in order', async () => {
    const { index } = await setup({ ...FILES, 'projects/archive/index.md': proj('Archive').replace('active: true', 'active: false') });
    expect(listProjects(index).map((p) => [p.title, p.number])).toEqual([
      ['Site', 1],
      ['Other', 2],
      ['Archive', undefined],
    ]);
  });
});

describe('closing a project', () => {
  it('writes only the active and completed lines, and reopening restores them', async () => {
    const { storage, index } = await setup();
    await setProjectActive(storage, index, 'projects/site/index.md', false, '2026-11-24');
    expect(await storage.read('projects/site/index.md')).toBe(
      '---\ntitle: Site\ntype: project\nactive: false\nsortOrder: 1\ncompleted: 2026-11-24\n---\n- [ ] Site task\n',
    );
    await setProjectActive(storage, index, 'projects/site/index.md', true, '2026-11-25');
    expect(await storage.read('projects/site/index.md')).toBe('---\ntitle: Site\ntype: project\nactive: true\nsortOrder: 1\n---\n- [ ] Site task\n');
  });
});
