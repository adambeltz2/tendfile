import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

async function open(page: Page, text: string): Promise<string> {
  const dir = await openVault(page, { 'n.md': text }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-content').waitFor();
  return dir;
}

async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    document.querySelector('.cm-content')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

/** Select the word in a line with the keyboard: Home, then over to the word, then Shift+Right for each letter. */
async function pick(page: Page, line: string, word: string): Promise<void> {
  const text = (await page.locator('.cm-line', { hasText: line }).first().innerText()).replace(/\n/g, '');
  await page.locator('.cm-line', { hasText: line }).first().click();
  await page.keyboard.press('Home');
  for (let i = 0; i < text.indexOf(word); i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < word.length; i++) await page.keyboard.press('Shift+ArrowRight');
}

const BASE = '---\ntitle: N\n---\nRead the pricing guide today.\n\n```\ncode word\n```\n';

test.describe('paste a web address over selected words', () => {
  test('the selected word becomes a link, nothing else changes, and Ctrl+Z takes it back in one step', async ({ page }) => {
    const dir = await open(page, BASE);
    await pick(page, 'Read the', 'pricing');
    await paste(page, 'https://example.com/pricing');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(BASE.replace('pricing', '[pricing](https://example.com/pricing)'));
    await page.keyboard.press('Control+z');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(BASE);
  });

  test('a paste with nothing selected, or text that is not an address, pastes as usual', async ({ page }) => {
    const dir = await open(page, BASE);
    await pick(page, 'Read the', 'guide');
    await paste(page, 'plain words');
    expect(await readFileOrEmpty(page, dir, 'n.md')).toBe(BASE); // no link was made (the browser's own paste is left alone)
    await expect(page.locator('.cm-content')).not.toContainText('](');
  });

  test('in a code block no link is made', async ({ page }) => {
    const dir = await open(page, BASE);
    await page.locator('.cm-line', { hasText: 'code word' }).click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await paste(page, 'https://example.com');
    await expect(page.locator('.cm-content')).not.toContainText('](');
    expect(await readFileOrEmpty(page, dir, 'n.md')).toBe(BASE);
  });

  test('after Ctrl+Shift+V no link is made', async ({ page }) => {
    const dir = await open(page, BASE);
    await pick(page, 'Read the', 'today');
    await page.evaluate(() =>
      document
        .querySelector('.cm-content')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })),
    );
    await paste(page, 'https://example.com');
    await expect(page.locator('.cm-content')).not.toContainText('](');
    expect(await readFileOrEmpty(page, dir, 'n.md')).toBe(BASE);
  });
});
