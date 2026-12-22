import { expect, test, type Page } from '@playwright/test';
import { nav, openVault } from './helpers';

const FILES: Record<string, string> = {
  'alpha.md': '---\ntitle: Alpha\ntype: note\n---\nFirst note\n',
  'sub folder/Beta #1.md': '---\ntitle: Beta\ntype: note\n---\nSecond note\n',
  'gamma.md': '---\ntitle: Gamma\ntype: note\n---\nThird note\n',
};

const hash = (page: Page): Promise<string> => page.evaluate(() => location.hash);
const openFromList = async (page: Page, title: string): Promise<void> => {
  // With a note open the list is beside it on a wide screen; the Notes tab would close the note first.
  if (!(await page.locator('#note-list').isVisible())) await nav(page, 'Notes').click();
  const item = page.locator('.note-item', { hasText: title }).first();
  await item.click();
  await expect(page.locator('#note-title')).toHaveValue(title);
};

test.describe('the address bar names the note', () => {
  test('opening a note puts it in the address, and Back and Forward step through the notes', async ({ page }) => {
    await page.goto('/');
    await openVault(page, FILES);
    expect(await hash(page)).toBe('');
    await openFromList(page, 'Alpha');
    await expect.poll(() => hash(page)).toBe('#/note/alpha.md');
    await openFromList(page, 'Beta');
    await expect.poll(() => hash(page)).toBe('#/note/sub%20folder/Beta%20%231.md');
    await page.goBack();
    await expect(page.locator('#note-title')).toHaveValue('Alpha');
    expect(await hash(page)).toBe('#/note/alpha.md');
    await page.goForward();
    await expect(page.locator('#note-title')).toHaveValue('Beta');
    expect(await hash(page)).toBe('#/note/sub%20folder/Beta%20%231.md');
  });

  test('leaving the notes clears the address, and Back brings the note back', async ({ page }) => {
    await page.goto('/');
    await openVault(page, FILES);
    await openFromList(page, 'Gamma');
    await expect.poll(() => hash(page)).toBe('#/note/gamma.md');
    await nav(page, 'Tasks').click();
    await expect.poll(() => hash(page)).toBe('');
    await page.goBack();
    await expect(page.locator('#note-title')).toHaveValue('Gamma');
    expect(await hash(page)).toBe('#/note/gamma.md');
  });

  test('an address in the bar when the page loads opens that note once the folder is open', async ({ page }) => {
    await page.goto('/#/note/sub%20folder/Beta%20%231.md');
    await openVault(page, FILES, true, 'home'); // the helper's usual hop to Today would race the note opening
    await expect(page.locator('#note-title')).toHaveValue('Beta');
    await expect(page.locator('.cm-content')).toContainText('Second note');
    expect(await hash(page)).toBe('#/note/sub%20folder/Beta%20%231.md');
  });

  test('an address for a note this folder does not have is dropped, and the app opens as usual', async ({ page }) => {
    await page.goto('/#/note/nope.md');
    await openVault(page, FILES, true, 'home');
    await expect(page.locator('.hdr, header').first()).toBeVisible();
    await expect.poll(() => hash(page)).toBe('');
    await expect(page.locator('#note-title')).toHaveCount(0);
  });
});
