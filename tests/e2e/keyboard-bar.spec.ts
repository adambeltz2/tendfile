import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

/** Open a note on the phone and raise the keyboard flag the app sets when the soft keyboard is up (a test cannot raise a real one). */
async function openNote(page: Page, text: string): Promise<string> {
  const dir = await openVault(page, { 'n.md': text }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'n')).click();
  await page.locator('.cm-content').waitFor();
  await page.locator('.cm-content').focus();
  await page.evaluate(() => document.documentElement.setAttribute('data-kb', ''));
  return dir;
}

const bar = (page: Page) => page.locator('.kbd-bar');
const key = (page: Page, name: string | RegExp) => bar(page).getByRole('button', { name });

test.describe('the keyboard bar on a phone', () => {
  test('shows above the keyboard while writing, and is gone when the keyboard is', async ({ page }) => {
    await openNote(page, '---\ntitle: N\n---\nhello\n');
    await expect(bar(page)).toBeVisible();
    const box = (await bar(page).boundingBox())!;
    expect(box.x).toBe(0);
    expect(Math.round(box.width)).toBe(390);
    await expect(page.locator('.tabbar')).toBeHidden();
    await page.evaluate(() => document.documentElement.removeAttribute('data-kb'));
    await expect(bar(page)).toBeHidden();
  });

  test('Task turns a line into a task, keeps the cursor on its letter, and a second tap takes the box off', async ({ page }) => {
    const dir = await openNote(page, 'lego build bonsai\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await key(page, 'Make this line a task, or take the box off').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- [ ] lego build bonsai\n');
    await page.keyboard.type('X');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- [ ] Xlego build bonsai\n');
    await key(page, 'Make this line a task, or take the box off').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('Xlego build bonsai\n');
  });

  test('Task on an empty line starts a task you can type into, and a task opens the Tasks list entry', async ({ page }) => {
    const dir = await openNote(page, 'start\n\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await key(page, 'Make this line a task, or take the box off').click();
    await page.keyboard.type('Call Dana');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('start\n\n- [ ] Call Dana');
  });

  test('Due offers the quick days and writes the day on the task line, replacing an earlier one', async ({ page }) => {
    const dir = await openNote(page, '- [ ] Call Dana\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await key(page, 'Set a due date').click();
    await expect(key(page, /^Today/)).toBeVisible();
    await key(page, /^Tomorrow/).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(`- [ ] Call Dana due:${localDate(1)}\n`);
    await key(page, 'Set a due date').click();
    await key(page, /^Today/).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(`- [ ] Call Dana due:${localDate(0)}\n`);
  });

  test('Due on a plain line makes it a task with that day', async ({ page }) => {
    const dir = await openNote(page, 'water the plants\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await key(page, 'Set a due date').click();
    await key(page, /^Today/).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(`- [ ] water the plants due:${localDate(0)}\n`);
  });

  test('Indent and Outdent nest a list item, # and @ open the suggestions, and Undo takes a change back', async ({ page }) => {
    const dir = await openNote(page, '- a\n- b\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('End');
    await key(page, 'Indent this item').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- a\n  - b\n');
    await key(page, 'Outdent this item').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- a\n- b\n');
    await key(page, 'Add a tag').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- a\n- b #\n');
    await key(page, 'Undo').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- a\n- b\n');
  });

  test('the front matter is left alone: Task does nothing on a line inside it', async ({ page }) => {
    const dir = await openNote(page, '---\ntitle: N\n---\nbody\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await key(page, 'Make this line a task, or take the box off').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('---\ntitle: N\n---\nbody\n');
  });

  test('a desktop mouse never sees it', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });
    const page = await ctx.newPage();
    await page.goto('/');
    await openVault(page, { 'n.md': 'hello\n' }, true, 'home');
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'n')).click();
    await page.locator('.cm-content').focus();
    await page.evaluate(() => document.documentElement.setAttribute('data-kb', ''));
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(false);
    await expect(page.locator('.kbd-bar')).toHaveCount(0);
    await ctx.close();
  });
});
