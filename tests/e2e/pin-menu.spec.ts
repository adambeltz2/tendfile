import { expect, test, type Page } from '@playwright/test';
import { nav, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const FILES = {
  'a.md': '---\ntitle: Alpha plan\ntype: note\npinned: true\n---\nBody of alpha\n',
  'meet/b.md': '---\ntitle: Weekly sync\ntype: meeting\ndate: 2026-12-01\npinned: true\n---\nBody of sync\n',
  'c.md': '---\ntitle: Gamma\ntype: note\ntags: [launch]\n---\nNot pinned\n',
};

const bookmark = (page: Page) => page.locator('header.bar').getByRole('button', { name: 'Pinned', exact: true });
const menu = (page: Page) => page.locator('.pin-menu');

test.describe('the header bookmark menu', () => {
  test('lists the pinned notes with one click to open each, and closes after choosing', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await expect(menu(page)).toHaveCount(0);
    await bookmark(page).click();
    await expect(bookmark(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(menu(page).locator('.menu-head')).toContainText('Pinned notes');
    await expect(menu(page).getByRole('menuitem')).toHaveText(['Alpha plan', 'Weekly sync']);
    await expect(menu(page)).not.toContainText('Gamma');
    await menu(page).getByRole('menuitem', { name: 'Weekly sync' }).click();
    await expect(page.locator('#note-title')).toHaveValue('Weekly sync');
    await expect(menu(page)).toHaveCount(0);
  });

  test('works from any screen, and Escape or a click elsewhere closes it', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await nav(page, 'Tasks').click();
    await bookmark(page).click();
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await bookmark(page).click();
    await expect(menu(page)).toBeVisible();
    await page.locator('.nav').click({ position: { x: 2, y: 2 } });
    await expect(menu(page)).toHaveCount(0);
  });

  test('shows the searches pinned to Home under the notes and runs one', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await nav(page, 'Search').click();
    await page.locator('#search-q').fill('tag:launch');
    await page.locator('#search-pin').click();
    await expect(page.locator('#search-pin')).toHaveAttribute('aria-pressed', 'true');
    await nav(page, 'Home').click();
    await bookmark(page).click();
    await expect(menu(page).locator('.menu-head')).toHaveText([/^Pinned notes\s*2$/, /^Saved searches\s*1$/]);
    await menu(page).getByRole('menuitem', { name: 'tag:launch' }).click();
    await expect(page.locator('#search-q')).toHaveValue('tag:launch');
    await expect(menu(page)).toHaveCount(0);
  });

  test('says how to pin when nothing is pinned', async ({ page }) => {
    await openVault(page, { 'c.md': '---\ntitle: Gamma\ntype: note\n---\nx\n' }, true, 'home');
    await bookmark(page).click();
    await expect(menu(page)).toContainText('Nothing pinned yet');
    await expect(menu(page).getByRole('menuitem')).toHaveCount(0);
  });

  test('the ⋯ menu and the bookmark menu are never open together', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await bookmark(page).click();
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(menu(page)).toHaveCount(0);
    await expect(page.locator('.hdr-menu')).toBeVisible();
  });
});
