import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault } from './helpers';

const FILES: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Website relaunch\nactive: true\n---\n# Website relaunch\n',
  'projects/site/Launch checklist.md': '---\nproject: Website relaunch\n---\n# Launch checklist\n',
  'projects/site/Folder only.md': '# Folder only\n', // in the project's folder but does not name it
  'meetings/Kickoff.md': '---\ntype: meeting\nproject: Website relaunch\n---\n# Kickoff\n',
  'notes/Unrelated.md': '# Unrelated\n',
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await openVault(page, FILES);
});

test('Search: project: finds the notes that name the project, wherever they sit, and not one that is only in its folder', async ({ page }) => {
  await nav(page, 'Search').click();
  await page.locator('#search-q').fill('project:"Website relaunch"');
  const res = page.locator('#search-results .res');
  await expect(res).toHaveCount(3);
  await expect(page.locator('#search-results')).toContainText('Kickoff');
  await expect(page.locator('#search-results')).toContainText('Launch checklist');
  await expect(page.locator('#search-results')).not.toContainText('Unrelated');
  await expect(page.locator('#search-results')).not.toContainText('Folder only');
  await res.filter({ hasText: 'Kickoff' }).locator('.res-btn').click(); // a result opens
  await expect(page.locator('.cm-content')).toContainText('Kickoff');
});

test('the Notes list filter understands project: and still matches plain text', async ({ page }) => {
  await nav(page, 'Notes').click();
  await (await noteItem(page, /Unrelated/)).first().waitFor();
  await page.locator('#note-filter').fill('project:"Website relaunch"');
  await expect(page.locator('.note-item', { hasText: 'Kickoff' })).toHaveCount(1);
  await expect(page.locator('.note-item', { hasText: 'Launch checklist' })).toHaveCount(1);
  await expect(page.locator('.note-item', { hasText: 'Unrelated' })).toHaveCount(0);
  await expect(page.locator('.note-item', { hasText: 'Folder only' })).toHaveCount(0);
  await page.locator('#note-filter').fill('project:"Website relaunch" kick');
  await expect(page.locator('.note-item')).toHaveCount(1);
  await page.locator('#note-filter').fill('unrel');
  await expect(page.locator('.note-item', { hasText: 'Unrelated' })).toHaveCount(1);
});
