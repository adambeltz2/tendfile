import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE = [
  '---',
  'title: N',
  '---',
  '# One',
  'first body line',
  '',
  '| a | b |',
  '| --- | --- |',
  '| 1 | 2 |',
  '',
  '```sql',
  'SELECT 1',
  '```',
  '',
  '## Two',
  'inner text',
  '',
  '# Three',
  'last body',
  '',
].join('\n');

async function open(page: Page): Promise<string> {
  const dir = await openVault(page, { 'n.md': NOTE, 'other.md': '# Other\ntext\n' }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-content').waitFor();
  return dir;
}

const chev = (page: Page, i: number) => page.locator('.cm-fold-chev').nth(i);

test.describe('fold headings', () => {
  test('a heading with text under it has an arrow; one with nothing under it does not', async ({ page }) => {
    await open(page);
    await expect(page.locator('.cm-fold-chev')).toHaveCount(3); // One, Two, Three
  });

  test('folding hides everything under the heading, including a table and a code block, and says how many lines; the file is untouched', async ({ page }) => {
    const dir = await open(page);
    await chev(page, 0).click();
    const bar = page.locator('.cm-fold-bar');
    await expect(bar).toHaveText('▸ 12 lines hidden');
    await expect(page.locator('.cm-table')).toHaveCount(0);
    await expect(page.locator('.cm-content')).not.toContainText('first body line');
    await expect(page.locator('.cm-content')).not.toContainText('SELECT 1');
    await expect(page.locator('.cm-content')).toContainText('last body'); // the next heading's section is still shown
    expect(await readFile(page, dir, 'n.md')).toBe(NOTE);
    await bar.click();
    await expect(page.locator('.cm-fold-bar')).toHaveCount(0);
    await expect(page.locator('.cm-table')).toHaveCount(1);
    await expect(page.locator('.cm-content')).toContainText('SELECT 1');
  });

  test('a fold is remembered for the note: leaving and coming back finds it folded', async ({ page }) => {
    await open(page);
    await chev(page, 1).click(); // Two
    await expect(page.locator('.cm-fold-bar')).toHaveText('▸ 1 line hidden');
    await (await noteItem(page, 'Other')).click();
    await expect(page.locator('.cm-content')).toContainText('Other');
    await expect(page.locator('.cm-fold-bar')).toHaveCount(0);
    await (await noteItem(page, 'N')).click();
    await expect(page.locator('.cm-fold-bar')).toHaveText('▸ 1 line hidden');
    await expect(page.locator('.cm-content')).not.toContainText('inner text');
  });

  test('typing above a folded heading keeps it folded', async ({ page }) => {
    await open(page);
    await chev(page, 2).click(); // Three
    await expect(page.locator('.cm-fold-bar')).toHaveCount(1);
    await page.locator('.cm-line', { hasText: 'first body line' }).click();
    await page.keyboard.press('Home');
    await page.keyboard.type('New line. ');
    await expect(page.locator('.cm-content')).toContainText('New line. first body line');
    await expect(page.locator('.cm-fold-bar')).toHaveText('▸ 1 line hidden');
  });

  test('Find opens a fold that holds the match', async ({ page }) => {
    await open(page);
    await chev(page, 2).click();
    await expect(page.locator('.cm-content')).not.toContainText('last body');
    await page.locator('.cm-line', { hasText: 'first body line' }).click();
    await page.keyboard.press('Control+f');
    await page.locator('.cm-find-input').fill('last body');
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-content')).toContainText('last body');
    await expect(page.locator('.cm-fold-bar')).toHaveCount(0);
  });

  test('Ctrl+Shift+[ folds the section the cursor is in, and Ctrl+Shift+] opens it; the cursor is never left inside hidden text', async ({ page }) => {
    await open(page);
    await page.locator('.cm-line', { hasText: 'inner text' }).click();
    await page.keyboard.press('Control+Shift+BracketLeft');
    await expect(page.locator('.cm-fold-bar')).toHaveText('▸ 1 line hidden');
    await page.keyboard.type('!');
    await expect(page.locator('.cm-line', { hasText: 'Two!' })).toHaveCount(1);
    await page.keyboard.press('Control+Shift+BracketRight');
    await expect(page.locator('.cm-fold-bar')).toHaveCount(0);
  });

  test('the arrow keys step over a folded section and never put the cursor in it', async ({ page }) => {
    await open(page);
    await chev(page, 0).click();
    await page.locator('.cm-line', { hasText: 'One' }).click();
    await page.keyboard.press('ArrowDown'); // the blank line that ends the section stays visible
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('!');
    await expect(page.locator('.cm-line', { hasText: 'Three' })).toContainText('!');
    await expect(page.locator('.cm-fold-bar')).toHaveText('▸ 12 lines hidden');
  });

  test('X-ray shows everything, folded or not', async ({ page }) => {
    await open(page);
    await chev(page, 0).click();
    await expect(page.locator('.cm-content')).not.toContainText('first body line');
    await page.keyboard.press('Control+Shift+x');
    await expect(page.locator('.cm-content')).toContainText('first body line');
    await expect(page.locator('.cm-fold-chev')).toHaveCount(0);
  });

  test.describe('fold all, fold a level, unfold all', () => {
    const bars = (page: Page) => page.locator('.cm-fold-bar');
    const palette = async (page: Page, words: string, pick: RegExp): Promise<void> => {
      await page.keyboard.press('Control+p');
      await page.locator('#pal-q').fill(words);
      await page.locator('.pal-item', { hasText: pick }).first().click();
    };

    test('the keys fold every heading with text under it, and unfold them all, without changing the file', async ({ page }) => {
      const dir = await open(page);
      const before = await readFile(page, dir, 'n.md');
      await page.locator('.cm-content').click();
      await page.keyboard.press('Control+Alt+[');
      await expect(bars(page)).toHaveCount(2); // One (which holds Two) and Three
      await expect(page.locator('.cm-content')).not.toContainText('inner text');
      await page.keyboard.press('Control+Alt+]');
      await expect(bars(page)).toHaveCount(0);
      await expect(page.locator('.cm-content')).toContainText('inner text');
      expect(await readFile(page, dir, 'n.md')).toBe(before);
    });

    test('the More menu of the note and Go to… fold all and unfold all', async ({ page }) => {
      await open(page);
      await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
      await page.getByRole('menuitem', { name: /Fold all headings/ }).click();
      await expect(bars(page)).toHaveCount(2);
      await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
      await page.getByRole('menuitem', { name: /Unfold all headings/ }).click();
      await expect(bars(page)).toHaveCount(0);
      await palette(page, 'fold all', /Fold all headings/);
      await expect(bars(page)).toHaveCount(2);
      await palette(page, 'unfold all', /Unfold all headings/);
      await expect(bars(page)).toHaveCount(0);
    });

    test('Fold level 2 folds only the second-level sections, so One stays open with Two folded inside it', async ({ page }) => {
      await open(page);
      await page.locator('.cm-content').click();
      await palette(page, 'fold headings at level 2', /Fold headings at level 2/);
      await expect(bars(page)).toHaveCount(1);
      await expect(page.locator('.cm-content')).toContainText('first body line');
      await expect(page.locator('.cm-content')).not.toContainText('inner text');
      await expect(page.locator('.cm-content')).toContainText('last body');
    });

    test('a cursor inside text that gets folded moves to the end of its heading', async ({ page }) => {
      await open(page);
      await page.locator('.cm-line', { hasText: 'inner text' }).click();
      await page.keyboard.press('Control+Alt+[');
      await page.keyboard.type('!');
      await page.keyboard.press('Control+Alt+]');
      await expect(page.locator('.cm-content')).toContainText('# One!'); // typed at the end of the heading it was folded under
    });
  });
});
