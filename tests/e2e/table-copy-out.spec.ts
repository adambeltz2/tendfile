import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFile } from './helpers';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE =
  "---\ntitle: N\n---\nIntro\n\n| TemplateID | Template Name |\n| --- | --- |\n| 84 | MDM_SalesOfficeImport |\n| 62 | **O'Brien** |\n|  | plain |\n\nafter\n";

async function open(page: Page): Promise<string> {
  const dir = await openVault(page, { 'n.md': NOTE }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-table').waitFor();
  return dir;
}

const clip = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());

test.describe('copy a table out', () => {
  test('Copy puts the table on the clipboard as tab-separated text, with the markdown marks taken off', async ({ page }) => {
    const dir = await open(page);
    const btn = page.getByRole('button', { name: 'Copy this table as text for a spreadsheet' });
    await btn.click();
    await expect(btn).toHaveText('Copied');
    expect(await clip(page)).toBe("TemplateID\tTemplate Name\n84\tMDM_SalesOfficeImport\n62\tO'Brien\n\tplain");
    await expect(btn).toHaveText('Copy'); // back to its label after a moment
    expect(await readFile(page, dir, 'n.md')).toBe(NOTE); // copying writes nothing
  });

  test('Copy as SQL puts a VALUES list on the clipboard: numbers bare, text quoted, empty cells NULL', async ({ page }) => {
    const dir = await open(page);
    await page.getByRole('button', { name: 'Copy this table as a SQL VALUES list' }).click();
    await expect(page.getByRole('button', { name: 'Copy this table as a SQL VALUES list' })).toHaveText('Copied');
    expect(await clip(page)).toBe("-- TemplateID, Template Name\nVALUES\n  (84, 'MDM_SalesOfficeImport'),\n  (62, 'O''Brien'),\n  (NULL, 'plain')");
    expect(await readFile(page, dir, 'n.md')).toBe(NOTE);
  });

  test('a cell you are typing in is part of what is copied', async ({ page }) => {
    await open(page);
    await page.locator('.cm-table td .cv').first().click();
    await page.keyboard.press('End');
    await page.keyboard.type('5');
    await page.getByRole('button', { name: 'Copy this table as text for a spreadsheet' }).click();
    await expect(page.getByRole('button', { name: 'Copy this table as text for a spreadsheet' })).toHaveText('Copied');
    expect(await clip(page)).toContain('845\tMDM_SalesOfficeImport');
  });
});

test('Download CSV hands the browser a CSV file of the table, and writes nothing to the folder', async ({ page }) => {
  const dir = await open(page);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download this table as a CSV file' }).click()]);
  expect(file.suggestedFilename()).toBe('table.csv');
  const chunks: Buffer[] = [];
  for await (const c of (await file.createReadStream()) as AsyncIterable<Buffer>) chunks.push(Buffer.from(c));
  const text = Buffer.concat(chunks)
    .toString('utf8')
    .replace(/^\ufeff/, '');
  expect(text).toBe("TemplateID,Template Name\r\n84,MDM_SalesOfficeImport\r\n62,O'Brien\r\n,plain\r\n");
  expect(await readFile(page, dir, 'n.md')).toBe(NOTE);
});
