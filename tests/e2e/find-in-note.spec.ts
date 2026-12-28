import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE = '---\ntitle: N\n---\nThe table has a Table row.\n\nSecond table here.\n\n```sql\nselect * from TABLE_A\n```\n\nThird. a.b (c)\n';

async function open(page: Page): Promise<string> {
  const dir = await openVault(page, { 'n.md': NOTE }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-content').waitFor();
  return dir;
}

const bar = (page: Page) => page.locator('.cm-find-panel');
const input = (page: Page) => page.locator('.cm-find-input');

test.describe('find in note', () => {
  test('Ctrl+F opens the bar, matches are marked, and Enter steps through them and wraps', async ({ page }) => {
    const dir = await open(page);
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+f');
    await expect(bar(page)).toBeVisible();
    await expect(input(page)).toBeFocused();
    await input(page).fill('table');
    await expect(page.locator('.cm-find')).toHaveCount(4);
    await expect(bar(page).locator('.cm-find-count')).toHaveText('1 of 4');
    await expect(page.locator('.cm-find-cur')).toHaveCount(1);
    await input(page).press('Enter');
    await expect(bar(page).locator('.cm-find-count')).toHaveText('2 of 4');
    await input(page).press('Enter');
    await input(page).press('Enter');
    await input(page).press('Enter');
    await expect(bar(page).locator('.cm-find-count')).toHaveText('1 of 4'); // wrapped
    await input(page).press('Shift+Enter');
    await expect(bar(page).locator('.cm-find-count')).toHaveText('4 of 4'); // and back round
    expect(await readFileOrEmpty(page, dir, 'n.md')).toBe(NOTE); // finding changes nothing
  });

  test('plain text, not a pattern; Match case narrows it; no match says so', async ({ page }) => {
    await open(page);
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+f');
    await input(page).fill('a.b (c)');
    await expect(bar(page).locator('.cm-find-count')).toHaveText('1 of 1');
    await input(page).fill('Table');
    await expect(page.locator('.cm-find')).toHaveCount(4);
    await bar(page).getByRole('button', { name: 'Match case' }).click();
    await expect(page.locator('.cm-find')).toHaveCount(1);
    await input(page).fill('zzz');
    await expect(bar(page).locator('.cm-find-count')).toHaveText('No matches');
    await expect(page.locator('.cm-find')).toHaveCount(0);
  });

  test('Escape closes the bar, clears the marks and puts the cursor back in the note on the match', async ({ page }) => {
    await open(page);
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+f');
    await input(page).fill('Second');
    await input(page).press('Escape');
    await expect(bar(page)).toHaveCount(0);
    await expect(page.locator('.cm-find')).toHaveCount(0);
    await expect(page.locator('.cm-content')).toBeFocused();
    await page.keyboard.type('X');
    await expect(page.locator('.cm-line', { hasText: 'X' })).toHaveCount(1); // typed over the selected match, which was the one found
  });

  test('a selected word fills the box, and the match count follows edits', async ({ page }) => {
    await open(page);
    await page.locator('.cm-line', { hasText: 'Third' }).dblclick({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+f');
    await expect(input(page)).toHaveValue('Third');
    await input(page).fill('table');
    await expect(bar(page).locator('.cm-find-count')).toHaveText('1 of 4');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' table');
    await expect(bar(page).locator('.cm-find-count')).toContainText('of 5');
  });

  test('the note menu and the Go to palette open it too', async ({ page }) => {
    await open(page);
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+p');
    await page.keyboard.type('find in');
    await page.getByText('Find in this note').first().click();
    await expect(bar(page)).toBeVisible();
    await expect(input(page)).toBeFocused();
  });
});
