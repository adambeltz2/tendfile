import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES = {
  'main.md': '---\ntitle: Main\n---\nSee [[Pricing]] and [[Nowhere]] and [[Dup]] and [list](notes/list.md).\n\nCursor goes here.\n',
  'pricing.md':
    '---\ntitle: Pricing\ntags: [x]\n---\n# Pricing\n\nThe price is **ten**.\n- [ ] Check it\n\nLine 4\nLine 5\nLine 6\nLine 7\nLine 8\nLine 9\nLine 10\n',
  'notes/list.md': 'Just the list note.\n',
  'a/Dup.md': 'one\n',
  'b/Dup.md': 'two\n',
};

async function open(page: Page): Promise<string> {
  const dir = await openVault(page, FILES, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Main')).click();
  await page.locator('.cm-content').waitFor();
  // Put the caret on the last line so the links above are drawn, not raw.
  await page.locator('.cm-line', { hasText: 'Cursor goes here' }).click();
  return dir;
}

const link = (page: Page, text: string) => page.locator('.cm-line', { hasText: 'See' }).getByText(text).first();
const tip = (page: Page) => page.locator('.cm-link-preview');

test.describe('hover preview on note links', () => {
  test('hovering a [[link]] shows the first lines of the note, without its front matter or a repeated title, and says there is more', async ({ page }) => {
    const dir = await open(page);
    await link(page, 'Pricing').hover();
    await expect(tip(page)).toBeVisible();
    await expect(tip(page).locator('.cm-lp-title')).toHaveText('Pricing');
    await expect(tip(page).locator('.cm-lp-path')).toHaveText('pricing.md');
    await expect(tip(page).locator('.cm-lp-text')).toContainText('The price is **ten**.');
    await expect(tip(page).locator('.cm-lp-text')).toContainText('- [ ] Check it');
    await expect(tip(page).locator('.cm-lp-text')).not.toContainText('tags:');
    await expect(tip(page).locator('.cm-lp-text')).not.toContainText('# Pricing');
    await expect(tip(page).locator('.cm-lp-text')).toContainText('…');
    await expect(tip(page).locator('.cm-lp-text')).not.toContainText('Line 10');
    expect(await readFile(page, dir, 'main.md')).toBe(FILES['main.md']); // looking writes nothing
  });

  test('a link to a note that does not exist says so, and an ambiguous one lists the matches', async ({ page }) => {
    await open(page);
    await link(page, 'Nowhere').hover();
    await expect(tip(page)).toContainText('No note by this name yet');
    await page.mouse.move(5, 5);
    await expect(tip(page)).toHaveCount(0);
    await link(page, 'Dup').hover();
    await expect(tip(page)).toContainText('More than one note matches');
    await expect(tip(page)).toContainText('a/Dup.md');
    await expect(tip(page)).toContainText('b/Dup.md');
  });

  test('a markdown link shows its note too, and moving away closes the preview', async ({ page }) => {
    await open(page);
    await link(page, 'list').hover();
    await expect(tip(page).locator('.cm-lp-text')).toHaveText('Just the list note.');
    await page.mouse.move(5, 5);
    await expect(tip(page)).toHaveCount(0);
  });

  test('clicking the link still opens the note', async ({ page }) => {
    await open(page);
    await link(page, 'Pricing').hover();
    await expect(tip(page)).toBeVisible();
    await link(page, 'Pricing').click();
    await expect(page.locator('.cm-content')).toContainText('The price is');
  });

  test('the preview shows the note as it is now, after it was changed', async ({ page }) => {
    await open(page);
    await link(page, 'Pricing').hover();
    await expect(tip(page).locator('.cm-lp-text')).toContainText('The price is');
    await page.mouse.move(5, 5);
    await expect(tip(page)).toHaveCount(0);
    await link(page, 'Pricing').click();
    await page.locator('.cm-line', { hasText: 'The price is' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' NEWTEXT');
    await expect(page.locator('.cm-content')).toContainText('NEWTEXT');
    await (await noteItem(page, 'Main')).click();
    await page.locator('.cm-line', { hasText: 'Cursor goes here' }).click();
    await link(page, 'Pricing').hover();
    await expect(tip(page).locator('.cm-lp-text')).toContainText('NEWTEXT');
  });
});
