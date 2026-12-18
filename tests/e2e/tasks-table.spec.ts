import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, openViewMenu, openVault } from './helpers';

const FILES: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Website relaunch\ntype: project\nactive: true\n---\nx\n',
  'projects/site/tasks/Write copy.md': `---\ntitle: Write copy that is quite long indeed so that it would need more than one line in a narrow list\nstatus: doing\ntype: task\ndue: ${localDate(-2)}\nproject: site\npeople: [dana]\ntags: [web]\n---\n`,
  'projects/site/tasks/Ship.md': `---\ntitle: Ship it\nstatus: todo\ntype: task\ndue: ${localDate(4)}\nproject: site\n---\n`,
  'projects/lab/index.md': '---\ntitle: Home Lab\ntype: project\nactive: true\n---\nx\n',
  'projects/lab/tasks/Rack.md': '---\ntitle: Rack the server\nstatus: todo\ntype: task\nproject: lab\npeople: [sam]\n---\n',
};

test.beforeEach(async ({ page }) => {
  // Cards are the default on a wide screen; this file is about the Compact table.
  await page.addInitScript(() => localStorage.setItem('plainfile-task-density', 'compact'));
  await page.goto('/');
});

async function tasks(page: Page): Promise<void> {
  await openVault(page, FILES);
  await nav(page, 'Tasks').click();
}

test.describe('Tasks on a wide screen: the filters panel, a table, and a short top', () => {
  test('Search and quick add sit side by side across the top, with a count; the tabs and View share the next line', async ({ page }) => {
    await tasks(page);
    await expect(page.locator('.fpane')).toBeVisible();
    const top = page.locator('.hub-topbar');
    await expect(top.locator('#hub-q')).toBeVisible();
    await expect(top.locator('form.quick.topadd input')).toBeVisible();
    await expect(top.locator('#hub-count')).toHaveText(/^\d+ of \d+$/);
    const row = page.locator('.tabsrow');
    await expect(row.locator('.tabs')).toBeVisible();
    await expect(row.locator('.hub-viewmenu')).toBeVisible();
    await expect(row.locator('#hub-q')).toHaveCount(0);
    await expect(page.locator('.tab-link')).toHaveCount(0);
    await expect(page.locator('.hub-dash')).toBeHidden(); // the panel has the same counts
    await expect(page.locator('.fpane')).toContainText('Upcoming');
    // Search and the add line share one line, above the tabs.
    const s = await top.locator('#hub-q').boundingBox();
    const f = await top.locator('form.quick.topadd').boundingBox();
    const t = await row.locator('.tabs').boundingBox();
    expect(Math.abs((s?.y ?? 0) - (f?.y ?? 0))).toBeLessThan(12);
    expect((f?.x ?? 0) - ((s?.x ?? 0) + (s?.width ?? 0))).toBeGreaterThan(0);
    expect((t?.y ?? 0) - ((s?.y ?? 0) + (s?.height ?? 0))).toBeGreaterThan(0);
    // And the list starts close to the tabs: the column heads are within 130px of them.
    const head = await page.locator('.thead').boundingBox();
    expect((head?.y ?? 0) - ((t?.y ?? 0) + (t?.height ?? 0))).toBeLessThan(130);
  });

  test('the count follows the search, and says how many of all the tasks are showing', async ({ page }) => {
    await tasks(page);
    const count = page.locator('#hub-count');
    const [shown0, total] = ((await count.textContent()) ?? '').split(' of ').map(Number);
    expect(total).toBeGreaterThan(1);
    await page.locator('#hub-q').fill('Write copy');
    await expect(count).toHaveText(`1 of ${total}`);
    await page.locator('#hub-q').fill('');
    await expect(count).toHaveText(`${shown0} of ${total}`);
  });

  test('the date dashboard is four tiles at the top of the panel: counts, one click to filter, the chosen one inverted', async ({ page }) => {
    await tasks(page);
    const tiles = page.locator('.fpane .pane-dash .tile');
    await expect(tiles).toHaveCount(4);
    await expect(tiles.nth(0)).toContainText('Overdue');
    await expect(tiles.nth(1)).toContainText('Today');
    await expect(tiles.nth(2)).toContainText('Upcoming');
    await expect(tiles.nth(3)).toContainText('No date');
    // Overdue has a heavier border while something is late.
    await expect(tiles.nth(0)).toHaveClass(/hot/);
    // The four date views are no longer also lines in the Show list; All, Inbox and Follow-ups are.
    const show = page.getByRole('group', { name: 'Show' });
    await expect(show.getByRole('button', { name: /^Late\b/ })).toHaveCount(0);
    await expect(show.getByRole('button', { name: /^Inbox\b/ })).toHaveCount(1);
    const late = Number(((await tiles.nth(0).locator('b').textContent()) ?? '0').trim());
    await tiles.nth(0).click();
    await expect(page.locator('.fpane .pane-dash .tile').nth(0)).toHaveClass(/\bon\b/);
    await expect(page.locator('li.trow')).toHaveCount(late);
    await expect(page.locator('li.trow', { hasText: 'Write copy' })).toHaveCount(1); // 2d late
  });

  test('rows are a table with one line each: task, project, who, due', async ({ page }) => {
    await tasks(page);
    await expect(page.locator('.thead')).toContainText('Project');
    const row = page.locator('li.trow', { hasText: 'Write copy' });
    await expect(row).toHaveCount(1);
    await expect(row.locator('.tc').nth(0)).toHaveText('Website relaunch');
    await expect(row.locator('.tc').nth(1)).toHaveText('@dana');
    await expect(row.locator('.due')).toContainText('2d late');
    await expect(row.locator('.tx')).toContainText('#web');
    expect((await row.boundingBox())?.height ?? 999).toBeLessThan(40); // one line, however long the title
    await expect(row.locator('.tt')).toHaveAttribute('title', /quite long indeed/);
  });

  test('a late badge is shown whole, not cut off', async ({ page }) => {
    await tasks(page);
    const r = page.locator('li.trow', { hasText: 'Write copy' });
    const box = await r.locator('.age').boundingBox();
    const cell = await r.locator('.due').boundingBox();
    // The badge has to sit inside the column and not be clipped. A few pixels of overhang is only the width of the date text on that day and font.
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((cell?.x ?? 0) + (cell?.width ?? 0) + 4);
  });

  test('quick add is in the top bar, above the table, and adds a task', async ({ page }) => {
    await tasks(page);
    const add = page.locator('form.quick.topadd');
    await expect(add).toBeVisible();
    const head = await page.locator('.thead').boundingBox();
    const form = await add.boundingBox();
    expect((form?.y ?? 0) + (form?.height ?? 0)).toBeLessThanOrEqual(head?.y ?? 0);
    await add.locator('input').fill(`Call Dana @dana due:${localDate(2)}`);
    await add.locator('input').press('Enter');
    await expect(page.locator('li.trow', { hasText: 'Call Dana' })).toHaveCount(1);
    await expect(add.locator('input')).toHaveValue('');
  });

  test('what is typed in the add row is kept when a group is folded or unfolded', async ({ page }) => {
    await tasks(page);
    const box = page.locator('form.quick.topadd input');
    await box.fill('Half a thought');
    await page.locator('.hub-group .grp').first().click();
    await expect(box).toHaveValue('Half a thought');
  });

  test('inside one project there is no Project column and no add line, but Search and the count stay (the + Task button is there)', async ({ page }) => {
    await tasks(page);
    await page
      .getByRole('group', { name: 'Show' })
      .getByRole('button', { name: /^All\b/ })
      .first()
      .click();
    await page
      .locator('.fpane')
      .getByRole('button', { name: /Website relaunch/ })
      .click();
    await expect(page.locator('.thead')).not.toContainText('Project');
    await expect(page.locator('form.quick.topadd')).toHaveCount(0);
    await expect(page.locator('.hub-topbar #hub-q')).toBeVisible();
    await expect(page.locator('#hub-count')).toHaveText(/^\d+ of \d+$/);
    await expect(page.locator('li.trow')).toHaveCount(2);
  });

  test('Detailed rows brings the longer rows back', async ({ page }) => {
    await tasks(page);
    await openViewMenu(page);
    await page.locator('#hub-detailed').check();
    await expect(page.locator('li.trow')).toHaveCount(0);
    await expect(page.locator('li.task.simple, li.task').first()).toBeVisible();
    await expect(page.locator('.thead')).toHaveCount(0);
  });

  test('a row still opens its task, in a wider detail pane that leaves the title room', async ({ page }) => {
    await tasks(page);
    await page.locator('li.trow', { hasText: 'Ship it' }).click();
    const pane = (await page.locator('.hub-status.has-editor').boundingBox())?.width ?? 0;
    expect(pane).toBeGreaterThan(440);
    await expect(page.locator('li.trow', { hasText: 'Ship it' }).locator('.tc:not(.due)').first()).toBeHidden();
    const title = (await page.locator('li.trow', { hasText: 'Ship it' }).locator('.tt').boundingBox())?.width ?? 0;
    expect(title).toBeGreaterThan(150);
  });

  test('with the panel folded, small count pills come back above the table', async ({ page }) => {
    await tasks(page);
    await expect(page.locator('.hub-dash')).toBeHidden();
    await page.getByRole('button', { name: 'Hide the filters panel' }).click();
    await expect(page.locator('.hub-dash')).toBeVisible();
    await expect(page.locator('.hub-dash .cell').first()).toContainText('Overdue');
    const h = (await page.locator('.hub-dash').boundingBox())?.height ?? 999;
    expect(h).toBeLessThan(40);
    // The list takes the room the panel left, instead of staying in a narrow first column.
    expect((await page.locator('.hub-main').boundingBox())?.width ?? 0).toBeGreaterThan(700);
  });

  test('a phone keeps its layout: count tiles, short rows, the Filters button', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await tasks(page);
    await expect(page.locator('li.trow')).toHaveCount(0);
    await expect(page.locator('.hub-dash')).toBeVisible();
    await expect(page.locator('.hub-filterbtn')).toBeVisible();
    await expect(page.locator('.hub-topbar')).toHaveCount(0);
    await expect(page.locator('.pane-dash')).toHaveCount(0);
  });
});
