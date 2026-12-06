import { expect, test, type Page } from '@playwright/test';
import { nav, openVault, readFile, writeFileExternally } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

async function openNoteInEditor(page: Page, title: string): Promise<void> {
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: title }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
}

test.describe('coming back to a note that was open in another tab', () => {
  test('a note that changed elsewhere is brought up to date as soon as the tab is visible again, without waiting for a rescan', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Original' });
    await openNoteInEditor(page, 'n');
    await writeFileExternally(page, dir, 'n.md', 'Changed on another device');
    // The folder was scanned a moment ago, so the old code skipped everything for 30 seconds and a phone only fires visibilitychange.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('.cm-content')).toContainText('Changed on another device');
    await expect(page.locator('#note-status')).toHaveText('Updated from disk');
    await expect(page.locator('#note-banner .notice.err')).toHaveCount(0);
  });

  test('the same on a window focus event', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Original' });
    await openNoteInEditor(page, 'n');
    await writeFileExternally(page, dir, 'n.md', 'Changed again');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('.cm-content')).toContainText('Changed again');
  });

  test('a file that was only touched (same text, new modified time) does not stop you saving: no prompt, and your edit is written', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Original' });
    await openNoteInEditor(page, 'n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await writeFileExternally(page, dir, 'n.md', 'Original'); // a sync tool re-wrote it unchanged
    await page.keyboard.type(' plus my edit');
    await expect.poll(() => readFile(page, dir, 'n.md')).toBe('Original plus my edit');
    await expect(page.locator('#note-banner .notice.err')).toHaveCount(0);
    await expect(page.locator('#note-status')).toHaveText('Saved');
  });

  test('a file that really changed still stops the save and is not overwritten', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Original' });
    await openNoteInEditor(page, 'n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await writeFileExternally(page, dir, 'n.md', 'Changed for real');
    await page.keyboard.type(' plus my edit');
    await expect(page.locator('#note-banner')).toContainText('changed on disk');
    expect(await readFile(page, dir, 'n.md')).toBe('Changed for real');
  });
});

test('coming back with no note open does nothing and shows no error', async ({ page }) => {
  await openVault(page, { 'n.md': 'Original' });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('.cm-content')).toHaveCount(0);
  await expect(page.locator('.notice.err')).toHaveCount(0);
});
