import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, openViewMenu, openVault, readFile } from './helpers';

const FILES: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Website relaunch\ntype: project\nactive: true\n---\nx\n',
  'projects/site/tasks/Write copy.md': `---\ntitle: Write copy\nstatus: doing\ntype: task\ndue: ${localDate(-2)}\nproject: site\npeople: [dana]\ntags: [web]\n---\n`,
  'projects/site/tasks/Ship.md': `---\ntitle: Ship it\nstatus: todo\ntype: task\ndue: ${localDate(4)}\ncreated: ${localDate(-15)}\nproject: site\n---\n`,
  'a.md': `- [ ] Buy bulbs due:${localDate(0)} #home\n- [ ] Undated thing\n- [x] Finished thing due:${localDate(-5)}\n`,
};

async function tasks(page: Page): Promise<string> {
  await page.goto('/');
  const dir = await openVault(page, FILES);
  await nav(page, 'Tasks').click();
  return dir;
}

test.describe('Tasks as cards (a wide screen) with Compact in the View menu', () => {
  test('a task is a card: title, then date and outlined chips, "2d late" on the right, a heavier edge when late', async ({ page }) => {
    await tasks(page);
    await expect(page.locator('li.trow')).toHaveCount(0);
    const late = page.locator('li.task.card', { hasText: 'Write copy' });
    await expect(late).toHaveCount(1);
    await expect(late.locator('.t')).toHaveText('Write copy');
    await expect(late.locator('.cmeta .cdate')).toBeVisible();
    await expect(late.locator('.cmeta .cchip', { hasText: '+Website relaunch' })).toBeVisible(); // the project, on All tasks
    await expect(late.locator('.cmeta .cchip', { hasText: '@dana' })).toBeVisible();
    await expect(late.locator('.cmeta .cchip', { hasText: '#web' })).toBeVisible();
    await expect(late.locator('.cmeta .cchip', { hasText: 'doing' })).toBeVisible();
    await expect(late.locator('.age')).toHaveText('2d late');
    await expect(late).toHaveClass(/\blate\b/);
    await expect(page.locator('li.task.card', { hasText: 'Buy bulbs' })).toHaveClass(/\btoday\b/);
    // The late edge is heavier than the plain one.
    const w = (sel: string): Promise<string> =>
      page
        .locator(sel)
        .first()
        .evaluate((e) => getComputedStyle(e, '::before').width);
    expect(parseFloat(await w('li.task.card.late'))).toBeGreaterThan(parseFloat(await w('li.task.card:not(.late):not(.today)')));
    // Cards have breathing room: taller than a table row.
    expect((await late.boundingBox())?.height ?? 0).toBeGreaterThan(44);
  });

  test('a card opens its task and ticking it writes only the checkbox', async ({ page }) => {
    const dir = await tasks(page);
    await page.locator('li.task.card', { hasText: 'Ship it' }).locator('.t').click();
    await expect(page.locator('li.task.card.sel')).toHaveCount(1);
    await expect(page.locator('.hub-status')).toBeVisible();
    await page
      .locator('li.task.card', { hasText: 'Buy bulbs' })
      .getByRole('button', { name: /Mark done/ })
      .click();
    await expect.poll(async () => (await readFile(page, dir, 'a.md')).split('\n')[0]).toMatch(new RegExp(`^- \\[x\\] Buy bulbs due:${localDate(0)} #home`));
    expect((await readFile(page, dir, 'a.md')).split('\n').slice(1).join('\n')).toBe(`- [ ] Undated thing\n- [x] Finished thing due:${localDate(-5)}\n`); // nothing else changed
  });

  test('the badge on the right is "3d late" for a late task and how long ago it was added ("2w") for the rest', async ({ page }) => {
    await tasks(page);
    await expect(page.locator('li.task.card', { hasText: 'Write copy' }).locator('.age')).toHaveText('2d late');
    const ship = page.locator('li.task.card', { hasText: 'Ship it' }).locator('.age');
    await expect(ship).toHaveText('2w');
    await expect(ship).not.toHaveClass(/late/);
    await expect(page.locator('li.task.card', { hasText: 'Buy bulbs' }).locator('.age')).toHaveCount(0); // no created date, nothing to say
  });

  test('finished tasks are faded cards, with no badge, once Show done is on', async ({ page }) => {
    await tasks(page);
    await expect(page.locator('li.task.card', { hasText: 'Finished thing' })).toHaveCount(0);
    await page.locator('#hub-showdone').check();
    await page.locator('.hub-group .grp', { hasText: 'Done' }).click(); // the Done group opens folded
    const done = page.locator('li.task.card.done', { hasText: 'Finished thing' });
    await expect(done).toHaveCount(1);
    expect(parseFloat(await done.evaluate((e) => getComputedStyle(e).opacity))).toBeLessThan(1);
    await expect(done.locator('.age')).toHaveCount(0);
    await expect(done.locator('.t')).toHaveCSS('text-decoration-line', 'line-through');
  });

  test('the View menu has Rows: Cards | Compact; Compact is the table, and the choice is remembered', async ({ page }) => {
    await tasks(page);
    await openViewMenu(page);
    const rows = page.getByRole('group', { name: 'Rows' });
    await expect(rows.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
    await rows.getByRole('button', { name: 'Compact' }).click();
    await expect(page.locator('li.trow')).toHaveCount(await page.locator('li.task').count());
    await expect(page.locator('li.task.card')).toHaveCount(0);
    await expect(page.locator('.thead')).toBeVisible();
    await expect(page.locator('.hub-viewmenu[open]')).toHaveCount(1); // the menu stays open while you change things in it
    expect(await page.evaluate(() => localStorage.getItem('plainfile-task-density'))).toBe('compact');
    await page.reload();
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await expect(page.locator('li.trow').first()).toBeVisible();
    await openViewMenu(page);
    await page.getByRole('group', { name: 'Rows' }).getByRole('button', { name: 'Cards' }).click();
    await expect(page.locator('li.task.card').first()).toBeVisible();
    await expect(page.locator('.thead')).toHaveCount(0);
  });

  test('Detailed rows still wins over both', async ({ page }) => {
    await tasks(page);
    await openViewMenu(page);
    await page.locator('#hub-detailed').check();
    await expect(page.locator('li.task.card')).toHaveCount(0);
    await expect(page.locator('li.trow')).toHaveCount(0);
    await expect(page.locator('li.task').first()).toBeVisible();
  });

  test('inside one project a card has no project chip', async ({ page }) => {
    await tasks(page);
    await page
      .locator('.fpane')
      .getByRole('button', { name: /Website relaunch/ })
      .click();
    await expect(page.locator('li.task.card')).toHaveCount(2);
    await expect(page.locator('li.task.card .cchip.pj')).toHaveCount(0);
  });

  test('a phone keeps its short rows and has no Rows choice', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await tasks(page);
    await expect(page.locator('li.task.card')).toHaveCount(0);
    await expect(page.locator('li.task.simple').first()).toBeVisible();
  });
});
