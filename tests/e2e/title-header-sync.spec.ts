import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

test('the title above a note follows the title: line when it is edited in the properties, and editing the box still edits the line', async ({ page }) => {
  const dir = await openVault(page, { 'n.md': '---\ntitle: One\ntype: note\n---\n\nbody\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, /^One$/)).first().click();
  await expect(page.locator('#note-title')).toHaveValue('One');
  await page.locator('.cm-content').getByText('title: One').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('NoteQuest');
  await expect(page.locator('#note-title')).toHaveValue('NoteQuest'); // before any save: the header is not left behind
  await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toContain('title: NoteQuest');
  // Typing in the box is not overwritten while it has focus.
  await page.locator('#note-title').click();
  await page.keyboard.type(' Two');
  await expect(page.locator('#note-title')).toHaveValue('NoteQuest Two');
  await page.keyboard.press('Enter');
  await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toContain('title: NoteQuest Two');
});
