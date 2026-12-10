import { expect, test } from '@playwright/test';
import { nav, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

/**
 * tendfile has no spell checker of its own: the browser's is switched on for the boxes where a note's name is typed, so a
 * misspelled name is underlined and the browser offers the fix. Chrome's underline cannot be seen from a test, so this checks
 * the setting the browser reads.
 */
test.describe('spell check on names', () => {
  test('the note title box and the Rename name box use the browser spell check, and the note text still does', async ({ page }) => {
    await openVault(page, { 'seperation.md': '# Add Ryan to List for seperation\n\nbody\n' });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: 'seperation' }).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    expect(await page.locator('#note-title').evaluate((el) => (el as HTMLInputElement).spellcheck)).toBe(true);
    expect(await page.locator('.cm-content').evaluate((el) => (el as HTMLElement).spellcheck)).toBe(true);
    await page.keyboard.press('F2');
    await expect(page.locator('#rn-name')).toBeVisible();
    expect(await page.locator('#rn-name').evaluate((el) => (el as HTMLInputElement).spellcheck)).toBe(true);
  });

  test('boxes that take paths or search terms stay off, so they are not underlined', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' });
    await nav(page, 'Notes').click();
    await page.keyboard.press('Control+p');
    expect(await page.locator('#pal-q').evaluate((el) => (el as HTMLInputElement).spellcheck)).toBe(false);
  });
});
