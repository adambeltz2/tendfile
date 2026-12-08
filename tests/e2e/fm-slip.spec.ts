import { expect, test } from '@playwright/test';
import { listFiles, nav, noteItem, openVault, readFile, readFileOrEmpty, listReady, settled } from './helpers';

const listMeetings = async (page: import('@playwright/test').Page, dir: string): Promise<string[]> =>
  (await listFiles(page, dir)).filter((f) => f.startsWith('meetings/'));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const SLIPPED = '---\ntitle: Weekly PMO\ntype: meeting\ndate: 2026-11-30\npeople: []\nseries:HJ-SI-PMO-Weekly\ntags: [meeting]\n---\n\nBody\n';

test('a missing space after a colon is read as meant, shown in Properties, and fixed with one click', async ({ page }) => {
  const dir = await openVault(page, { 'm.md': SLIPPED });
  await nav(page, 'Notes').click();
  await (await noteItem(page, /^Weekly PMO$/)).first().click();
  await expect(page.locator('#prop-series')).toHaveValue('HJ-SI-PMO-Weekly');
  const notice = page.locator('#note-side .notice.err');
  await expect(notice).toContainText('needs a space after the colon');
  await expect(notice).toContainText('series: HJ-SI-PMO-Weekly');
  await page.getByRole('button', { name: 'Add the missing space' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator('#prop-series')).toHaveValue('HJ-SI-PMO-Weekly');
  await expect.poll(() => readFileOrEmpty(page, dir, 'm.md')).toBe(SLIPPED.replace('series:HJ', 'series: HJ'));
});

test('series: offers the recurring meetings already named, even with spaces in them', async ({ page }) => {
  await openVault(page, {
    'a.md': '---\ntitle: First\ntype: meeting\nseries: Leadership sync\n---\nx\n',
    'b.md': '---\ntitle: Second\ntype: meeting\nseries: HJ weekly\n---\nx\n',
    'c.md': '---\ntitle: Third\ntype: meeting\nseries: \n---\nx\n',
  });
  await nav(page, 'Notes').click();
  await (await noteItem(page, /^Third$/)).first().click();
  await page.locator('.cm-content').getByText('series:').click(); // the frontmatter is open when a note opens
  await page.keyboard.press('End');
  await page.keyboard.type('Lead');
  const tip = page.locator('.cm-tooltip-autocomplete');
  await expect(tip).toContainText('Leadership sync');
  await expect(tip).not.toContainText('HJ weekly');
  await listReady(page);
  await settled(page); // the list is drawn again after the autosave adds what was typed
  await page.keyboard.press('ArrowDown');
  await expect(tip.locator('[aria-selected=true]')).toContainText('Leadership sync');
  await page.keyboard.press('Enter');
  await expect(page.locator('.cm-content')).toContainText('series: Leadership sync');
});

test('the New meeting form has a Series field that offers the recurring meetings you have, and writes it', async ({ page }) => {
  const dir = await openVault(page, {
    'a.md': '---\ntitle: First\ntype: meeting\nseries: Leadership sync\n---\nx\n',
    'b.md': '---\ntitle: Second\ntype: meeting\nseries: HJ weekly\n---\nx\n',
  });
  await page.getByRole('button', { name: '+ New' }).click();
  await page.locator('.menu-item[data-tpl="Meeting"]').click();
  await page.locator('#tpl-title').fill('Sync');
  await expect(page.locator('#tpl-series')).toBeVisible();
  await expect(page.locator('label[for="tpl-series"]')).toContainText('Series');
  await page.locator('#tpl-series').fill('Lead');
  const tip = page.locator('.suggest');
  await expect(tip).toContainText('Leadership sync');
  await expect(tip).not.toContainText('HJ weekly');
  await tip.getByText('Leadership sync').click();
  await expect(page.locator('#tpl-series')).toHaveValue('Leadership sync');
  await expect(page.locator('.modal pre, .modal .preview').first()).toContainText('series: Leadership sync');
  await page.getByRole('button', { name: 'Create file' }).click();
  await expect.poll(async () => (await listMeetings(page, dir)).find((f) => /Sync\.md$/.test(f)) ?? '').not.toBe('');
  const file = (await listMeetings(page, dir)).find((f) => /Sync\.md$/.test(f)) as string;
  expect(await readFile(page, dir, file)).toContain('series: Leadership sync');
});
