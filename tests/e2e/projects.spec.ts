import { expect, test, type Page } from '@playwright/test';
import {
  listFiles,
  localDate,
  nav,
  openFilterSection,
  openHubTools,
  openViewMenu,
  openVault,
  readFile,
  readFileOrEmpty,
  showView,
  expectNoSidewaysScroll,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const TODAY = () => localDate(0);

async function newProject(page: Page, name: string, goal = ''): Promise<void> {
  await page.getByRole('button', { name: '+ New', exact: true }).click();
  await page
    .locator('.modal')
    .getByRole('button', { name: /^Project/ })
    .click();
  await page.locator('#tpl-title').fill(name);
  if (goal) await page.locator('#tpl-goal').fill(goal);
  await page.getByRole('button', { name: 'Create file' }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
}

test.describe('one-line quick add', () => {
  test('one line carries people, tags and a natural due date, plus the created date', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await expect(page.locator('#quick-people')).toHaveCount(0);
    await page.locator('#quick-text').fill('Here is a task @Adam #launch due:tomorrow');
    await expect(page.locator('#quick-preview')).toContainText('Inbox');
    await expect(page.locator('#quick-preview')).toContainText('@Adam');
    await expect(page.locator('#quick-preview')).toContainText('#launch');
    await page.locator('#quick-text').press('Enter');
    await expect(page.locator('.diff .add')).toHaveText('+title: Here is a task');
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'tasks/Here is a task.md'))
      .toBe(`---\ntitle: Here is a task\nstatus: todo\ntype: task\ndue: ${localDate(1)}\ncreated: ${TODAY()}\ntags: [launch]\npeople: [Adam]\n---\n\n`);
    const row = page.locator('.task', { hasText: 'Here is a task' });
    await expect(row).toContainText(/@adam/i);
    await expect(row).toContainText('#launch');
    await expect(page.locator('#quick-text')).toHaveValue('');
  });

  test('+Project files the task in that project, and an unknown project or date is explained instead of guessed', async ({ page }) => {
    const dir = await openVault(page, { 'projects/site/index.md': '---\ntitle: Website relaunch\nactive: true\n---\nGoal.\n' });
    await page.locator('#quick-text').fill('Send logos +site @Adam due:today');
    await expect(page.locator('#quick-preview')).toContainText('Website relaunch');
    await page.locator('#quick-text').press('Enter');
    await expect(page.locator('.diff .add')).toContainText('Send logos');
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'projects/site/tasks/Send logos.md'))
      .toBe(`---\ntitle: Send logos\nstatus: todo\ntype: task\ndue: ${TODAY()}\ncreated: ${TODAY()}\nproject: site\ntags: []\npeople: [Adam]\n---\n\n`);
    expect(await readFile(page, dir, 'projects/site/index.md')).toBe('---\ntitle: Website relaunch\nactive: true\n---\nGoal.\n');
    await page.locator('#quick-text').fill('Nope +ghost');
    await expect(page.locator('#quick-preview')).toContainText('No project called "ghost"');
    await page.locator('#quick-text').press('Enter');
    await expect(page.locator('.notice.err')).toContainText('No project called "ghost"');
    await page.locator('#quick-text').fill('Later due:someday');
    await expect(page.locator('#quick-preview')).toContainText('Could not read "due:someday"');
  });

  test('the New menu has one Task, which makes its own note with a created date and empty tags and people', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await page.getByRole('button', { name: '+ New', exact: true }).click();
    await expect(page.locator('.modal').getByRole('button', { name: /^Task/ })).toHaveCount(1);
    await page.locator('.modal').getByRole('button', { name: /^Task/ }).click();
    await page.locator('#new-task-text').fill('Write launch email');
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'tasks/Write launch email.md'))
      .toBe(`---\ntitle: Write launch email\nstatus: todo\ntype: task\ncreated: ${TODAY()}\ntags: []\npeople: []\n---\n\n`);
    await expect(page.locator('.task', { hasText: 'Write launch email' })).toBeVisible(); // in the Inbox view
  });
});

test.describe('new project', () => {
  test('+ New > Project makes a folder with a numbered note named after it, and shows in Projects', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await page.getByRole('button', { name: '+ New', exact: true }).click();
    // The project-only templates are not offered in the menu.
    await expect(page.locator('.modal').getByRole('button', { name: /^Project task/ })).toHaveCount(0);
    await expect(page.locator('.modal').getByRole('button', { name: /^Project note/ })).toHaveCount(0);
    await page
      .locator('.modal')
      .getByRole('button', { name: /^Project/ })
      .click();
    await page.locator('#tpl-title').fill('Kitchen Remodel');
    await page.locator('#tpl-goal').fill('New cabinets');
    await expect(page.locator('#tpl-path')).toHaveText('projects/kitchen-remodel/kitchen-remodel.md');
    await page.getByRole('button', { name: 'Create file' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    expect(await readFile(page, dir, 'projects/kitchen-remodel/kitchen-remodel.md')).toBe(
      `---\ntitle: Kitchen Remodel\ntype: project\nactive: true\nsortOrder: 1\ncreated: ${TODAY()}\ntags: []\n---\n\n## Goal\nNew cabinets\n\n## Milestones\n\n\n## Notes\n- \n\n## Tasks\n<!--\nAdd a task here as a checkbox line, one per line: a dash, a space, [ ], a space, then the text.\nFor example, the line  - [ ] Call the supplier @dana due:friday  makes a task with a person and a date.\nOr use "+ Task" at the top of this project to make a task as its own note.\n-->\n`,
    );
    await nav(page, 'Projects').click();
    await expect(page.locator('.pcard .pnum')).toHaveText('1');
    await expect(page.locator('.pcard .ptitle')).toHaveText('Kitchen Remodel');
    // The second project is number 2.
    await newProject(page, 'Taxes');
    await nav(page, 'Projects').click();
    await expect(page.locator('.pcard .pnum')).toHaveText(['1', '2']);
  });

  test('a project card files a task and a note into the project, and the project page lists them', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await newProject(page, 'Kitchen Remodel');
    await nav(page, 'Projects').click();

    await page.locator('.pcard').getByRole('button', { name: '+ Task' }).click();
    // The same form as + New > Task: the task line takes @people, #tags, due: and (A), and the project is fixed.
    await expect(page.locator('.modal')).toContainText('kitchen-remodel');
    await page.locator('#new-task-text').fill('(A) Order cabinets @dana #kitchen due:2026-11-28');
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect.poll(() => listFiles(page, dir)).toContain('projects/kitchen-remodel/tasks/Order cabinets.md');
    const task = await readFile(page, dir, 'projects/kitchen-remodel/tasks/Order cabinets.md');
    expect(task).toBe(
      `---\ntitle: Order cabinets\nstatus: todo\ntype: task\ndue: 2026-11-28\npriority: A\ncreated: ${TODAY()}\nproject: kitchen-remodel\ntags: [kitchen]\npeople: [dana]\n---\n\n`,
    );

    await nav(page, 'Projects').click();
    await expect(page.locator('.pcard')).toContainText('1 open task'); // only the new task file: a new project has no placeholder task
    await page.locator('.pcard').getByRole('button', { name: '+ Note' }).click();
    await page.locator('#tpl-title').fill('Quote from Dana');
    await page.getByRole('button', { name: 'Create file' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    expect(await readFile(page, dir, 'projects/kitchen-remodel/Quote from Dana.md')).toContain('project: kitchen-remodel');

    // The project's own page lists what belongs to it, and has the same buttons.
    await page.locator('.note-item', { hasText: 'Kitchen Remodel' }).click();
    const panel = page.locator('#note-side');
    await expect(panel).toContainText('In this project');
    await expect(panel).toContainText('Order cabinets');
    await expect(panel).toContainText('Quote from Dana');
    await expect(panel.getByRole('button', { name: '+ Task' })).toBeVisible();
  });

  test('works at phone width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, { 'a.md': '# A\n' });
    await newProject(page, 'Kitchen Remodel');
    await nav(page, 'Projects').click();
    await page.locator('.pcard').getByRole('button', { name: '+ Task' }).click();
    await expect(page.locator('.modal')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});

test.describe('quick add due date', () => {
  test('the quick add box fits a phone and reads due words', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    const dir = await openVault(page, { 'a.md': '# A\n' });
    const box = await page.locator('#quick-text').boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    await page.locator('#quick-text').fill('Pay invoice due:+3d');
    await page.locator('#quick-text').press('Enter');
    const d = new Date();
    d.setDate(d.getDate() + 3);
    await expect(page.locator('.diff .add')).toContainText('title: Pay invoice');
    await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/Pay invoice.md')).toContain(`due: ${localDate(3)}\ncreated: ${localDate(0)}`);
    await expectNoSidewaysScroll(page);
  });

  test('the New task form has the same picks', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' });
    await page.getByRole('button', { name: '+ New', exact: true }).click();
    await page
      .locator('.modal')
      .getByRole('button', { name: /^Task\b/ })
      .filter({ hasText: 'A task with its own note' })
      .click();
    await page.locator('.modal').getByRole('button', { name: 'Today' }).click();
    await expect(page.locator('#new-task-due')).toHaveValue(localDate(0));
  });
});

test.describe('default frontmatter', () => {
  test('a note without frontmatter gets a button that adds a starter block and keeps the text', async ({ page }) => {
    const dir = await openVault(page, { 'plain.md': '# Plain thing\n\nSome text.\n', 'has.md': '---\ntitle: Has\n---\nBody\n' });
    await nav(page, 'Notes').click();
    await page
      .locator('.note-item', { hasText: /^has$|^Has$/ })
      .first()
      .click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add default frontmatter' })).toHaveCount(0);
    await page.locator('.note-item', { hasText: 'Plain thing' }).click();
    await page.getByRole('button', { name: 'Add default frontmatter' }).click();
    await expect(page.getByRole('button', { name: 'Add default frontmatter' })).toHaveCount(0);
    await expect(page.locator('.props')).toContainText('Plain thing');
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'plain.md'), { timeout: 4000 })
      .toBe(`---\ntitle: Plain thing\ncreated: ${TODAY()}\ntags: []\n---\n# Plain thing\n\nSome text.\n`);
    expect(await readFile(page, dir, 'has.md')).toBe('---\ntitle: Has\n---\nBody\n');
  });
});

test.describe('search by date', () => {
  test('Modified today chips list what changed today, and an empty search shows recent notes', async ({ page }) => {
    await openVault(page, { 'a.md': '# Alpha\nbody', 'b.md': '# Beta\nbody' });
    await nav(page, 'Search').click();
    await expect(page.locator('#search-results')).toContainText('Recently modified');
    await expect(page.locator('#search-results .res')).toHaveCount(2);
    await page.getByRole('button', { name: 'Modified today' }).click();
    await expect(page.locator('#search-q')).toHaveValue('modified:today');
    await expect(page.locator('#search-count')).toHaveText('2 results in 2 notes');
    await expect(page.locator('#search-results .res').first()).toContainText('edited');
    await expect(page.getByRole('button', { name: 'Modified today' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Yesterday' }).click();
    await expect(page.locator('#search-count')).toHaveText('0 results in 2 notes');
    await page.locator('#search-q').fill('modified:today beta');
    await expect(page.locator('#search-results .res')).toHaveCount(1);
  });
});

test.describe('project dashboard', () => {
  const FILES = {
    'projects/site/index.md':
      '---\ntitle: Website relaunch\ntype: project\nactive: true\ncreated: 2026-11-01\n---\n## Goal\nLaunch by Dec 8\n\n- [ ] Pick a host @sam due:2026-01-05\n- [x] Buy domain @dana\n- Ask legal about terms #followup\n',
    'projects/site/tasks/Write copy.md': '---\ntitle: Write copy\nstatus: todo\ntype: task\nproject: site\ndue: 2999-01-01\ntags: [launch]\n---\n',
    'meetings/Kickoff.md': '---\ntitle: Kickoff\nproject: Website relaunch\npeople: [dana]\n---\nNotes\n',
    'other.md': '- [ ] Unrelated task',
  };

  test('shows open tasks, notes, people and follow-ups in one place, and ticking writes one character', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await nav(page, 'Projects').click();
    await expect(page.locator('.pcard .ptitle')).toHaveText('Website relaunch');
    await page.locator('.pcard .pbtn').click();
    await expect(page.locator('.title')).toHaveText('Website relaunch');
    await expect(page.locator('.psummary')).toHaveText('Launch by Dec 8');
    await expect(page.getByRole('tab', { name: /^Tasks 2/ })).toBeVisible(); // open
    await expect(page.locator('.hub-dash .cell').first()).toContainText('1'); // overdue
    await expect(page.locator('.ovbar')).toContainText('1 of 3 done');
    await expect(page.locator('.grp.late')).toContainText('Overdue');
    await expect(page.locator('.hub-content')).toContainText('Pick a host');
    await expect(page.locator('.hub-content')).toContainText('Write copy');
    await expect(page.locator('.hub-content')).not.toContainText('Unrelated');
    await expect(page.locator('.ovbar')).toContainText('@sam');
    await page.getByRole('tab', { name: /^Notes/ }).click();
    await expect(page.locator('.hub-content')).toContainText('Kickoff');
    await expect(page.locator('.hub-content')).toContainText('Ask legal about terms');
    await page.getByRole('tab', { name: /^Tasks/ }).click();
    await page.getByRole('button', { name: /Mark done: Pick a host/ }).click();
    await expect.poll(() => readFile(page, dir, 'projects/site/index.md')).toContain('- [x] Pick a host @sam due:2026-01-05');
    await expect(page.locator('.task.done', { hasText: 'Pick a host' })).toBeVisible();
    await page.getByRole('button', { name: 'All projects' }).first().click();
    await expect(page.locator('.pcard')).toBeVisible();
  });

  test('+ Task and + Meeting start from this project, and the Today cards link to the dashboard', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Projects').click();
    await page.locator('.pcard').getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.locator('.title')).toHaveText('Website relaunch');
    await page.getByRole('button', { name: '+ Meeting' }).click();
    await expect(page.locator('#tpl-project')).toHaveValue('site');
    await expect(page.locator('#tpl-preview')).toContainText('project: site');
    await page.locator('.modal').getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: '+ Task' }).click();
    await expect(page.locator('.modal')).toContainText('Project');
    await expect(page.locator('.modal')).toContainText('site'); // the project is fixed, so it is shown, not asked
  });
});

test('add people to a note from its properties like a project, with type-ahead, and remove one', async ({ page }) => {
  const NOTE = '---\ntitle: 1x1\ncreated: 2026-11-23\npeople: [dana]\n---\nTalked.\n';
  const dir = await openVault(page, { 'journal/1x1.md': NOTE, 'people/Ken Moore.md': '---\ntitle: Ken Moore\ntype: person\n---\n' });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^1x1$/ }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await expect(page.locator('.projchip', { hasText: 'dana' })).toBeVisible();
  await page.locator('#prop-person').fill('Ken Mo');
  await expect(page.locator('.suggest')).toContainText('ken-moore');
  await page.locator('.suggest').getByText('ken-moore').click(); // replaces both words, not just the last
  await expect(page.locator('#prop-person')).toHaveValue('ken-moore');
  await page.locator('#prop-person').fill('Ken Moore');
  await page.locator('#prop-person').press('Enter');
  await expect(page.locator('.projchip', { hasText: 'Ken Moore' })).toBeVisible();
  await expect.poll(() => readFileOrEmpty(page, dir, 'journal/1x1.md'), { timeout: 5000 }).toBe(NOTE.replace('[dana]', '[dana, Ken-Moore]'));
  await page.getByRole('button', { name: 'Remove dana' }).click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'journal/1x1.md'), { timeout: 5000 }).toBe(NOTE.replace('[dana]', '[Ken-Moore]'));
});

test.describe('tagging a note with projects', () => {
  const FILES = {
    'projects/site/index.md': '---\ntitle: Website relaunch\nactive: true\n---\nGoal.\n',
    'projects/kitchen/index.md': '---\ntitle: Kitchen\nactive: true\n---\nQuote.\n',
    'ideas/Brand.md': '---\ntitle: Brand ideas\n---\nLogo thoughts\n- [ ] Pick fonts due:2999-01-01\n',
  };

  test('add a note to one or more projects from its properties, see it on each dashboard, and remove it', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /^Brand ideas$/ }).click();
    await expect(page.locator('.cm-content')).toBeVisible();

    await page.locator('#prop-project').fill('site');
    await page.locator('#prop-project').press('Enter');
    await expect(page.locator('.projchip', { hasText: 'site' })).toBeVisible();
    await expect.poll(() => readFileOrEmpty(page, dir, 'ideas/Brand.md'), { timeout: 5000 }).toContain('project: site\n');
    await page.locator('#prop-project').fill('kitchen');
    await page.locator('#prop-project').press('Enter');
    await expect.poll(() => readFileOrEmpty(page, dir, 'ideas/Brand.md'), { timeout: 5000 }).toContain('project: [site, kitchen]\n');
    await page.locator('#prop-project').fill('ghost');
    await page.locator('#prop-project').press('Enter');
    await expect(page.locator('#note-status')).toContainText('No project called');

    await nav(page, 'Projects').click();
    await page.locator('.pcard', { hasText: 'Kitchen' }).locator('.pbtn').click();
    await expect(page.locator('.hub-content')).toContainText('Pick fonts');
    await page.getByRole('tab', { name: /^Notes/ }).click();
    await expect(page.locator('.hub-content')).toContainText('Brand ideas');

    await nav(page, 'Notes').click();
    await page.locator('.continue-note').click(); // the Notes tab lists first; Continue is the note you were in
    await page
      .locator('.projchip', { hasText: 'kitchen' })
      .getByRole('button', { name: /Remove from kitchen/ })
      .click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'ideas/Brand.md'), { timeout: 5000 }).toContain('project: site\n');
    await page
      .locator('.projchip', { hasText: 'site' })
      .getByRole('button', { name: /Remove from site/ })
      .click();
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'ideas/Brand.md'), { timeout: 5000 })
      .toBe('---\ntitle: Brand ideas\n---\nLogo thoughts\n- [ ] Pick fonts due:2999-01-01\n');
  });

  test('the project chip opens that project’s dashboard', async ({ page }) => {
    await openVault(page, { ...FILES, 'ideas/Brand.md': '---\ntitle: Brand ideas\nproject: site\n---\nx\n' });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /^Brand ideas$/ }).click();
    await page.locator('.projchip').getByRole('button', { name: 'site' }).first().click();
    await expect(page.locator('.title')).toHaveText('Website relaunch');
  });
});

test.describe('project hub', () => {
  const many = (n: number): Record<string, string> => {
    const out: Record<string, string> = {};
    for (let i = 0; i < n; i++)
      out[`projects/big/tasks/Task ${String(i).padStart(3, '0')}.md`] =
        `---\ntitle: Task ${String(i).padStart(3, '0')}\nstatus: ${i % 4 === 0 ? 'doing' : 'todo'}\ntype: task\nproject: big\ndue: ${i % 3 === 0 ? '2999-01-01' : ''}\nphase: ${i % 2 ? 'Phase 1' : 'Phase 2'}\npeople: [${i % 5 === 0 ? 'dana' : 'sam'}]\ntags: [${i % 7 === 0 ? 'launch' : 'misc'}]\n---\n`;
    return out;
  };
  const BASE = {
    'projects/big/index.md': '---\ntitle: Big project\ntype: project\nactive: true\n---\n# Big\n## Phase 1\n- [ ] Inline in phase one @dana due:2026-01-02\n',
    ...many(60),
  };

  async function openBig(page: Page): Promise<string> {
    const dir = await openVault(page, BASE);
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await expect(page.locator('.hubwrap')).toBeVisible();
    return dir;
  }

  test('groups hundreds of tasks, shows 25 at a time, and groups by person and status', async ({ page }) => {
    await openBig(page);
    await expect(page.getByRole('tab', { name: /^Tasks 61/ })).toBeVisible();
    await expect(page.locator('.hub-group .grp.late')).toContainText('Overdue');
    const noDate = page.locator('.hub-group', { hasText: 'No date' });
    await expect(noDate.locator('.task')).toHaveCount(25);
    await noDate.getByRole('button', { name: /Show \d+ more/ }).click();
    await expect(noDate.locator('.task')).toHaveCount(40);
    await openViewMenu(page);
    await page.locator('#hub-group').selectOption('person');
    await expect(page.locator('.hub-group .grp', { hasText: '@dana' })).toBeVisible();
    await expect(page.locator('.hub-group .grp', { hasText: '@sam' })).toBeVisible();
    await openViewMenu(page);
    await expect(page.locator('#hub-group option[value="phase"]')).toHaveCount(0); // phases are not a way to group any more
    await openViewMenu(page);
    await page.locator('#hub-group').selectOption('status');
    await expect(page.locator('.hub-group .grp', { hasText: 'Doing' })).toBeVisible();
  });

  test('filters by text and by chips, shows them as removable chips, and clears them', async ({ page }) => {
    await openBig(page);
    await page.locator('#hub-q').fill('Task 007');
    await expect(page.locator('.hub-content .task')).toHaveCount(1);
    await page.locator('#hub-q').fill('');
    await openFilterSection(page, 'People');
    await page
      .locator('.fpane')
      .getByRole('button', { name: /^@dana/ })
      .click();
    await openFilterSection(page, 'Tags');
    await page
      .locator('.fpane')
      .getByRole('button', { name: /^#launch/ })
      .click();
    await expect(page.locator('.hub-active')).toContainText('@dana');
    await expect(page.locator('.hub-active')).toContainText('#launch');
    const n = await page.locator('.hub-content .task').count();
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(10);
    await page
      .locator('.hub-active')
      .getByRole('button', { name: /Remove filter #launch/ })
      .click();
    expect(await page.locator('.hub-content .task').count()).toBeGreaterThan(n);
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(page.locator('.hub-active')).toHaveCount(0);
    await page.locator('.fpane [data-hub-view="late"]').click();
    await expect(page.locator('.hub-content .task')).toHaveCount(1);
    await expect(page.locator('.hub-content')).toContainText('Inline in phase one');
  });

  test('the Overview bar holds progress, who has what and what is next, and no phases', async ({ page }) => {
    await openBig(page);
    const s = page.locator('.ovbar');
    await expect(s).toContainText('0 of 61 done');
    await expect(s).not.toContainText('Phases');
    await expect(s).toContainText('@dana');
    await expect(s.locator('.hub-next li')).toHaveCount(3);
  });

  test('the project rail switches projects, and the Board moves a task note between statuses on disk', async ({ page }) => {
    const dir = await openVault(page, { ...BASE, 'projects/other/index.md': '---\ntitle: Other thing\nactive: true\n---\nx\n' });
    await nav(page, 'Projects').click();
    await page.locator('.pcard', { hasText: 'Big project' }).locator('.pbtn').click();
    await page
      .locator('.fpane')
      .getByRole('button', { name: /Other thing/ })
      .click();
    await expect(page.locator('.title')).toHaveText('Other thing');
    await page
      .locator('.fpane')
      .getByRole('button', { name: /Big project/ })
      .click();
    await page.getByRole('tab', { name: 'Board' }).click();
    await expect(page.locator('.hub-col[data-col="doing"] .hub-card').first()).toBeVisible();
    const card = page.locator('.hub-col[data-col="todo"] .hub-card', { hasText: 'Task 001' });
    await card.getByRole('button', { name: 'Move to doing' }).click();
    await expect(page.locator('.plog .diff .add')).toContainText('status: doing');
    expect(await readFile(page, dir, 'projects/big/tasks/Task 001.md')).toContain('status: doing');
    await expect(page.locator('.hub-col[data-col="doing"] .hub-card', { hasText: 'Task 001' })).toBeVisible();
  });

  test('every Board card has the tick box, task notes as well as checkbox lines, and ticking a task note writes status: done', async ({ page }) => {
    const INDEX = '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] Inline job due:2026-12-01\n';
    const dir = await openVault(page, {
      'projects/p/index.md': INDEX,
      'projects/p/tasks/File job.md': '---\ntitle: File job\nstatus: todo\ntype: task\nproject: P\ncreated: 2026-12-01\n---\n\n',
    });
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await page.getByRole('tab', { name: 'Board' }).click();
    const cards = page.locator('.hub-col .hub-card');
    await expect(cards).toHaveCount(2);
    await expect(page.locator('.hub-card .cb')).toHaveCount(2);
    await page.getByRole('button', { name: 'Mark done: File job' }).click();
    await expect.poll(() => readFile(page, dir, 'projects/p/tasks/File job.md')).toContain('status: done');
    await expect(page.locator('.hub-col[data-col="done"] .hub-card', { hasText: 'File job' })).toBeVisible();
    // Only that task changed: the other card's file is untouched, and ticking the card again puts the task back to todo.
    expect(await readFile(page, dir, 'projects/p/index.md')).toBe(INDEX);
    await expect(page.locator('.hub-col[data-col="todo"] .hub-card', { hasText: 'Inline job' })).toBeVisible();
    await page.getByRole('button', { name: 'Mark not done: File job' }).click();
    await expect.poll(() => readFile(page, dir, 'projects/p/tasks/File job.md')).toContain('status: todo');
    await expect(page.locator('.hub-col[data-col="todo"] .hub-card', { hasText: 'File job' })).toBeVisible();
    expect(await readFile(page, dir, 'projects/p/index.md')).toBe(INDEX);
  });

  test('ticking a card on a long Board leaves the page where it was, even though the card moves to Done', async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 800 });
    const files: Record<string, string> = {};
    for (let i = 0; i < 40; i++)
      files[`tasks/T${String(i).padStart(2, '0')}.md`] =
        `---\ntitle: T${i}\nstatus: todo\ntype: task\ndue: 2026-12-${String(1 + (i % 25)).padStart(2, '0')}\ncreated: 2026-11-01\n---\n\n`;
    for (let i = 0; i < 15; i++) files[`notes/N${i}.md`] = `- [ ] Inline ${i}\n`;
    const dir = await openVault(page, files);
    await nav(page, 'Tasks').click();
    await page.getByRole('tab', { name: 'Board' }).click();
    for (const title of ['T10', 'Inline 5']) {
      const tick = page.locator('.hub-card', { hasText: title }).locator('.cb').first();
      await tick.scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => window.scrollY);
      expect(before).toBeGreaterThan(300);
      await tick.click();
      await expect(page.locator('.hub-col[data-col="done"] .hub-card', { hasText: title })).toBeVisible();
      expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(150);
    }
    await expect.poll(() => readFile(page, dir, 'tasks/T10.md')).toContain('status: done');
  });

  test('the Board moves a checkbox line between statuses too, by writing status:doing on the line', async ({ page }) => {
    const INDEX = '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] Inline job due:2026-12-01\n';
    const dir = await openVault(page, { 'projects/p/index.md': INDEX });
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await page.getByRole('tab', { name: 'Board' }).click();
    await page.locator('.hub-col[data-col="todo"] .hub-card', { hasText: 'Inline job' }).getByRole('button', { name: 'Move to doing' }).click();
    await expect.poll(() => readFile(page, dir, 'projects/p/index.md')).toBe(INDEX.replace('due:2026-12-01', 'due:2026-12-01 status:doing'));
    await expect(page.locator('.hub-col[data-col="doing"] .hub-card', { hasText: 'Inline job' })).toBeVisible();
    await expect(page.locator('.hub-col[data-col="doing"] .hub-card', { hasText: 'status:' })).toHaveCount(0);
  });

  test('the project has List, Board, Notes and Activity, and no Timeline', async ({ page }) => {
    await openBig(page);
    await expect(page.getByRole('tab', { name: 'Board' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Timeline' })).toHaveCount(0);
  });

  test('fits a phone: no sideways scroll, and the filters are a flyout that holds the projects', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openBig(page);
    await expect(page.locator('.fpane')).toBeHidden();
    await expect(page.locator('.hub-filterbtn')).toBeVisible();
    await page.locator('.hub-filterbtn').click();
    await expect(page.locator('.fpane.fly')).toBeVisible();
    await expect(page.locator('.fpane')).toContainText('Big project');
    await page.locator('.fpane .ff').getByRole('button').click();
    await expect(page.locator('.fpane')).toBeHidden();
    await expectNoSidewaysScroll(page);
  });

  test('tick several tasks, preview the exact lines, apply one change to all, and undo it', async ({ page }) => {
    const dir = await openVault(page, {
      'projects/p/index.md': '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] Inline one\n- [ ] Inline two @sam\n',
      'projects/p/tasks/a.md': '---\ntitle: A task\nstatus: todo\ntype: task\nproject: p\n---\n',
    });
    const FILES = {
      index: '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] Inline one\n- [ ] Inline two @sam\n',
      a: '---\ntitle: A task\nstatus: todo\ntype: task\nproject: p\n---\n',
    };
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await expect(page.getByRole('checkbox', { name: 'Select: Inline one' })).toBeHidden(); // one box per task until Select tasks is on
    await openHubTools(page);
    await page.getByRole('button', { name: 'Select tasks' }).click();
    await page.getByRole('checkbox', { name: 'Select: Inline one' }).check();
    await page.getByRole('checkbox', { name: 'Select: Inline two' }).check();
    await page.getByRole('checkbox', { name: 'Select: A task' }).check();
    await expect(page.locator('.hub-bulk')).toContainText('3 selected');
    await page.locator('#bulk-due').fill('2026-12-24');
    await page.getByRole('button', { name: 'Set due' }).click();
    await expect(page.locator('.hub-preview')).toContainText('2 notes will change');
    await expect(page.locator('.hub-preview')).toContainText('+- [ ] Inline one due:2026-12-24');
    expect(await readFile(page, dir, 'projects/p/index.md')).toBe(FILES.index); // nothing written yet
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.hub-preview')).toHaveCount(0);
    await page.getByRole('button', { name: 'Set due' }).click();
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('.hub-content .notice.ok')).toContainText('changed 2 notes');
    expect(await readFile(page, dir, 'projects/p/index.md')).toBe(
      FILES.index.replace('Inline one', 'Inline one due:2026-12-24').replace('Inline two @sam', 'Inline two @sam due:2026-12-24'),
    );
    expect(await readFile(page, dir, 'projects/p/tasks/a.md')).toBe('---\ntitle: A task\nstatus: todo\ntype: task\nproject: p\ndue: 2026-12-24\n---\n');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'projects/p/index.md')).toBe(FILES.index);
    await expect.poll(() => readFileOrEmpty(page, dir, 'projects/p/tasks/a.md')).toBe(FILES.a);
  });

  test('filter by priority, and set it for several tasks at once with a preview and Undo', async ({ page }) => {
    const INDEX = '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] (A) Alpha\n- [ ] (B) Beta\n- [ ] Gamma\n';
    const dir = await openVault(page, { 'projects/p/index.md': INDEX });
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await openFilterSection(page, 'Priority');
    await page.getByRole('button', { name: /^Priority A/ }).click();
    await expect(page.locator('.hub-content')).toContainText('Alpha');
    await expect(page.locator('.hub-content')).not.toContainText('Beta');
    await page.getByRole('button', { name: 'Clear all' }).click();
    await page.getByRole('button', { name: 'Select tasks' }).click();
    await page.getByRole('checkbox', { name: 'Select: Beta' }).check();
    await page.getByRole('checkbox', { name: 'Select: Gamma' }).check();
    await page.getByRole('button', { name: 'Set priority A' }).click();
    await expect(page.locator('.hub-preview')).toContainText('+- [ ] (A) Beta');
    expect(await readFile(page, dir, 'projects/p/index.md')).toBe(INDEX); // nothing written until Apply
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect.poll(() => readFile(page, dir, 'projects/p/index.md')).toBe(INDEX.replace('(B) Beta', '(A) Beta').replace('- [ ] Gamma', '- [ ] (A) Gamma'));
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'projects/p/index.md')).toBe(INDEX);
  });

  test('the bulk bar can set any letter from D to Z, with a preview and Undo', async ({ page }) => {
    const INDEX = '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] (A) Alpha\n- [ ] Gamma\n';
    const dir = await openVault(page, { 'projects/p/index.md': INDEX });
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await page.getByRole('button', { name: 'Select tasks' }).click();
    await page.getByRole('checkbox', { name: 'Select: Gamma' }).check();
    await expect(page.locator('#bulk-pri-more option')).toHaveCount(24); // the prompt, then D to Z
    await page.locator('#bulk-pri-more').selectOption('Q');
    await expect(page.locator('.hub-preview')).toContainText('+- [ ] (Q) Gamma');
    expect(await readFile(page, dir, 'projects/p/index.md')).toBe(INDEX); // nothing written until Apply
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect.poll(() => readFile(page, dir, 'projects/p/index.md')).toBe(INDEX.replace('- [ ] Gamma', '- [ ] (Q) Gamma'));
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'projects/p/index.md')).toBe(INDEX);
  });

  test('bulk Done, assign and tag work too, and Select all shown selects what the filters show', async ({ page }) => {
    const dir = await openBig(page);
    await page.locator('#hub-q').fill('Task 00');
    await openHubTools(page);
    await page.getByRole('button', { name: 'Select all shown' }).click();
    await expect(page.locator('.hub-bulk')).toContainText('10 selected');
    await page.locator('#bulk-tag').fill('batch');
    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    await expect(page.locator('.hub-preview')).toContainText('10 notes will change');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('.hub-content .notice.ok')).toContainText('changed 10 notes'); // wait for every write to finish
    await expect.poll(() => readFileOrEmpty(page, dir, 'projects/big/tasks/Task 003.md')).toContain('tags: [misc, batch]');
    await page.locator('#hub-q').fill('Task 001');
    await openHubTools(page);
    await page.getByRole('button', { name: 'Select all shown' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'projects/big/tasks/Task 001.md')).toContain('status: done');
  });

  test('Projects can be shown as a sortable table with progress, open, overdue and next due', async ({ page }) => {
    await openVault(page, {
      'projects/a/index.md': '---\ntitle: Alpha\nactive: true\nsortOrder: 1\n---\n- [x] Done one\n- [ ] Late one due:2026-01-01\n',
      'projects/b/index.md': '---\ntitle: Beta\nactive: true\nsortOrder: 2\n---\n- [ ] A\n- [ ] B\n- [ ] C\n',
    });
    await nav(page, 'Projects').click();
    await page.getByRole('button', { name: 'Table' }).click();
    const rows = page.locator('.portfolio tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Alpha');
    await expect(rows.first().locator('.chip.late')).toHaveText('1');
    await page.locator('.portfolio').getByRole('button', { name: /^Open/ }).click();
    await expect(rows.first()).toContainText('Alpha'); // 1 open, ascending
    await page.locator('.portfolio').getByRole('button', { name: /^Open/ }).click();
    await expect(rows.first()).toContainText('Beta'); // 3 open, descending
    await rows.first().getByRole('button', { name: 'Beta' }).click();
    await expect(page.locator('.title')).toHaveText('Beta');
  });

  test('on a phone the controls are folded away: the work is on the first screen, and each drawer opens on demand', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    const files: Record<string, string> = { 'projects/big/index.md': '---\ntitle: Big project\ntype: project\nactive: true\n---\nGoal text\n' };
    for (let i = 0; i < 30; i++)
      files[`projects/big/tasks/Task ${i}.md`] = `---\ntitle: Task ${i}\nstatus: todo\ntype: task\nproject: big\nphase: Phase ${i % 2}\n---\n`;
    await openVault(page, files);
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await expect(page.locator('.hubwrap')).toBeVisible();
    await expect(page.locator('.hub-content .task').first()).toBeVisible();
    const first = await page.locator('.hub-content .task').first().boundingBox();
    expect(first!.y).toBeLessThan(700); // tasks are visible without scrolling past a wall of controls
    await expect(page.locator('.fpane')).toBeHidden();
    await expect(page.locator('.ovbar')).toHaveCount(0); // a phone has no Overview bar
    await expect(page.locator('.selbox').first()).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeHidden(); // behind the More tab
    await openViewMenu(page);
    await page.locator('#hub-group').selectOption('person');
    await openHubTools(page);
    await expect(page.locator('.fpane.fly')).toBeVisible(); // stays open while you work in it
    await page.getByRole('button', { name: 'Select tasks' }).click();
    await expect(page.locator('.selbox').first()).toBeVisible();
    await page.getByRole('button', { name: 'Stop selecting' }).click();
    await expect(page.locator('.selbox').first()).toBeHidden();
    await page.locator('.fpane .ff').getByRole('button').click();
    await page.locator('.tabbar').getByRole('button', { name: /^More/ }).click();
    await expect(page.locator('.more-sheet').getByRole('button', { name: 'Check for changes' })).toBeVisible();
    await expect(page.locator('.more-sheet').getByRole('button', { name: 'Dark' })).toBeVisible();
    await page.locator('.more-sheet').getByRole('button', { name: 'Close' }).click();
  });
});

test('All tasks shows every task from every project and the notes outside any, grouped by project on request', async ({ page }) => {
  await page.goto('/');
  await openVault(page, {
    'projects/a/index.md': '---\ntitle: Alpha\ntype: project\nactive: true\n---\n- [ ] Alpha job due:2999-01-01\n',
    'projects/b/index.md': '---\ntitle: Beta\ntype: project\nactive: true\n---\n- [ ] Beta job due:2999-01-01\n',
    'tasks/Shared.md': '---\ntitle: Shared job\nstatus: todo\ntype: task\nproject: [alpha, beta]\n---\n',
    'loose.md': '- [ ] Loose job\n',
  });
  await nav(page, 'Tasks').click();
  await showView(page, 'All');
  await expect(page.locator('.title')).toHaveText('All tasks');
  await expect(page.locator('.nav [aria-current="true"]')).toContainText('Tasks');
  for (const t of ['Alpha job', 'Beta job', 'Shared job', 'Loose job']) await expect(page.locator('.hub-content')).toContainText(t);
  await openViewMenu(page);
  await page.locator('#hub-group').selectOption('project');
  await expect(page.locator('.hub-group .grp', { hasText: 'Alpha' })).toBeVisible();
  await expect(page.locator('.hub-group .grp', { hasText: 'No project' })).toBeVisible();
  await page.locator('.hub-content li.task .t', { hasText: 'Loose job' }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
});

test('the Tasks tab adds a task from one line, like Home, and it shows up in the list', async ({ page }) => {
  await page.goto('/');
  const dir = await openVault(page, { 'projects/a/index.md': '---\ntitle: Alpha\ntype: project\nactive: true\n---\n' });
  await nav(page, 'Tasks').click();
  await page.locator('#quick-text').fill('Call Dana +Alpha @dana due:2999-01-01');
  await expect(page.locator('#quick-preview')).toContainText('Call Dana');
  await page.locator('#quick-text').press('Enter');
  await expect.poll(async () => (await listFiles(page, dir)).filter((f) => f.startsWith('projects/a/tasks/')).length).toBe(1);
  await expect(page.locator('.hub-content')).toContainText('Call Dana');
  await expect(page.locator('#quick-text')).toHaveValue('');
});

test('the Tasks tools offer Select tasks and Select all shown, and no CSV or JSON export', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'a.md': '- [ ] First job due:2999-01-01 #x\n- [ ] Second job\n' });
  await nav(page, 'Tasks').click();
  await showView(page, 'All');
  await openHubTools(page);
  await expect(page.getByRole('button', { name: 'Select tasks' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select all shown' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Export (CSV|JSON)/ })).toHaveCount(0);
});

test('the Tasks tab shows the open count, the date counts open what they count, and Show done brings finished tasks back', async ({ page }) => {
  await page.goto('/');
  await openVault(page, {
    'projects/a/index.md': '---\ntitle: Alpha\ntype: project\nactive: true\n---\n- [ ] Late one due:2020-01-01\n- [ ] Fine one\n- [x] Finished one\n',
  });
  await expect(page.locator('.nav [data-nav="tasks"] .badge')).toHaveText('2');
  await nav(page, 'Tasks').click();
  await showView(page, 'Late');
  await expect(page.locator('.hub-content li.task')).toHaveCount(1);
  await expect(page.locator('.hub-content')).toContainText('Late one');
  await showView(page, 'Late'); // pressing it again takes the date filter off
  await showView(page, 'All');
  await expect(page.locator('.hub-content li.task')).toHaveCount(2);
  await expect(page.locator('.hub-content')).not.toContainText('Finished one'); // done is hidden until Show done is on
  await page.locator('#hub-showdone').check();
  await page.locator('.hub-group .grp', { hasText: 'Done' }).click();
  await expect(page.locator('.hub-content')).toContainText('Finished one');
  // One box per task, until Select tasks is on.
  await expect(page.locator('.hub-content li.task .selbox').first()).toBeHidden();
  await page.getByRole('tab', { name: /^Notes/ }).click();
  await expect(page.locator('.tab.on')).toContainText('Notes');
});

test('closing out with the folder move off changes only the project note', async ({ page }) => {
  await page.goto('/');
  const PROJ = '---\ntitle: Weekend\ntype: project\nactive: true\n---\n- [x] Everything done\n';
  const dir = await openVault(page, {
    'projects/weekend/index.md': PROJ,
    'projects/other/index.md': '---\ntitle: Other\ntype: project\nactive: true\n---\n- [ ] Other job\n',
    'projects/weekend/tasks/Leftover.md': '---\ntitle: Leftover\nstatus: todo\ntype: task\nproject: weekend\n---\n',
  });
  await nav(page, 'Projects').click();
  await page.locator('.pcard .pbtn', { hasText: 'Weekend' }).click();
  await expect(page.locator('.hub-main .meta')).toContainText('Active');
  await page.getByRole('button', { name: 'Close out', exact: true }).first().click();
  await expect(page.getByRole('group', { name: 'Close out this project' })).toContainText('1 open task');
  await page.getByLabel(/Also move the project folder/).uncheck();
  await page.getByRole('button', { name: 'Close out', exact: true }).last().click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'projects/weekend/index.md')).toContain('active: false');
  const closed = await readFile(page, dir, 'projects/weekend/index.md');
  expect(closed).toBe(PROJ.replace('active: true\n', 'active: false\ncompleted: ' + new Date().toLocaleDateString('en-CA') + '\n'));
  expect(await readFile(page, dir, 'projects/weekend/tasks/Leftover.md')).toBe('---\ntitle: Leftover\nstatus: todo\ntype: task\nproject: weekend\n---\n');
  await expect(page.locator('.hub-main .meta')).toContainText('Archived');
  await expect(page.locator('.hub-main .notice', { hasText: 'Archived.' })).toBeVisible();
  // The Archive: open tasks keep showing in the Tasks tab, and the project is under Archived on the Projects screen.
  await nav(page, 'Tasks').click();
  await showView(page, 'All');
  await expect(page.locator('.hub-content')).toContainText('Other job');
  await expect(page.locator('.hub-content')).toContainText('Leftover'); // still open, so it still shows
  await nav(page, 'Projects').click();
  await expect(page.getByRole('heading', { name: /^Archived/ })).toBeVisible();
  await page.locator('.pcard.off .pbtn', { hasText: 'Weekend' }).click();
  await page.getByRole('button', { name: 'Reopen' }).first().click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'projects/weekend/index.md')).toBe(PROJ);
});

test('closing out can move the project folder to archive/ with every link updated, and reopening moves it back', async ({ page }) => {
  await page.goto('/');
  const FILES: Record<string, string> = {
    'projects/weekend/index.md': '---\ntitle: Weekend\ntype: project\nactive: true\n---\n![logo](../../_attachments/logo.png)\n- [x] Done thing\n',
    'projects/weekend/Plan.md': 'See [index](index.md).\n',
    'people/ada.md': 'Works on [[projects/weekend/Plan]] and [the project](../projects/weekend/index.md).\n',
  };
  const dir = await openVault(page, FILES);
  await nav(page, 'Projects').click();
  await page.locator('.pcard .pbtn', { hasText: 'Weekend' }).click();
  await page.getByRole('button', { name: 'Close out', exact: true }).first().click();
  const box = page.getByRole('group', { name: 'Close out this project' });
  await expect(box.locator('#close-to')).toHaveValue('archive/weekend');
  await expect(box.locator('#close-preview')).toContainText('2 files will move to archive/weekend');
  await expect(box.locator('#close-preview')).toContainText('1 link line in 1 note');
  await box.locator('#close-to').fill('archive/weekend-2026');
  await expect(box.locator('#close-preview')).toContainText('archive/weekend-2026');
  await box.getByRole('button', { name: 'Close out', exact: true }).click();
  await expect.poll(() => listFiles(page, dir)).toContain('archive/weekend-2026/Plan.md');
  const files = await listFiles(page, dir);
  expect(files.filter((f) => f.startsWith('projects/weekend'))).toEqual([]);
  expect(await readFile(page, dir, 'archive/weekend-2026/index.md')).toContain('active: false');
  expect(await readFile(page, dir, 'archive/weekend-2026/Plan.md')).toBe(FILES['projects/weekend/Plan.md']);
  expect(await readFile(page, dir, 'people/ada.md')).toBe('Works on [[archive/weekend-2026/Plan]] and [the project](../archive/weekend-2026/index.md).\n');
  // The page keeps showing the project at its new place.
  await expect(page.locator('.hub-main .meta')).toContainText('Archived');
  // Reopen offers to move it back.
  await page.getByRole('button', { name: 'Reopen', exact: true }).first().click();
  const back = page.getByRole('group', { name: 'Reopen this project' });
  await expect(back.locator('#reopen-to')).toHaveValue('projects/weekend-2026');
  await back.locator('#reopen-to').fill('projects/weekend');
  await back.getByRole('button', { name: 'Reopen', exact: true }).click();
  await expect.poll(() => listFiles(page, dir)).toContain('projects/weekend/Plan.md');
  for (const [p, text] of Object.entries(FILES)) {
    if (p === 'projects/weekend/index.md') continue; // active: true again, completed removed: compared below
    expect(await readFile(page, dir, p), p).toBe(text);
  }
  expect(await readFile(page, dir, 'projects/weekend/index.md')).toBe(FILES['projects/weekend/index.md']);
  expect((await listFiles(page, dir)).filter((f) => f.startsWith('archive/'))).toEqual([]);
});

test('closing out shows a working state straight away while the files are written, and disables a second click', async ({ page }) => {
  await page.goto('/');
  const FILES: Record<string, string> = {
    'projects/weekend/index.md': '---\ntitle: Weekend\ntype: project\nactive: true\n---\n- [x] Done thing\n',
    'projects/weekend/Plan.md': 'A plan.\n',
  };
  await openVault(page, FILES);
  await nav(page, 'Projects').click();
  await page.locator('.pcard .pbtn', { hasText: 'Weekend' }).click();
  await page.getByRole('button', { name: 'Close out', exact: true }).first().click();
  // Make every write slow, the way Dropbox or a phone is, so the working state can be seen.
  await page.evaluate(() => {
    const orig = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = async function (this: FileSystemFileHandle, ...a: []) {
      await new Promise((r) => setTimeout(r, 400));
      return orig.apply(this, a);
    };
  });
  await page.getByRole('group', { name: 'Close out this project' }).getByRole('button', { name: 'Close out', exact: true }).click();
  const working = page.locator('.hub-main .notice.loading');
  await expect(working).toContainText('Closing out the project');
  await expect(working.getByRole('button')).toHaveCount(0);
  await expect(page.locator('.hub-main .notice', { hasText: 'Archived.' })).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.hub-main .notice.loading')).toHaveCount(0);
});

test('the how-to comment in a new project note is quiet in the editor and left out of the copy', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'a.md': '# A\n' });
  await newProject(page, 'Quiet project');
  await expect(page.locator('.cm-content .cm-comment').first()).toBeVisible();
  await expect(page.locator('.cm-comment')).toHaveCount(5); // <!--, three lines of text, -->
  await expect(page.locator('.cm-comment').first()).toHaveCSS('font-style', 'italic');
});

test('on a wide screen the project page uses the width, and an empty Board column stays slimmer than one with cards', async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 900 });
  await page.goto('/');
  await openVault(page, {
    'projects/p/index.md': '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] One\n- [ ] Two\n- [ ] Three\n',
  });
  await nav(page, 'Projects').click();
  await page.locator('.pcard .pbtn').click();
  await page.getByRole('tab', { name: 'Board' }).click();
  expect((await page.locator('.wrap').boundingBox())!.width).toBeGreaterThan(1500);
  const todo = (await page.locator('.hub-col[data-col="todo"]').boundingBox())!.width;
  const doing = (await page.locator('.hub-col[data-col="doing"]').boundingBox())!.width;
  expect(todo).toBeGreaterThan(doing * 1.5);
});

test('the Tasks screen has quick views (All, Late, Today, Upcoming, Inbox, No date) with counts, one click each, and Status has Waiting', async ({ page }) => {
  const T = localDate(0);
  await openVault(
    page,
    {
      'a.md': `- [ ] Late one due:${localDate(-3)}\n- [ ] Today one due:${T}\n- [ ] Soon one due:${localDate(3)}\n- [ ] Far one due:${localDate(40)}\n- [ ] Undated one\n- [ ] Waiting one #waiting\n`,
      'projects/p/index.md': '---\ntitle: P\ntype: project\nactive: true\n---\n- [ ] Filed one\n',
    },
    true,
    'home',
  );
  await nav(page, 'Tasks').click(); // opens on All, grouped by date: overdue, due today, this week, later, no date
  const views = page.locator('.fpane');
  await expect(views.locator('[data-hub-view="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hub-content .task')).toHaveCount(7);
  await views.locator('[data-hub-view="today"]').click(); // Today is what is due today, and nothing else
  await expect(page.locator('.hub-content .task')).toHaveCount(1);
  await expect(page.locator('.hub-content')).toContainText('Today one');
  await expect(page.locator('.hub-content')).not.toContainText('Late one');
  await views.locator('[data-hub-view="late"]').click();
  await expect(page.locator('.hub-content .task')).toHaveCount(1);
  await views.locator('[data-hub-view="upcoming"]').click();
  await expect(page.locator('.hub-content')).toContainText('Soon one');
  await expect(page.locator('.hub-content')).toContainText('Far one');
  await expect(page.locator('.hub-content')).not.toContainText('Today one');
  await views.locator('[data-hub-view="all"]').click();
  await openFilterSection(page, 'Status');
  await page
    .locator('.fpane')
    .getByRole('button', { name: /^waiting/ })
    .click();
  await expect(page.locator('.hub-content .task')).toHaveCount(1);
  await expect(page.locator('.hub-content')).toContainText('Waiting one');
  await views.locator('[data-hub-view="inbox"]').click();
  await expect(page.locator('.hub-content')).toContainText('Undated one');
  await expect(page.locator('.hub-content')).not.toContainText('Filed one'); // it is in a project
  await views.locator('[data-hub-view="none"]').click();
  await expect(page.locator('.hub-content')).toContainText('Undated one');
  await views.locator('[data-hub-view="all"]').click();
  await expect(page.locator('.hub-content .task')).toHaveCount(7);
});

test('Follow-ups is a view on the Tasks screen and a card on Home, listing the #followup lines', async ({ page }) => {
  await openVault(page, { 'a.md': '# A\n- Ask Dana about the logo files #followup\n- plain line\n' }, true, 'home');
  const card = page.locator('.home-card', { has: page.locator('h3', { hasText: 'Follow-ups' }) });
  await expect(card).toContainText('Ask Dana about the logo files');
  await nav(page, 'Tasks').click();
  await page
    .getByRole('group', { name: 'Show' })
    .getByRole('button', { name: /^Follow-ups 1/ })
    .click();
  await expect(page.locator('.hub-content')).toContainText('Ask Dana about the logo files');
  await page
    .locator('.hub-content')
    .getByRole('button', { name: /Open a\.md/ })
    .click();
  await expect(page.locator('.cm-content')).toContainText('Ask Dana');
});

test('the Board has the same filters as the list: Inbox shows only tasks that are in no project', async ({ page }) => {
  await page.goto('/');
  await openVault(page, {
    'projects/a/index.md': '---\ntitle: Alpha\ntype: project\nactive: true\n---\n- [ ] Alpha job\n',
    'tasks/Loose.md': '---\ntitle: Loose job\nstatus: todo\ntype: task\n---\n',
  });
  await nav(page, 'Tasks').click();
  await page.getByRole('tab', { name: 'Board' }).click();
  await expect(page.locator('.fpane')).toBeVisible();
  await showView(page, 'All');
  await expect(page.locator('.hub-col .hub-card')).toHaveCount(2);
  await showView(page, 'Inbox');
  await expect(page.locator('.hub-cols')).toContainText('Loose job');
  await expect(page.locator('.hub-cols')).not.toContainText('Alpha job');
  await showView(page, 'All');
  await expect(page.locator('.hub-cols')).toContainText('Alpha job');
  await expect(page.getByText('Filter & group')).toHaveCount(0);
});

test('on a phone the Tasks screen puts the list first: one row of search and View, four date counts, short task rows, detail on request', async ({ page }) => {
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 800 });
  await openVault(page, {
    'tasks/Plain.md': '---\ntitle: Plain task\nstatus: todo\ntype: task\ncreated: 2026-11-20\n---\n',
    'tasks/Waiting.md': '---\ntitle: Waiting task\nstatus: waiting\ntype: task\ncreated: 2026-11-20\n---\n',
  });
  await nav(page, 'Tasks').click();
  await showView(page, 'All');
  await expect(page.locator('.hub-quick').getByRole('button', { name: 'Quick note' })).toHaveCount(0);
  await expect(page.locator('.tabs')).toBeHidden(); // the View menu has the views
  const ys = await page.locator('.hub-dash .cell').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(ys).toHaveLength(4);
  expect(new Set(ys).size).toBe(1); // one row of counts
  const f = await page.locator('.hub-find .hub-filterbtn').boundingBox();
  const v = await page.locator('.hub-viewmenu > summary').boundingBox();
  expect(Math.abs(f!.y - v!.y)).toBeLessThan(10); // Filters and View share a line
  const first = await page.locator('.hub-content .task').first().boundingBox();
  expect(first!.y).toBeLessThan(520);
  const plain = page.locator('.task', { hasText: 'Plain task' });
  await expect(plain.locator('.chip')).toHaveCount(0); // short rows by default
  await expect(page.locator('.task', { hasText: 'Waiting task' }).locator('.tmeta')).toContainText('waiting'); // a status that says something stays
  await expectNoSidewaysScroll(page);
  await openViewMenu(page);
  await page.locator('#hub-detailed').check();
  await expect(plain.locator('.chip.src')).toBeVisible(); // Detailed rows brings the file and dates back
  await expectNoSidewaysScroll(page);
});

test('a project whose note is named after its folder closes out and moves its folder to the archive like an index.md one', async ({ page }) => {
  await page.goto('/');
  const PROJ = '---\ntitle: New Vehicle Purchase\ntype: project\nactive: true\n---\n- [x] Everything done\n';
  const dir = await openVault(page, {
    'projects/new-vehicle-purchase/new-vehicle-purchase.md': PROJ,
    'projects/new-vehicle-purchase/notes/quote.md': '---\ntitle: Quote\ntype: note\nproject: new-vehicle-purchase\n---\nprice\n',
  });
  await nav(page, 'Projects').click();
  await page.locator('.pcard .pbtn', { hasText: 'New Vehicle Purchase' }).click();
  await page.getByRole('button', { name: 'Close out', exact: true }).first().click();
  await expect(page.getByLabel(/Also move the project folder/)).toBeChecked();
  await page.getByRole('button', { name: 'Close out', exact: true }).last().click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'archive/new-vehicle-purchase/new-vehicle-purchase.md')).toContain('active: false');
  await expect
    .poll(async () => (await listFiles(page, dir)).sort())
    .toEqual(['archive/new-vehicle-purchase/new-vehicle-purchase.md', 'archive/new-vehicle-purchase/notes/quote.md']);
});
