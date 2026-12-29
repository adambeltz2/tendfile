import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES = {
  'plan.md': '---\ntitle: Cutover plan\naliases: [go-live plan]\n---\n# Cutover plan\nSteps.\n',
  'weekly.md': '---\ntitle: Weekly\n---\nTalk about the cutover plan on Friday.\nAlready [[Cutover plan]] here.\n',
  'notes.md': 'The go-live plan is late.\r\nSecond line.\r\n',
  'code.md': 'Use `cutover plan` here.\n```\ncutover plan\n```\n',
};

async function openLinks(page: Page): Promise<string> {
  const dir = await openVault(page, FILES, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Cutover plan')).click();
  await page.locator('[data-act="side-tab"][data-tab="links"]').click();
  return dir;
}

test.describe('Mentioned, not linked', () => {
  test('lists the notes that say the name without a link, with the line and the words marked, and writes nothing', async ({ page }) => {
    const dir = await openLinks(page);
    const rows = page.locator('.mentions .mention');
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: 'Weekly' }).locator('mark')).toHaveText('cutover plan');
    await expect(rows.filter({ hasText: 'notes' }).locator('mark')).toHaveText('go-live plan');
    await expect(page.locator('.mentions')).not.toContainText('code');
    expect(await readFile(page, dir, 'weekly.md')).toBe(FILES['weekly.md']);
  });

  test('Make it a link rewrites only that line, shows before and after, and Undo puts it back', async ({ page }) => {
    const dir = await openLinks(page);
    await page
      .locator('.mention', { hasText: 'Weekly' })
      .getByRole('button', { name: /Make it a link/ })
      .click();
    await expect(page.locator('.mention-done')).toContainText('Talk about the [[cutover plan]] on Friday.');
    await expect(page.locator('.mention-done')).toContainText('Talk about the cutover plan on Friday.');
    expect(await readFile(page, dir, 'weekly.md')).toBe(
      '---\ntitle: Weekly\n---\nTalk about the [[cutover plan]] on Friday.\nAlready [[Cutover plan]] here.\n',
    );
    await expect(page.locator('.mentions .mention')).toHaveCount(1);
    await page.locator('.mention-done').getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('.mention-done')).toContainText('Undone');
    expect(await readFile(page, dir, 'weekly.md')).toBe(FILES['weekly.md']);
    await expect(page.locator('.mentions .mention')).toHaveCount(2);
  });

  test('an alias is linked as the alias, and the file keeps its Windows line endings', async ({ page }) => {
    const dir = await openLinks(page);
    await page
      .locator('.mention', { hasText: 'notes' })
      .getByRole('button', { name: /Make it a link/ })
      .click();
    await expect.poll(() => readFile(page, dir, 'notes.md')).toBe('The [[go-live plan]] is late.\r\nSecond line.\r\n');
  });
});
