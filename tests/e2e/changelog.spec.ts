import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openVault } from './helpers';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string;

test('the footer opens What is new, by version without dates, and links to GitHub', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'a.md': '# A\n' });
  const foot = page.locator('.foot');
  await expect(foot.getByRole('link', { name: 'GitHub' })).toHaveAttribute('target', '_blank');
  // Every footer link opens a new tab. What is new is the app's own page, so it works before a folder is open.
  for (const name of ['What is new', 'GitHub']) await expect(foot.getByRole('link', { name })).toHaveAttribute('target', '_blank');
  await expect(foot.getByRole('link', { name: 'What is new' })).toHaveAttribute('rel', /noopener/);
  const [popup] = await Promise.all([page.waitForEvent('popup'), foot.getByRole('link', { name: 'What is new' }).click()]);
  await popup.waitForLoadState();
  await expect(popup.locator('.title')).toHaveText('What is new');
  await expect(popup.getByRole('link', { name: 'Open tendfile' })).toBeVisible();
  await expect(popup.locator('.meta').first()).toContainText(/^tendfile v\d+\.\d+\.\d+/); // the version is at the top of this page
  await popup.close();
  await page.goto('/?go=changelog');
  await expect(page.locator('.title')).toHaveText('What is new'); // the same page, opened directly
  await expect(page.locator('.changelog h2, .changelog h1').nth(1)).toContainText(/^\d+\.\d+\.\d+$/);
  expect(await page.locator('.changelog h2:not(.title), .changelog h1').allInnerTexts()).not.toContain(expect.stringMatching(/\d{4}-\d{2}-\d{2}/));
  await expect(page.locator('.changelog a[href*="silverbullet"]')).toHaveAttribute('target', '_blank');
  await expect(page.locator('.changelog a', { hasText: 'Full change log on GitHub' })).toHaveAttribute('target', '_blank');
});

test('the ⋯ menu shows the current version and opens What is new in a new tab', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'a.md': '# A\n' });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const link = page.locator('.hdr-menu').getByRole('menuitem', { name: new RegExp(`tendfile v${version.replace(/\./g, '\\.')}`) });
  await expect(link).toBeVisible();
  await expect(link).toContainText('What is new');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  await popup.waitForLoadState();
  await expect(popup.locator('.title')).toHaveText('What is new');
  await expect(page.locator('.hdr-menu')).toHaveCount(0); // choosing it closes the menu
});

test('on a phone the More sheet shows the current version', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await openVault(page, { 'a.md': '# A\n' });
  await page.getByRole('button', { name: /^More/ }).click();
  await expect(page.locator('.more-sheet [data-version]')).toHaveText(`tendfile v${version}`);
});
