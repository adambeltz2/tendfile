import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES = { 'a.md': '# Alpha\nalpha text\n', 'b.md': '# Beta\nbeta text\n', 'c.md': '# Gamma\ngamma text\n', 'd.md': '# Delta\ndelta text\n' };

async function openIn(page: Page, title: string): Promise<void> {
  await (await noteItem(page, title)).click();
  await expect(page.locator('.cm-content')).toContainText(`${title.toLowerCase()} text`);
}

const prev = (page: Page) => page.getByRole('button', { name: 'Previous note' });
const next = (page: Page) => page.getByRole('button', { name: 'Next note' });

test.describe('step back and forward through the notes you opened', () => {
  test('Alt+Left and Alt+Right (and the ‹ › buttons) go back and forward, and the ends are disabled', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await nav(page, 'Notes').click();
    await openIn(page, 'Alpha');
    await expect(prev(page)).toBeDisabled();
    await expect(next(page)).toBeDisabled();
    await openIn(page, 'Beta');
    await openIn(page, 'Gamma');
    await expect(prev(page)).toBeEnabled();
    await expect(next(page)).toBeDisabled();

    await page.locator('.cm-content').click();
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(page.locator('.cm-content')).toContainText('beta text');
    await expect(next(page)).toBeEnabled();
    await prev(page).click();
    await expect(page.locator('.cm-content')).toContainText('alpha text');
    await expect(prev(page)).toBeDisabled();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Alt+ArrowRight');
    await expect(page.locator('.cm-content')).toContainText('beta text');
    await next(page).click();
    await expect(page.locator('.cm-content')).toContainText('gamma text');
    await expect(next(page)).toBeDisabled();
  });

  test('opening a note part way back drops what was ahead', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await nav(page, 'Notes').click();
    await openIn(page, 'Alpha');
    await openIn(page, 'Beta');
    await openIn(page, 'Gamma');
    await prev(page).click();
    await prev(page).click();
    await expect(page.locator('.cm-content')).toContainText('alpha text');
    await openIn(page, 'Delta');
    await expect(next(page)).toBeDisabled();
    await prev(page).click();
    await expect(page.locator('.cm-content')).toContainText('alpha text');
  });

  test('stepping saves what you typed first and does not move the note in the folder', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await nav(page, 'Notes').click();
    await openIn(page, 'Alpha');
    await openIn(page, 'Beta');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' more');
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(page.locator('.cm-content')).toContainText('alpha text');
    await page.keyboard.press('Alt+ArrowRight');
    await expect(page.locator('.cm-content')).toContainText('beta text more');
  });
});
