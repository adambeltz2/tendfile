import { expect, test } from '@playwright/test';
import { nav, openVault } from './helpers';

test('the note does not jump as the save status changes while you type, at any width', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'n.md': 'Some text\n' });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'n' }).first().click();
  await expect(page.locator('.cm-content')).toBeVisible();
  // The status is not in the row of buttons, where its longer words wrapped the row.
  await expect(page.locator('.ed-actions #note-status')).toHaveCount(0);
  await expect(page.locator('#note-status')).toBeVisible();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  for (const width of [900, 1000, 1100, 1200, 1280, 1400]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator('#note-status')).toHaveText('Saved');
    const top = async () => (await page.locator('.cm-content').boundingBox())!.y;
    const still = await top();
    await page.keyboard.type('x');
    await expect(page.locator('#note-status')).toHaveText('Unsaved changes');
    expect(await top(), `at ${width}px while unsaved`).toBe(still);
    await expect(page.locator('#note-status')).toHaveText('Saved');
    expect(await top(), `at ${width}px once saved`).toBe(still);
  }
});
