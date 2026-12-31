import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { localDate, nav, openVault, readFileOrEmpty } from './helpers';

const FILES = (): Record<string, string> => ({
  'a.md': [
    `- [ ] Send contract due:${localDate(-3)}`,
    `- [ ] Review mapping due:${localDate(0)} @dana`,
    `- [ ] Daily prep due:${localDate(0)}`,
    `- [ ] Sign off rules due:${localDate(2)}`,
    `- [ ] Chase logo status:waiting waiting:${localDate(-4)} @ken due:${localDate(1)}`,
    `- [ ] Later thing due:${localDate(40)}`,
    '',
  ].join('\n'),
});

/** The pop-out window: a second page on the same folder, opened the way the app opens it. */
async function popOut(context: BrowserContext, dir: string): Promise<Page> {
  const po = await context.newPage();
  await po.goto('/?popout=1');
  await po.evaluate(async (d) => {
    const vault = await (await navigator.storage.getDirectory()).getDirectoryHandle(d);
    await window.__plainfile!.openHandle(vault, 'test-vault');
  }, dir);
  return po;
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/');
});

test('the pop-out window has no header or footer: quick add, then Overdue, Today, Waiting on and This week', async ({ page, context }) => {
  const dir = await openVault(page, FILES());
  const po = await popOut(context, dir);
  await po.setViewportSize({ width: 380, height: 760 });
  await expect(po.locator('.popout')).toBeVisible();
  await expect(po.locator('header.bar, nav.nav, footer')).toHaveCount(0);
  await expect(po.locator('#quick-text')).toBeVisible();
  const group = (name: string) => po.locator('.po-group', { has: po.locator('h3', { hasText: new RegExp(`^${name}`) }) });
  await expect(group('Overdue')).toContainText('Send contract');
  await expect(group('Overdue')).toContainText('3d late');
  await expect(group('Today')).toContainText('Review mapping');
  await expect(group('Today')).toContainText('Daily prep');
  await expect(group('Today')).toContainText('@dana');
  await expect(group('Waiting on')).toContainText('@ken');
  await expect(group('Waiting on')).toContainText('4 d');
  await expect(group('Waiting on')).toContainText('follow up');
  await expect(group('This week')).toContainText('Sign off rules');
  await expect(po.locator('.popout')).not.toContainText('Later thing');
  await expect(po).toHaveTitle('Tasks · tendfile');
  await expect.poll(() => po.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('ticking in the pop-out writes the file, and the main window shows it without being touched', async ({ page, context }) => {
  const dir = await openVault(page, FILES());
  await nav(page, 'Tasks').click();
  const po = await popOut(context, dir);
  await po.getByRole('button', { name: 'Mark done: Daily prep' }).click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toContain(`- [x] Daily prep due:${localDate(0)}`);
  // The main window never got focus or a click: it heard the write and read that note again.
  await expect(page.locator('li.task', { hasText: 'Daily prep' })).toHaveCount(0);
});

test('a task added in the pop-out appears in the main window, and one ticked in the main window leaves the pop-out', async ({ page, context }) => {
  const dir = await openVault(page, FILES());
  await nav(page, 'Tasks').click();
  const po = await popOut(context, dir);
  await po.locator('#quick-text').fill('Call Sam due:today');
  await po.locator('#quick-text').press('Enter');
  await expect(po.locator('.po-group', { hasText: 'Today' })).toContainText('Call Sam');
  await expect(page.locator('li.task', { hasText: 'Call Sam' })).toBeVisible();
  await page.getByRole('button', { name: 'Mark done: Review mapping' }).click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toContain(`- [x] Review mapping`);
  await expect(po.locator('.po-group', { hasText: 'Today' })).not.toContainText('Review mapping');
});

test('clicking a title in the pop-out opens that note in the main window', async ({ page, context }) => {
  const dir = await openVault(page, FILES());
  const po = await popOut(context, dir);
  await po.locator('li.task', { hasText: 'Sign off rules' }).locator('.t').click();
  await expect(page.locator('.cm-content')).toContainText('Sign off rules');
});

test('with no main window, a title clicked in the pop-out opens the note in a window of its own', async ({ page, context }) => {
  const dir = await openVault(page, FILES());
  const po = await popOut(context, dir);
  await page.close();
  const opened = context.waitForEvent('page');
  await po.locator('li.task', { hasText: 'Sign off rules' }).locator('.t').click();
  const win = await opened;
  expect(win.url()).toContain('#/note/a.md');
});

test('Pop out this view in the Tasks View menu opens the window, at the size it was left', async ({ page, context }) => {
  await openVault(page, FILES());
  await page.evaluate(() => localStorage.setItem('tendfile:popout-window', JSON.stringify({ width: 520, height: 640 })));
  await nav(page, 'Tasks').click();
  await page.locator('.hub-viewmenu summary').click();
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: /Pop out this view/ }).click();
  const win = await popup;
  expect(win.url()).toContain('popout=1');
  await win.waitForLoadState();
  await expect.poll(() => win.evaluate(() => window.outerWidth)).toBeGreaterThan(450);
});
