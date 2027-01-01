import { expect, test } from '@playwright/test';
import { listFiles, nav, openVault, readFile, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

async function openSettings(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.locator('.hdr-menu').getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
}

test('Week starts on Sunday is written to .tendfile/config.md, shown as the line that changed, changes the Calendar, and Undo removes it', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\nwords\n' });
  await nav(page, 'Calendar').click();
  await expect(page.locator('.cal-h').first()).toHaveText('Mon');
  await openSettings(page);
  expect(await listFiles(page, dir)).toEqual(['a.md']); // opening Settings writes nothing
  await page.getByRole('button', { name: 'Sunday' }).click();
  await expect(page.locator('.diff')).toContainText('weekStart: sunday');
  await expect.poll(() => readFileOrEmpty(page, dir, '.tendfile/config.md')).toMatch(/^---\nweekStart: sunday\n---\n/);
  await nav(page, 'Calendar').click();
  await expect(page.locator('.cal-h').first()).toHaveText('Sun');
  await expect(page.locator('.cal-h').nth(1)).toHaveText('Mon');
  await openSettings(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => listFiles(page, dir)).toEqual(['a.md']);
  await nav(page, 'Calendar').click();
  await expect(page.locator('.cal-h').first()).toHaveText('Mon');
});

test('a setting already in the file is shown as chosen, and changing another leaves the rest of the file alone', async ({ page }) => {
  const cfg = '---\n# mine\nweekStart: sunday\nfuture: keep me\n---\n';
  const dir = await openVault(page, { 'a.md': '# A\nwords\n', '.tendfile/config.md': cfg });
  await openSettings(page);
  await expect(page.getByRole('button', { name: 'Sunday' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '2 seconds' }).click();
  await expect(page.getByRole('button', { name: '2 seconds' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => readFile(page, dir, '.tendfile/config.md')).toBe('---\n# mine\nweekStart: sunday\nfuture: keep me\nautosaveSeconds: 2\n---\n');
});

test('an empty folder shows the first-run card, which writes nothing until a button is pressed; a Welcome note is made and opened, and the card does not come back', async ({
  page,
}) => {
  const dir = await openVault(page, {}, true, 'home');
  const card = page.getByRole('group', { name: 'Set up this folder' });
  await expect(card).toBeVisible();
  expect(await listFiles(page, dir)).toEqual([]);
  await card.getByRole('button', { name: 'Sunday' }).click();
  await expect.poll(() => readFileOrEmpty(page, dir, '.tendfile/config.md')).toContain('weekStart: sunday');
  await card.getByRole('button', { name: 'Add a Welcome note' }).click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'Welcome.md')).toMatch(/^---\ntitle: Welcome\ntype: note\ncreated: \d{4}-\d{2}-\d{2}\n---\n# Welcome/);
  await expect(page.locator('.cm-content')).toContainText('This is a plain markdown file');
  expect(await readFile(page, dir, '.tendfile/config.md')).toContain('setup: done');
  await nav(page, 'Home').click();
  await expect(page.getByRole('group', { name: 'Set up this folder' })).toHaveCount(0);
});

test('Start with an empty folder dismisses the card for good, and a folder with notes never shows it', async ({ page }) => {
  const dir = await openVault(page, {}, true, 'home');
  await page.getByRole('button', { name: 'Start with an empty folder' }).click();
  await expect(page.getByRole('group', { name: 'Set up this folder' })).toHaveCount(0);
  expect(await readFile(page, dir, '.tendfile/config.md')).toContain('setup: done');
  await page.goto('/');
  await openVault(page, { 'a.md': '# A\nwords\n' });
  await expect(page.getByRole('group', { name: 'Set up this folder' })).toHaveCount(0);
});
