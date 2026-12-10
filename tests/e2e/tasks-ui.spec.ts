import { expect, test } from '@playwright/test';
import { listFiles, localDate, nav, noteItem, openFilterSection, openTaskDetails, openVault, openViewMenu, readFile, showView } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'tasks/Late one.md': `---\ntitle: Late one\nstatus: todo\ntype: task\ndue: ${localDate(-3)}\n---\n`,
  'tasks/Done one.md': '---\ntitle: Done one\nstatus: done\ntype: task\n---\n',
  'a.md': `- [ ] Inline job due:${localDate(5)}\n`,
};

test.describe('the Tasks screen: filters panel, View menu, short rows', () => {
  test('the filters panel is docked on a wide screen, folds away with « Hide, and comes back with Filters', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await expect(page.locator('.fpane')).toBeVisible();
    await expect(page.locator('.hub-filterbtn')).toBeHidden(); // the panel is showing, so no extra button
    await page.getByRole('button', { name: 'Hide the filters panel' }).click();
    await expect(page.locator('.fpane')).toHaveCount(0);
    await page.locator('.hub-filterbtn').click();
    await expect(page.locator('.fpane')).toBeVisible();
  });

  test('done tasks are hidden until Show done is on, and Show done lists how many there are', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await showView(page, 'All');
    await expect(page.locator('.hub-content')).not.toContainText('Done one');
    await expect(page.locator('.fpane .sw')).toContainText('1 done');
    await page.locator('#hub-showdone').check();
    await page.locator('.hub-group .grp', { hasText: 'Done' }).click();
    await expect(page.locator('.hub-content')).toContainText('Done one');
    await page.locator('#hub-showdone').uncheck();
    await expect(page.locator('.hub-content')).not.toContainText('Done one');
  });

  test('a short row has the title and one line, a late task says how late, and Detailed rows adds the file and dates', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await showView(page, 'All');
    const row = page.locator('li.task', { hasText: 'Late one' });
    await expect(row.locator('.age')).toHaveText('3d late');
    await expect(row.locator('.chip')).toHaveCount(0);
    await openViewMenu(page);
    await page.locator('#hub-detailed').check();
    await expect(row.locator('.chip.src')).toBeVisible();
    await expect(page.locator('.hub-viewmenu > summary')).toContainText('Detailed rows');
  });

  test('a task whose start date is still ahead is not overdue or for today, says when it starts, and is still in All', async ({ page }) => {
    await openVault(page, {
      'tasks/Waiting to start.md': `---\ntitle: Waiting to start\nstatus: todo\ntype: task\ndue: ${localDate(-3)}\nstart: ${localDate(4)}\n---\n`,
      'tasks/Late one.md': `---\ntitle: Late one\nstatus: todo\ntype: task\ndue: ${localDate(-3)}\n---\n`,
    });
    await nav(page, 'Tasks').click(); // opens on Today
    await expect(page.locator('li.task', { hasText: 'Late one' })).toBeVisible();
    await expect(page.locator('li.task', { hasText: 'Waiting to start' })).toHaveCount(0);
    await showView(page, 'All');
    // It waits in its own group, collapsed until opened.
    const group = page.locator('button.grp', { hasText: 'Starts later' });
    await expect(group).toBeVisible();
    await group.click();
    const row = page.locator('li.task', { hasText: 'Waiting to start' });
    await expect(row).toBeVisible();
    await expect(row).toContainText('starts');
    await expect(row.locator('.age')).toHaveCount(0);
  });

  test('the Board card does not treat a task that has not started as late', async ({ page }) => {
    await openVault(page, {
      'proj/index.md': '---\ntitle: Proj\ntype: project\n---\nx\n',
      'proj/n.md': `---\nproject: Proj\n---\n- [ ] Waiting job due:${localDate(-10)} start:${localDate(4)}\n- [ ] Late job due:${localDate(-10)}\n`,
    });
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await page.getByRole('tab', { name: 'Board' }).click();
    const card = (t: string) => page.locator('.hub-card', { hasText: t });
    await expect(card('Late job').locator('.chip.late')).toHaveCount(1);
    await expect(card('Waiting job')).toBeVisible();
    await expect(card('Waiting job').locator('.chip.late')).toHaveCount(0);
  });

  test('Overdue, Today and Upcoming never overlap, so each click changes the list', async ({ page }) => {
    await openVault(page, {
      'a.md': `- [ ] Late one due:${localDate(-2)}\n- [ ] Today one due:${localDate(0)}\n- [ ] Later one due:${localDate(5)}\n- [ ] Undated one\n`,
    });
    await nav(page, 'Tasks').click();
    const views = page.locator('.fpane');
    await expect(views.locator('[data-hub-view="all"]')).toHaveAttribute('aria-pressed', 'true'); // opens on All, grouped by date
    await views.locator('[data-hub-view="late"]').click();
    await expect(page.locator('.hub-content .task')).toHaveCount(1);
    await expect(page.locator('.hub-content')).toContainText('Late one');
    await views.locator('[data-hub-view="today"]').click();
    await expect(page.locator('.hub-content .task')).toHaveCount(1);
    await expect(page.locator('.hub-content')).toContainText('Today one');
    await expect(page.locator('.hub-content')).not.toContainText('Late one');
    await views.locator('[data-hub-view="upcoming"]').click();
    await expect(page.locator('.hub-content')).toContainText('Later one');
    await expect(page.locator('.hub-content')).not.toContainText('Today one');
  });

  test('searching looks through every date, so a task with no date is found from the Today view', async ({ page }) => {
    await openVault(page, { 'a.md': `- [ ] Today one due:${localDate(0)}\n- [ ] Fix TMD-971 before anyone uses the data\n` });
    await nav(page, 'Tasks').click();
    await page.locator('.fpane [data-hub-view="today"]').click();
    await expect(page.locator('li.task', { hasText: 'TMD-971' })).toHaveCount(0);
    await page.locator('#hub-q').fill('TMD-971');
    await expect(page.locator('li.task', { hasText: 'TMD-971' })).toBeVisible();
    await expect(page.locator('li.task', { hasText: 'Today one' })).toHaveCount(0);
  });

  test('the Created filter keeps the tasks made in the last 7 days, 30 days, older or with no created date, and clears with its chip', async ({ page }) => {
    await openVault(page, {
      'a.md': `- [ ] Made today created:${localDate(0)}\n- [ ] Made last week created:${localDate(-5)}\n- [ ] Made long ago created:${localDate(-100)}\n- [ ] Made unknown\n`,
    });
    await nav(page, 'Tasks').click();
    await openFilterSection(page, 'Created');
    const opts = page.locator('.fsec[data-sec="created"]');
    await opts.getByRole('button', { name: /^Last 7 days/ }).click();
    await expect(page.locator('li.task')).toHaveCount(2);
    await expect(page.locator('.hub-active')).toContainText('Created: Last 7 days');
    await opts.getByRole('button', { name: /^Older than 30 days/ }).click();
    await expect(page.locator('li.task')).toHaveCount(1);
    await expect(page.locator('li.task')).toContainText('Made long ago');
    await opts.getByRole('button', { name: /^No created date/ }).click();
    await expect(page.locator('li.task')).toContainText('Made unknown');
    await page.getByRole('button', { name: 'Remove the created filter' }).click();
    await expect(page.locator('li.task')).toHaveCount(4);
  });

  test('a click outside the View menu closes it, so it never covers the list', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await showView(page, 'All');
    await openViewMenu(page);
    await page.locator('#hub-detailed').check();
    await page.locator('#hub-detailed').uncheck(); // the menu stays open while you change things in it
    await expect(page.locator('.hub-viewbox')).toBeVisible();
    await page
      .locator('li.task', { hasText: 'Late one' })
      .locator('.tt')
      .click({ position: { x: 20, y: 5 } }); // the left of the row, clear of the menu
    await expect(page.locator('.hub-viewbox')).toBeHidden();
    await expect(page.getByRole('complementary', { name: 'Task editor' })).toBeVisible(); // and the click still did its job
  });

  test('choosing Group by closes the View menu', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await openViewMenu(page);
    await page.locator('#hub-group').selectOption('status');
    await expect(page.locator('.hub-viewbox')).toBeHidden();
  });

  test('the View menu switches between List and Board', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await openViewMenu(page);
    await page.locator('.hub-viewbox').getByRole('button', { name: 'Board' }).click();
    await expect(page.locator('.hub-cols')).toBeVisible();
    await openViewMenu(page);
    await page.locator('.hub-viewbox').getByRole('button', { name: 'List' }).click();
    await expect(page.locator('.hub-cols')).toHaveCount(0);
  });
});

test('the readout of the last change goes when you change view, filter or screen', async ({ page }) => {
  await openVault(page, { 'tasks/Thing.md': `---\ntitle: Thing\nstatus: todo\ntype: task\ndue: ${localDate(1)}\n---\n` });
  await nav(page, 'Tasks').click();
  await showView(page, 'All');
  await page.locator('#quick-text').fill('Another thing');
  await page.locator('#quick-text').press('Enter');
  await expect(page.locator('.plog .diff')).toBeVisible(); // what changed on disk
  await showView(page, 'Upcoming');
  await expect(page.locator('.plog')).toHaveCount(0);
  await showView(page, 'All');
  await page.locator('#quick-text').fill('Yet another thing');
  await page.locator('#quick-text').press('Enter');
  await expect(page.locator('.plog .diff')).toBeVisible();
  await nav(page, 'Home').click();
  await nav(page, 'Tasks').click();
  await expect(page.locator('.plog')).toHaveCount(0);
});

test.describe('the selected task', () => {
  test('a task that is its own note can go to the trash, with Undo; a task line in a note cannot', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await showView(page, 'All');
    await page.locator('li.task', { hasText: 'Inline job' }).locator('.tt').click();
    await openTaskDetails(page);
    await expect(page.locator('.hub-taskpanel')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Move to Trash' })).toHaveCount(0);
    await page.locator('li.task', { hasText: 'Late one' }).locator('.tt').click();
    await openTaskDetails(page);
    const before = await readFile(page, dir, 'tasks/Late one.md');
    await page.getByRole('button', { name: 'Move to Trash' }).click();
    await expect(page.locator('.notice.ok', { hasText: 'to the trash' })).toBeVisible();
    expect(await listFiles(page, dir)).not.toContain('tasks/Late one.md');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => listFiles(page, dir)).toContain('tasks/Late one.md');
    expect(await readFile(page, dir, 'tasks/Late one.md')).toBe(before);
  });

  test('on a phone a tap selects the task and a sheet slides up; Open note is in the sheet and ✕ closes it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await showView(page, 'All');
    await page.locator('li.task', { hasText: 'Late one' }).locator('.t').click();
    const sheet = page.locator('.hub-status.has-task');
    await expect(sheet).toBeVisible();
    const box = await sheet.boundingBox();
    expect(box!.y + box!.height).toBeGreaterThan(790); // pinned to the bottom edge
    await expect(sheet.getByRole('button', { name: 'Move to Trash' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Close task details' }).click();
    await expect(page.locator('.hub-status.has-task')).toHaveCount(0);
    await page.locator('li.task', { hasText: 'Late one' }).locator('.t').click();
    await page.locator('.hub-status.has-task').getByRole('button', { name: 'Open note' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
  });
});

test('search lists a task that is its own note once, as the task', async ({ page }) => {
  await openVault(page, { 'tasks/RFID Validation.md': `---\ntitle: RFID Validation\nstatus: todo\ntype: task\ndue: ${localDate(1)}\n---\n` });
  await nav(page, 'Search').click();
  await page.locator('#search-q').fill('RFID');
  await expect(page.locator('li.res')).toHaveCount(1);
  await expect(page.locator('li.res .mini-cb')).toBeVisible(); // the task, with its tick box
  await expect(page.getByText(/^1 result in /)).toBeVisible();
});

test('the browser tab names the note, project or screen you are on', async ({ page }) => {
  await openVault(page, {
    'notes/pricing-research.md': '---\ntitle: Pricing research\n---\nBody\n',
    'projects/site/index.md': '---\ntitle: Website relaunch\ntype: project\nactive: true\n---\n- [ ] A task\n',
  });
  await expect(page).toHaveTitle('Tasks · tendfile'); // openVault lands on Tasks
  await nav(page, 'Home').click();
  await expect(page).toHaveTitle('Home · tendfile');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Pricing research')).click();
  await expect(page).toHaveTitle('Pricing research · tendfile');
  await page.locator('#note-title').fill('Pricing analysis');
  await page.locator('#note-title').press('Enter');
  await expect(page).toHaveTitle('Pricing analysis · tendfile');
  await nav(page, 'Projects').click();
  await page.locator('.pcard .pbtn').first().click();
  await expect(page).toHaveTitle('Website relaunch · tendfile');
});

test('Tasks has a link to the Calendar in the View menu, and the top has no separate Calendar link on a wide screen', async ({ page }) => {
  await openVault(page, FILES);
  await nav(page, 'Tasks').click();
  await expect(page.locator('.tab-link')).toHaveCount(0);
  await openViewMenu(page);
  await page.locator('.hub-viewbox').getByRole('button', { name: 'Calendar →' }).click();
  await expect(page.locator('.cal-bar')).toBeVisible();
});

test('the Board lists finished tasks in Done whatever date view is on, and stacks its columns on a phone', async ({ page }) => {
  await openVault(page, {
    'tasks/Open one.md': `---\ntitle: Open one\nstatus: todo\ntype: task\ndue: ${localDate(1)}\n---\n`,
    'tasks/Done undated.md': '---\ntitle: Done undated\nstatus: done\ntype: task\n---\n',
  });
  await nav(page, 'Tasks').click(); // opens on the Today view, which has no place for an undated task
  await page.getByRole('tab', { name: 'Board' }).click();
  await expect(page.locator('.hub-col[data-col="todo"] .hub-card', { hasText: 'Open one' })).toBeVisible();
  await expect(page.locator('.hub-col[data-col="done"] .hub-card', { hasText: 'Done undated' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  const xs = await page.locator('.hub-col').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(xs).toHaveLength(4);
  expect(new Set(xs).size).toBe(1); // one column, not a 2 by 2 grid
  const w = await page.locator('.hub-col[data-col="todo"]').evaluate((e) => e.getBoundingClientRect().width);
  expect(w).toBeGreaterThan(300);
});
