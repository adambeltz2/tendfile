import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault, readFileOrEmpty, listReady, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'projects/transformhj/index.md': '---\ntitle: transformhj\ntype: project\nactive: true\n---\n# transformhj\n',
  'projects/other/index.md': '---\ntitle: Other thing\ntype: project\nactive: true\n---\n# Other\n',
  'meetings/Daily PMO.md': '---\ntitle: Daily PMO\ntype: meeting\nproject: other\n---\n- [ ] Existing item\n',
};

test('typing + on a checkbox line offers the projects, shows a chip, and files the task under that project', async ({ page }) => {
  const dir = await openVault(page, FILES);
  await nav(page, 'Notes').click();
  await (await noteItem(page, /^Daily PMO$/)).first().click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('- [ ] Create a diagram +tr');
  const option = page.locator('.cm-tooltip-autocomplete li', { hasText: 'transformhj' });
  await expect(option).toBeVisible();
  await expect(page.locator('.cm-tooltip-autocomplete li', { hasText: 'other-thing' })).toHaveCount(0); // filtered by what is typed
  await listReady(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => readFileOrEmpty(page, dir, 'meetings/Daily PMO.md')).toContain('- [ ] Create a diagram +transformhj');
  await page.keyboard.type('\n');
  await expect(page.locator('.cm-chip', { hasText: '+transformhj' })).toBeVisible();
  // The task belongs to transformhj although the note is in another project.
  await nav(page, 'Projects').click();
  await page.locator('.pcard', { hasText: 'transformhj' }).locator('.pbtn').click();
  await expect(page.locator('.hub-content')).toContainText('Create a diagram');
  await expect(page.locator('.hub-content')).not.toContainText('Existing item');
  await nav(page, 'Projects').click();
  await page.locator('.pcard', { hasText: 'Other thing' }).locator('.pbtn').click();
  await expect(page.locator('.hub-content')).toContainText('Existing item'); // the note's own project still has its own lines
});

test('+ is not offered on a line that is not a checkbox', async ({ page }) => {
  await openVault(page, FILES);
  await nav(page, 'Notes').click();
  await (await noteItem(page, /^Daily PMO$/)).first().click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\nA plain line +tr');
  await quiet(page, 400); // the list opens a moment after typing, if it is going to
  await expect(page.locator('.cm-tooltip-autocomplete li', { hasText: 'transformhj' })).toHaveCount(0);
});
