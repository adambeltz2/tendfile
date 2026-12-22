import { expect, test } from '@playwright/test';
import { goTo, noteItem, openVault } from './helpers';

const FILES = { 'Alpha.md': '# Alpha\n\nfirst\n', 'Beta.md': '# Beta\n\nsecond\n', 'Gamma.md': '# Gamma\n\nthird\n' };

test.describe('on a phone', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
  });

  test('the Notes tab shows the list first, with the last note on top as Continue', async ({ page }) => {
    await openVault(page, FILES);
    await goTo(page, 'Notes');
    // Nothing was opened before, so there is nothing to continue yet.
    await expect(page.locator('.continue-note')).toHaveCount(0);
    await (await noteItem(page, 'Beta')).first().click();
    await expect(page.locator('.cm-content')).toContainText('second');
    await goTo(page, 'Home');
    await goTo(page, 'Notes');
    await expect(page.locator('.cm-content')).toHaveCount(0); // not the last note full screen
    await expect(page.locator('#note-list')).toBeVisible();
    await expect(page.locator('.continue-note')).toBeVisible();
    await expect(page.locator('.continue-note')).toContainText('Beta');
    // The list is under it, and one tap resumes.
    const c = await page.locator('.continue-note').boundingBox();
    const l = await page.locator('#note-filter').boundingBox();
    expect(c?.y ?? 0).toBeLessThan(l?.y ?? 0);
    await page.locator('.continue-note').click();
    await expect(page.locator('.cm-content')).toContainText('second');
    await expect(page.locator('.continue-note')).toHaveCount(0); // it is open now
  });

  test('tapping Notes while a note is open goes back to the list, and the edit is kept', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await goTo(page, 'Notes');
    await (await noteItem(page, 'Alpha')).first().click();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' more words');
    await goTo(page, 'Notes');
    await expect(page.locator('.cm-content')).toHaveCount(0);
    await expect(page.locator('.continue-note')).toContainText('Alpha');
    await expect
      .poll(async () => {
        const { readFileOrEmpty } = await import('./helpers');
        return readFileOrEmpty(page, dir, 'Alpha.md');
      })
      .toContain('more words');
  });
});

test('on a wide screen the Notes tab opens the list with the last note as Continue', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openVault(page, FILES);
  await goTo(page, 'Notes');
  await (await noteItem(page, 'Beta')).first().click();
  await goTo(page, 'Home');
  await goTo(page, 'Notes');
  await expect(page.locator('.cm-content')).toHaveCount(0);
  await expect(page.locator('#note-list')).toBeVisible();
  await expect(page.locator('.continue-note')).toContainText('Beta');
  await page.locator('.continue-note').click();
  await expect(page.locator('.cm-content')).toContainText('second');
});
