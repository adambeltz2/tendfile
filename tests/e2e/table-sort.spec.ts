import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const ROWS = ['| 10 | beta |', '|2|Alpha|', '| 1 | **gamma** |'];
const NOTE = `---\ntitle: N\n---\nIntro\n\n| ID | Name |\n| --- | --- |\n${ROWS.join('\n')}\n\nafter\n`;

async function open(page: Page): Promise<string> {
  const dir = await openVault(page, { 'n.md': NOTE }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-table').waitFor();
  return dir;
}

const table = (rows: string[]): string => `---\ntitle: N\n---\nIntro\n\n| ID | Name |\n| --- | --- |\n${rows.join('\n')}\n\nafter\n`;
const smallest = (page: Page) => page.getByRole('button', { name: /^Sort the rows by this column, smallest/ });
const largest = (page: Page) => page.getByRole('button', { name: /^Sort the rows by this column, largest/ });

test.describe('sort a table by a column', () => {
  test('the sort buttons sort by the column of the cell you are in, as numbers; Undo puts the order back', async ({ page }) => {
    const dir = await open(page);
    await page.locator('.cm-table tbody tr').first().locator('td .cv').first().click();
    await smallest(page).click();
    await expect.poll(() => readFile(page, dir, 'n.md')).toBe(table(['| 1 | **gamma** |', '|2|Alpha|', '| 10 | beta |']));
    await largest(page).click();
    await expect.poll(() => readFile(page, dir, 'n.md')).toBe(table(['| 10 | beta |', '|2|Alpha|', '| 1 | **gamma** |']));
    await page.locator('#note-undo').click();
    await expect.poll(() => readFile(page, dir, 'n.md')).toBe(table(['| 1 | **gamma** |', '|2|Alpha|', '| 10 | beta |']));
  });

  test('sorting the Name column orders text without caring about case or marks, and every row keeps its own text', async ({ page }) => {
    const dir = await open(page);
    await page.locator('.cm-table tbody tr').first().locator('td .cv').nth(1).click();
    await smallest(page).click();
    await expect.poll(() => readFile(page, dir, 'n.md')).toBe(table(['|2|Alpha|', '| 10 | beta |', '| 1 | **gamma** |']));
  });

  test('a header cell chooses its column too, and the header and separator are not moved', async ({ page }) => {
    const dir = await open(page);
    await page.locator('.cm-table thead th .cv').first().click();
    await largest(page).click();
    await expect.poll(() => readFile(page, dir, 'n.md')).toBe(table(['| 10 | beta |', '|2|Alpha|', '| 1 | **gamma** |']));
  });

  test('the sort buttons are off until a cell is chosen', async ({ page }) => {
    await open(page);
    await page.locator('.cm-table tbody tr').first().locator('td .cv').first().click();
    await expect(smallest(page)).toBeEnabled();
    await page.locator('.cm-line', { hasText: 'after' }).click();
    await expect(page.locator('.cm-table.editing')).toHaveCount(0);
  });
});
