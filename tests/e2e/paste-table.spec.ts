import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const SHEET = 'Name\tQty\r\nPens\t3\r\nInk\t1\r\n';
const TABLE = '| Name | Qty |\n| --- | --- |\n| Pens | 3 |\n| Ink | 1 |';

async function open(page: Page, text: string): Promise<string> {
  const dir = await openVault(page, { 'n.md': text }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-content').waitFor();
  return dir;
}

/** Paste text the way a browser does, as a paste event carrying text/plain. */
async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    document.querySelector('.cm-content')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

test.describe('paste cells as a table', () => {
  test('cells copied from a spreadsheet become a markdown table, and nothing else in the note changes', async ({ page }) => {
    const dir = await open(page, '---\ntitle: N\n---\nIntro\n\n\nEnd\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown'); // the empty line below Intro
    await paste(page, SHEET);
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(`---\ntitle: N\n---\nIntro\n\n${TABLE}\n\nEnd\n`);
    await expect(page.locator('.cm-content')).toContainText('Intro');
  });

  test('Ctrl+Z takes the pasted table back in one step', async ({ page }) => {
    const dir = await open(page, '---\ntitle: N\n---\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await paste(page, SHEET);
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toContain(TABLE);
    await page.keyboard.press('Control+z');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('---\ntitle: N\n---\n');
  });

  test('ordinary text and a single row paste as they always did', async ({ page }) => {
    const dir = await open(page, '---\ntitle: N\n---\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await paste(page, 'just words\twith one tab');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('---\ntitle: N\n---\njust words\twith one tab');
  });

  test('inside a code block the cells stay text, and Ctrl+Shift+V pastes plain text anywhere', async ({ page }) => {
    const dir = await open(page, '---\ntitle: N\n---\n```\n\n```\n');
    await page.locator('.cm-code-open').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ArrowDown'); // the empty line inside the fence
    await paste(page, 'a\tb\n1\t2');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('---\ntitle: N\n---\n```\na\tb\n1\t2\n```\n');

    const dir2 = await open(page, '---\ntitle: N\n---\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    // The key press itself is sent as an event (a real one would also paste whatever the clipboard holds).
    await page.evaluate(() =>
      document
        .querySelector('.cm-content')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })),
    );
    await paste(page, 'a\tb\n1\t2');
    await expect.poll(() => readFileOrEmpty(page, dir2, 'n.md')).toBe('---\ntitle: N\n---\na\tb\n1\t2');
  });
});
